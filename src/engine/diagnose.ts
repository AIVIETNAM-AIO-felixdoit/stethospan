/**
 * Bayesian damage localisation. Every member at every damage level is a
 * hypothesis with a predicted change in frequencies and mode shapes (the atlas).
 * The measured change is scored against all of them under the measurement noise
 * learned from healthy recordings (the calibration).
 */
import { mainMembers } from './bridge'
import { normalise, TRACKED, type Fingerprint } from './identify'

/** Section losses simulated in the atlas; the diagnosis interpolates between them. */
export const LOSSES = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9]
export const FINE = Array.from({ length: 18 }, (_, i) => (i + 1) * 0.05)

export interface Calibration {
  channels: number
  /** inverse covariance of log-frequency changes, TRACKED^2 */
  freq: Float64Array
  /** per mode, inverse covariance of shape changes, channels^2 */
  shape: Float64Array[]
  /** flattens overconfidence; fitted on simulated trials */
  temper: number
  /** relative error allowed in the predicted change, because no bridge matches its drawing */
  modelError: number
}
export interface Change { freq: Float64Array; shape: Float64Array[] }

export function change(now: Fingerprint, before: Fingerprint): Change {
  return {
    freq: Float64Array.from(now.freq, (f, i) => Math.log(f / before.freq[i])),
    shape: now.shape.map((s, m) => { const a = normalise(s, before.shape[m]); return a.map((v, i) => v - before.shape[m][i]) }),
  }
}

export function averageFingerprints(all: Fingerprint[]): Fingerprint {
  const freq = all[0].freq.map((_, m) => all.reduce((s, f) => s + f.freq[m], 0) / all.length)
  const shape = all[0].shape.map((ref, m) => {
    const sum = new Float64Array(ref.length)
    for (const f of all) normalise(f.shape[m], ref).forEach((v, i) => (sum[i] += v))
    return normalise(sum)
  })
  return { freq, shape }
}

export interface Hypotheses {
  cal: Calibration
  /** score matrix, whitened prediction and its size, per member and fine loss */
  items: { member: number; loss: number; wf: Float64Array; ws: Float64Array[]; size: number }[]
}

const mul = (A: Float64Array, v: Float64Array) => {
  const n = v.length, o = new Float64Array(n)
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s += A[i * n + j] * v[j]; o[i] = s }
  return o
}
const dot = (a: Float64Array, b: Float64Array) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s }

/** atlas[memberSlot][lossSlot] is the predicted change; loss slot 0 (healthy) is implied. */
export function prepare(atlas: Change[][], cal: Calibration): Hypotheses {
  const items: Hypotheses['items'] = []
  atlas.forEach((levels, k) => {
    for (const loss of FINE) {
      let hi = LOSSES.findIndex((l) => l >= loss - 1e-9)
      const lo = hi - 1, t = (loss - LOSSES[lo]) / (LOSSES[hi] - LOSSES[lo])
      const lerp = (a: Float64Array | undefined, b: Float64Array) => b.map((v, i) => (a ? a[i] * (1 - t) : 0) + v * t)
      const A = lo > 0 ? levels[lo - 1] : undefined, B = levels[hi - 1]
      const f = lerp(A?.freq, B.freq), s = B.shape.map((v, m) => lerp(A?.shape[m], v))
      const wf = mul(cal.freq, f), ws = s.map((v, m) => mul(cal.shape[m], v))
      items.push({ member: mainMembers[k].index, loss, wf, ws, size: dot(wf, f) + ws.reduce((q, w, m) => q + dot(w, s[m]), 0) })
    }
  })
  return { items, cal }
}

export interface Suspect { member: number; probability: number; loss: number }
export interface Diagnosis {
  /** probability that the bridge is unchanged */
  healthy: number
  suspects: Suspect[]
}

export interface Evidence { size: number; gain: Float64Array }

/** Log likelihood ratio of every hypothesis against "unchanged", before tempering. */
export function weigh(d: Change, hyp: Hypotheses): Evidence {
  const { cal } = hyp
  let size = dot(mul(cal.freq, d.freq), d.freq)
  for (let m = 0; m < TRACKED; m++) size += dot(mul(cal.shape[m], d.shape[m]), d.shape[m])
  const gain = Float64Array.from(hyp.items, (h) => {
    let c = dot(h.wf, d.freq)
    for (let m = 0; m < TRACKED; m++) c += dot(h.ws[m], d.shape[m])
    return c - h.size / 2
  })
  return { size, gain }
}

export function diagnose(d: Change, hyp: Hypotheses, priorDamaged = 0.5, evidence = weigh(d, hyp)): Diagnosis {
  const { cal } = hyp
  // The bigger the change, the more the mismatch between model and bridge matters
  const temper = cal.temper / (1 + cal.modelError ** 2 * evidence.size)
  const prior = Math.log(priorDamaged / hyp.items.length)
  const ll = Array.from(evidence.gain, (g) => temper * g + prior)
  const l0 = Math.log(1 - priorDamaged)
  const top = ll.reduce((a, b) => Math.max(a, b), l0)
  let total = Math.exp(l0 - top)
  const by = new Map<number, { p: number; l: number }>()
  hyp.items.forEach((h, i) => {
    const p = Math.exp(ll[i] - top)
    total += p
    const e = by.get(h.member) ?? { p: 0, l: 0 }
    e.p += p; e.l += p * h.loss
    by.set(h.member, e)
  })
  return {
    healthy: Math.exp(l0 - top) / total,
    suspects: [...by].map(([member, e]) => ({ member, probability: e.p / total, loss: e.p > 0 ? e.l / e.p : 0 })).sort((a, b) => b.probability - a.probability),
  }
}

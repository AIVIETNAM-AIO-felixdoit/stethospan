/**
 * What the accelerometers hear. Traffic is modelled as random forces on the deck;
 * each mode responds as a damped oscillator and every sensor adds its own noise.
 */
import { PANELS, nodeIndex } from './bridge'
import { cholesky } from './linalg'
import type { Modes } from './model'
import type { Rng } from './rng'

export const FS = 64
export const SAMPLES = 32768
export const DURATION = SAMPLES / FS
/** Accelerometer noise per sample, m/s2 (0.2 milli-g, a mid-range MEMS part). */
export const SENSOR_NOISE = 0.002
const DAMPING = 0.01
const TRAFFIC = 260 // N per sample per deck node

export const LAYOUTS = {
  14: [1, 2, 3, 4, 5, 6, 7],
  10: [1, 2, 4, 6, 7],
  6: [2, 4, 6],
} as const
export type SensorCount = keyof typeof LAYOUTS

/** One entry per sensor. Each sensor measures vertical (y) and sideways (z) motion. */
export const sensorNodes = (count: SensorCount) =>
  (['N', 'S'] as const).flatMap((s) => LAYOUTS[count].map((i) => nodeIndex(`L${i}${s}`)))
export const channelDofs = (count: SensorCount) => sensorNodes(count).flatMap((n) => [n * 3 + 1, n * 3 + 2])

const loaded = (['N', 'S'] as const).flatMap((s) => Array.from({ length: PANELS - 1 }, (_, i) => nodeIndex(`L${i + 1}${s}`)))

/** Modes that take part in the simulated vibration. */
export const SIMULATED = 18

const BLOCK = 512

export function record(modes: Modes, dofs: number[], rng: Rng, samples = SAMPLES): Float64Array[] {
  const nm = modes.shape.length, dt = 1 / FS
  // Modal forces are correlated because all modes feel the same traffic. Drawing them
  // through the Cholesky factor of their covariance is exact and needs fewer random numbers.
  const cov = new Float64Array(nm * nm)
  for (const n of loaded) for (const [dir, amp] of [[1, TRAFFIC], [2, 0.35 * TRAFFIC]])
    for (let i = 0; i < nm; i++) for (let j = 0; j < nm; j++) cov[i * nm + j] += amp * amp * modes.shape[i][n * 3 + dir] * modes.shape[j][n * 3 + dir]
  for (let i = 0; i < nm; i++) cov[i * nm + i] *= 1 + 1e-9
  cholesky(cov, nm)

  // Exact step of a damped oscillator under a force held constant for one sample
  const step = Array.from(modes.freq, (f) => {
    const w = 2 * Math.PI * f, z = DAMPING, wd = w * Math.sqrt(1 - z * z)
    const e = Math.exp(-z * w * dt), c = Math.cos(wd * dt), s = Math.sin(wd * dt), r = (z * w) / wd
    const a11 = e * (c + r * s), a12 = (e * s) / wd
    return { a11, a12, a21: -w * w * a12, a22: e * (c - r * s), b1: (1 - a11) / (w * w), b2: a12, d: 2 * z * w, k: w * w }
  })
  const q = new Float64Array(nm), v = new Float64Array(nm), g = new Float64Array(nm)
  const modal = Array.from({ length: nm }, () => new Float64Array(BLOCK))
  const gain = dofs.map((d) => Float64Array.from({ length: nm }, (_, k) => modes.shape[k][d]))
  const out = dofs.map(() => new Float64Array(samples))
  // Short blocks keep the working set inside the CPU cache. The first ones only let
  // the vibration settle and are thrown away.
  for (let start = -4 * BLOCK; start < samples; start += BLOCK) {
    for (let t = 0; t < BLOCK; t++) for (let k = 0; k < nm; k++) {
      g[k] = rng.normal()
      let f = 0
      for (let j = 0; j <= k; j++) f += cov[k * nm + j] * g[j]
      modal[k][t] = f
    }
    for (let k = 0; k < nm; k++) {
      const { a11, a12, a21, a22, b1, b2, d, k: kk } = step[k], p = modal[k]
      let x = q[k], y = v[k]
      for (let t = 0; t < BLOCK; t++) {
        const f = p[t]
        p[t] = f - d * y - kk * x
        const x1 = a11 * x + a12 * y + b1 * f
        y = a21 * x + a22 * y + b2 * f
        x = x1
      }
      q[k] = x; v[k] = y
    }
    if (start < 0) continue
    for (let c = 0; c < out.length; c++) {
      const o = out[c], w = gain[c]
      for (let k = 0; k < nm; k++) { const a = w[k], p = modal[k]; for (let t = 0; t < BLOCK; t++) o[start + t] += a * p[t] }
      for (let t = 0; t < BLOCK; t++) o[start + t] += SENSOR_NOISE * rng.normal()
    }
  }
  return out
}

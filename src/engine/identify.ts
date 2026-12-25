/**
 * Output-only modal identification: from accelerometer records to natural
 * frequencies and mode shapes. Sees the records and the model's healthy shapes
 * (to know which peak is which) and nothing about the damage.
 */
import { cholSolve, cholesky } from './linalg'
import { FS } from './listen'
import { fft, nelderMead } from './signal'

/** Lowest modes tracked by the diagnosis. */
export const TRACKED = 12
export interface Fingerprint {
  freq: number[]
  /** TRACKED x channels, unit norm, sign aligned to the reference */
  shape: Float64Array[]
}
export interface Spectra { re: Float64Array[]; im: Float64Array[]; bins: number; df: number }

export function spectra(channels: Float64Array[]): Spectra {
  const n = channels[0].length
  const re: Float64Array[] = [], im: Float64Array[] = []
  // Light taper: only the first and last 5 % fade, which keeps the frequency estimate sharp
  const edge = Math.round(n * 0.05)
  const w = new Float64Array(n).fill(1)
  for (let t = 0; t < edge; t++) w[t] = w[n - 1 - t] = 0.5 * (1 - Math.cos((Math.PI * t) / edge))
  // Two real signals per complex FFT
  const r = new Float64Array(n), i = new Float64Array(n)
  for (let c = 0; c < channels.length; c += 2) {
    const a = channels[c], b = channels[c + 1] as Float64Array | undefined
    for (let t = 0; t < n; t++) { r[t] = a[t] * w[t]; i[t] = b ? b[t] * w[t] : 0 }
    fft(r, i)
    const ar = new Float64Array(n / 2), ai = new Float64Array(n / 2), br = new Float64Array(n / 2), bi = new Float64Array(n / 2)
    for (let k = 1; k < n / 2; k++) {
      const m = n - k
      ar[k] = (r[k] + r[m]) / 2; ai[k] = (i[k] - i[m]) / 2
      br[k] = (i[k] + i[m]) / 2; bi[k] = (r[m] - r[k]) / 2
    }
    re.push(ar); im.push(ai)
    if (b) { re.push(br); im.push(bi) }
  }
  return { re, im, bins: n / 2, df: FS / n }
}

export const normalise = (v: Float64Array, ref?: Float64Array): Float64Array => {
  let s = 0, d = 0
  for (let i = 0; i < v.length; i++) { s += v[i] * v[i]; d += ref ? v[i] * ref[i] : 0 }
  const k = (d < 0 ? -1 : 1) / Math.sqrt(s || 1)
  return v.map((x) => x * k)
}

/** The same spectra restricted to some of the channels. */
export const subset = (sp: Spectra, pick: number[]): Spectra => ({ ...sp, re: pick.map((c) => sp.re[c]), im: pick.map((c) => sp.im[c]) })

/** Weights that isolate one mode at a time from the mixed sensor signals. */
function spatialFilters(shapes: Float64Array[], ridge = 0.004) {
  const q = shapes.length, nc = shapes[0].length
  const M = new Float64Array(q * q)
  for (let a = 0; a < q; a++) for (let b = 0; b < q; b++) {
    let s = a === b ? ridge : 0
    for (let c = 0; c < nc; c++) s += shapes[a][c] * shapes[b][c]
    M[a * q + b] = s
  }
  cholesky(M, q)
  const W = shapes.map(() => new Float64Array(nc))
  const col = new Float64Array(q)
  for (let c = 0; c < nc; c++) {
    for (let a = 0; a < q; a++) col[a] = shapes[a][c]
    cholSolve(M, q, col)
    for (let a = 0; a < q; a++) W[a][c] = col[a]
  }
  return W
}

function project(sp: Spectra, w: Float64Array, lo: number, hi: number) {
  const re = new Float64Array(hi - lo), im = new Float64Array(hi - lo)
  w.forEach((g, c) => { const r = sp.re[c], i = sp.im[c]; for (let b = lo; b < hi; b++) { re[b - lo] += g * r[b]; im[b - lo] += g * i[b] } })
  return { re, im }
}

/** Whittle likelihood fit of a damped oscillator to one peak. */
function fitPeak(P: Float64Array, lo: number, df: number, f0: number, iters: number) {
  const a = Math.max(0, Math.round((f0 * 0.955) / df) - lo), b = Math.min(P.length, Math.round((f0 * 1.045) / df) - lo)
  let mean = 0
  for (let i = a; i < b; i++) mean += P[i]
  mean /= b - a
  const nll = ([lf, lz, ln]: number[]) => {
    const f = f0 * Math.exp(lf), z = Math.exp(lz), nf = Math.exp(ln)
    if (z > 0.05 || z < 0.002 || Math.abs(lf) > 0.04) return 1e12
    let s = 0, l = 0, prod = 1
    for (let i = a; i < b; i++) {
      const x = ((i + lo) * df) / f
      const x2 = x * x, zz = 4 * z * z * x2
      const h = (zz * x2) / ((1 - x2) * (1 - x2) + zz) + nf
      s += P[i] / h
      // Multiply up and take one logarithm per block
      prod *= h
      if (((i - a) & 15) === 15) { l += Math.log(prod); prod = 1 }
    }
    l += Math.log(prod)
    const n = b - a
    return n * Math.log(s / n / mean) + l
  }
  const r = nelderMead(nll, [0, Math.log(0.011), Math.log(0.01)], [0.003, 0.3, 1], iters)
  return { f: f0 * Math.exp(r.x[0]), z: Math.exp(r.x[1]) }
}

export function identify(sp: Spectra, refFreq: ArrayLike<number>, refShape: Float64Array[]): Fingerprint {
  const shapes: Float64Array[] = refShape.map((s) => normalise(s))
  const freq: number[] = new Array(TRACKED).fill(0)
  for (let pass = 0; pass < 3; pass++) {
    const W = spatialFilters(shapes)
    const next: Float64Array[] = []
    for (let m = 0; m < TRACKED; m++) {
      const centre = pass === 0 ? refFreq[m] : freq[m]
      const lo = Math.floor((centre * (pass === 0 ? 0.82 : 0.94)) / sp.df)
      const hi = Math.ceil((centre * 1.06) / sp.df)
      const x = project(sp, W[m], lo, hi)
      const P = x.re.map((r, i) => r * r + x.im[i] ** 2)
      const half = Math.max(2, Math.round((0.012 * centre) / sp.df))
      let best = -1, at = 0, run = 0
      for (let i = 0; i < P.length; i++) {
        run += P[i]
        if (i >= 2 * half) run -= P[i - 2 * half]
        if (run > best && i >= 2 * half) { best = run; at = i - half }
      }
      const fit = fitPeak(P, lo, sp.df, (at + lo) * sp.df, pass === 2 ? 90 : 25)
      freq[m] = fit.f
      const c0 = Math.round(fit.f / sp.df) - lo, bw = Math.max(3, Math.round((2.5 * fit.z * fit.f) / sp.df))
      const v = new Float64Array(W[m].length)
      for (let c = 0; c < v.length; c++) {
        let s = 0
        for (let i = Math.max(0, c0 - bw); i < Math.min(P.length, c0 + bw + 1); i++) s += sp.re[c][i + lo] * x.re[i] + sp.im[c][i + lo] * x.im[i]
        v[c] = s
      }
      next.push(normalise(v, shapes[m]))
    }
    for (let m = 0; m < TRACKED; m++) shapes[m] = next[m]
  }
  return { freq, shape: shapes.slice(0, TRACKED) }
}

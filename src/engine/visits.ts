/** The bridge on screen and what earlier visits to it recorded. */
import { spectra, type Fingerprint, type Spectra } from './identify'
import type { SensorCount } from './listen'
import { assemble, healthy, solveModes } from './model'
import { asBuilt, baseline, listen, trueModes } from './patient'

export const design = solveModes(assemble(healthy()), 24)
/** Members scatter around the drawing; the diagnosis does not know how. */
export const built = asBuilt(2027)
export const HZ_MAX = 14
export const POINTS = 480

/** Averaged vibration spectrum in relative decibels. */
export function curve(sp: Spectra) {
  const out = new Float32Array(POINTS), width = HZ_MAX / POINTS
  for (let p = 0; p < POINTS; p++) {
    const a = Math.max(1, Math.floor(((p - 1) * width) / sp.df)), b = Math.ceil(((p + 2) * width) / sp.df)
    let s = 0
    for (let c = 0; c < sp.re.length; c++) for (let i = a; i < b; i++) s += sp.re[c][i] ** 2 + sp.im[c][i] ** 2
    out[p] = 10 * Math.log10(s / (b - a) / sp.re.length)
  }
  return out
}

export interface VisitsFile { [sensors: string]: { freq: number[]; shape: number[][]; curve: number[] } }

export function recordVisits(sensors: SensorCount) {
  const own = trueModes(built, design), b = baseline(own, design, sensors, 77_000 + sensors, 6)
  return { freq: b.freq.map((f) => +f.toFixed(6)), shape: b.shape.map((s) => Array.from(s, (v) => +v.toFixed(6))), curve: Array.from(curve(spectra(listen(own, sensors, 5))), (v) => +v.toFixed(2)) }
}
export const readVisits = (file: VisitsFile, sensors: SensorCount): { before: Fingerprint; curve: Float32Array } => {
  const v = file[sensors]
  return { before: { freq: v.freq, shape: v.shape.map((s) => Float64Array.from(s)) }, curve: Float32Array.from(v.curve) }
}

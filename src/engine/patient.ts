/** A particular bridge, as opposed to the drawing of it, plus one visit with the sensors. */
import { members } from './bridge'
import { averageFingerprints } from './diagnose'
import { identify, normalise, spectra, TRACKED, type Fingerprint } from './identify'
import { channelDofs, record, SIMULATED, type SensorCount } from './listen'
import { assemble, refineModes, type Modes } from './model'
import { makeRng } from './rng'

/** Real members differ from the drawings. The diagnosis is never told these numbers. */
export function asBuilt(seed: number, scatter = 0.03) {
  const r = makeRng(seed)
  return Float64Array.from(members, () => 1 + scatter * Math.max(-2.5, Math.min(2.5, r.normal())))
}

/** Warm steel is softer: day-to-day weather shifts every frequency by about 0.2 %. */
export const WEATHER = 0.002

export const sample = (shape: Float64Array, dofs: number[]) => normalise(Float64Array.from(dofs, (d) => shape[d]))

/** Shapes used to separate modes; fewer sensors can separate fewer of them. */
export const reference = (design: Modes, sensors: SensorCount) => {
  const dofs = channelDofs(sensors)
  return Array.from({ length: sensors === 6 ? TRACKED : 16 }, (_, k) => sample(design.shape[k], dofs))
}

export function trueModes(stiffness: Float64Array, design: Modes): Modes {
  const m = refineModes(assemble(stiffness), design, 5)
  return { freq: m.freq.slice(0, SIMULATED), shape: m.shape.slice(0, SIMULATED) }
}

export function listen(modes: Modes, sensors: SensorCount, seed: number) {
  const rng = makeRng(seed)
  const weather = 1 + WEATHER * rng.normal()
  const today = { freq: modes.freq.map((f) => f * weather), shape: modes.shape }
  return record(today, channelDofs(sensors), rng)
}

export function visit(modes: Modes, design: Modes, sensors: SensorCount, seed: number): { fingerprint: Fingerprint; channels: Float64Array[] } {
  const channels = listen(modes, sensors, seed)
  return { fingerprint: identify(spectra(channels), design.freq, reference(design, sensors)), channels }
}

export function baseline(modes: Modes, design: Modes, sensors: SensorCount, seed: number, visits: number) {
  return averageFingerprints(Array.from({ length: visits }, (_, i) => visit(modes, design, sensors, seed * 1000 + i).fingerprint))
}

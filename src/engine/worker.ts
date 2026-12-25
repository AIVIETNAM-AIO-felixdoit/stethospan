/// <reference lib="webworker" />
import atlas from '../data/atlas.json'
import calibration from '../data/calibration.json'
import visits from '../data/visits.json'
import { loadHypotheses } from './atlas'
import { change, diagnose, type Diagnosis, type Hypotheses, type Suspect } from './diagnose'
import { identify, spectra, TRACKED } from './identify'
import { FS, SAMPLES, type SensorCount } from './listen'
import { healthy } from './model'
import { listen, reference, trueModes } from './patient'
import { built, curve, design, HZ_MAX, POINTS, readVisits, type VisitsFile } from './visits'
import { MARGIN, rate, respond, type Rating, type Response } from './rating'

export interface Boot { drawing: Response; limit: Rating; freq: number[]; shapes: Float64Array[] }
export interface Exam {
  /** first 40 s of each sensor's vertical channel, m/s2 */
  traces: Float32Array[]
  rate: number
  seconds: number
  /** averaged vibration spectrum in relative decibels, before and after */
  spectrum: { hz: Float32Array; before: Float32Array; after: Float32Array }
  freq: { before: number[]; after: number[] }
  diagnosis: Diagnosis
  /** the drawing with the most likely damage applied; null when no damage was found */
  assumed: Response | null
  /** lowest limit across all plausible suspects */
  assumedLimit: Rating | null
}
export type Ask =
  | { id: number; kind: 'boot' }
  | { id: number; kind: 'examine'; member: number | null; loss: number; sensors: SensorCount; seed: number }

const own = trueModes(built, design)
const hyps = new Map<SensorCount, Hypotheses>()

/** The posted limit must hold for every suspect that is still plausible, not only the first. */
function safest(suspects: Suspect[]) {
  let worst: Rating | null = null, covered = 0
  for (const s of suspects.slice(0, 5)) {
    const k = healthy()
    k[s.member] = 1 - Math.min(0.95, s.loss + MARGIN)
    const r = rate(respond(k))
    if (!worst || r.tonnes < worst.tonnes) worst = r
    covered += s.probability
    if (covered > 0.95) break
  }
  return worst!
}

function examine(q: Extract<Ask, { kind: 'examine' }>): Exam {
  const { sensors } = q
  if (!hyps.has(sensors)) hyps.set(sensors, loadHypotheses(atlas, calibration as never, sensors))
  const { before, curve: earlier } = readVisits(visits as VisitsFile, sensors)
  const stiffness = Float64Array.from(built)
  if (q.member !== null) stiffness[q.member] *= 1 - q.loss
  const channels = listen(q.member === null ? own : trueModes(stiffness, design), sensors, q.seed)
  // From here on the code only sees the recordings
  const sp = spectra(channels)
  const now = identify(sp, design.freq, reference(design, sensors))
  const diagnosis = diagnose(change(now, before), hyps.get(sensors)!)
  let assumed: Response | null = null
  if (diagnosis.healthy < 0.5) {
    const s = healthy(), top = diagnosis.suspects[0]
    s[top.member] = 1 - top.loss
    assumed = respond(s)
  }
  return {
    traces: channels.filter((_, i) => i % 2 === 0).map((c) => Float32Array.from(c.subarray(0, 40 * FS))),
    rate: FS, seconds: SAMPLES / FS,
    spectrum: { hz: Float32Array.from({ length: POINTS }, (_, i) => ((i + 0.5) * HZ_MAX) / POINTS), before: earlier, after: curve(sp) },
    freq: { before: before.freq, after: now.freq },
    diagnosis, assumed, assumedLimit: assumed && safest(diagnosis.suspects),
  }
}

self.onmessage = (e: MessageEvent<Ask>) => {
  const q = e.data
  try {
    if (q.kind === 'boot') {
      const drawing = respond(healthy())
      const value: Boot = { drawing, limit: rate(drawing), freq: Array.from(design.freq.slice(0, TRACKED)), shapes: design.shape.slice(0, 8) }
      self.postMessage({ id: q.id, value })
    } else self.postMessage({ id: q.id, value: examine(q) })
  } catch (err) {
    console.error(err)
    self.postMessage({ id: q.id, error: q.kind === 'boot' ? 'The bridge model could not be prepared. Reload the page to try again.' : 'The recording could not be analysed. Listen again, or reload the page if this keeps happening.' })
  }
}

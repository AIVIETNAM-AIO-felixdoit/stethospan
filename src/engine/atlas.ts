/** Loads the precomputed damage atlas and calibration into ready-to-score hypotheses. */
import { mainMembers } from './bridge'
import { LOSSES, prepare, type Calibration, type Change, type Hypotheses } from './diagnose'
import { normalise, TRACKED } from './identify'
import { channelDofs, type SensorCount } from './listen'

export interface AtlasFile {
  /** healthy frequencies, then per member, per loss: log-frequency changes (TRACKED) */
  freq: number[]
  /** healthy shape, then per member per loss, at the 28 channels of the full layout, scaled by 1e4 */
  shape: number[]
}
export interface CalibrationFile { [sensors: string]: { freq: number[]; shape: number[][]; temper: number; modelError: number } }

const FULL = channelDofs(14)

export function loadAtlas(file: AtlasFile, sensors: SensorCount): Change[][] {
  const pick = channelDofs(sensors).map((d) => FULL.indexOf(d))
  const read = (block: number, m: number, ref?: Float64Array) => {
    const at = (block * TRACKED + m) * FULL.length
    return normalise(Float64Array.from(pick, (c) => file.shape[at + c]), ref)
  }
  const base = Array.from({ length: TRACKED }, (_, m) => read(0, m))
  const levels = LOSSES.length - 1
  return mainMembers.map((_, k) => Array.from({ length: levels }, (_, l) => {
    const block = 1 + k * levels + l
    return {
      freq: Float64Array.from({ length: TRACKED }, (_, m) => file.freq[(block - 1) * TRACKED + m]),
      shape: base.map((b, m) => read(block, m, b).map((v, i) => v - b[i])),
    }
  }))
}

export function loadHypotheses(atlas: AtlasFile, calibration: CalibrationFile, sensors: SensorCount): Hypotheses {
  const c = calibration[sensors]
  const cal: Calibration = { channels: channelDofs(sensors).length, freq: Float64Array.from(c.freq), shape: c.shape.map((s) => Float64Array.from(s)), temper: c.temper, modelError: c.modelError }
  return prepare(loadAtlas(atlas, sensors), cal)
}

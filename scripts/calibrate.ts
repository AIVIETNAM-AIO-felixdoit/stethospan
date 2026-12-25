/** Builds src/data/atlas.json and src/data/calibration.json. Seeds here never overlap the benchmark's. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { mainMembers, nodes } from '../src/engine/bridge'
import { averageFingerprints, change, LOSSES } from '../src/engine/diagnose'
import { identify, spectra, subset, TRACKED, type Fingerprint } from '../src/engine/identify'
import { channelDofs, type SensorCount } from '../src/engine/listen'
import { spdInverse } from '../src/engine/linalg'
import { assemble, healthy, nodeMass, refineModes, solveModes } from '../src/engine/model'
import { asBuilt, reference, trueModes, listen } from '../src/engine/patient'
import { parallel } from './parallel'

const design = solveModes(assemble(healthy()), 24)
const FULL = channelDofs(14)
const LAYOUT: SensorCount[] = [14, 10, 6]
const BRIDGES = 45, BASE = 6, TESTS = 6

const parts = await parallel((shard, of) => {
  const atlas: Record<number, { freq: number[]; shape: number[] }> = {}
  mainMembers.forEach((mem, k) => {
    if (k % of !== shard) return
    const freq: number[] = [], shape: number[] = []
    for (const loss of LOSSES.slice(1)) {
      const s = healthy(); s[mem.index] = 1 - loss
      const d = refineModes(assemble(s), design, 5)
      const used = new Set<number>()
      for (let m = 0; m < TRACKED; m++) {
        let best = -1, sc = -1, sign = 1
        for (let j = 0; j < 18; j++) {
          if (used.has(j)) continue
          let c = 0
          for (let i = 0; i < nodes.length * 3; i++) c += design.shape[m][i] * d.shape[j][i] * nodeMass[(i / 3) | 0]
          if (Math.abs(c) > sc) { sc = Math.abs(c); best = j; sign = Math.sign(c) }
        }
        used.add(best)
        freq.push(+Math.log(d.freq[best] / design.freq[m]).toFixed(6))
        FULL.forEach((x) => shape.push(+(1e4 * sign * d.shape[best][x]).toFixed(1)))
      }
    }
    atlas[k] = { freq, shape }
  })
  const noise: Record<number, number[][]> = { 14: [], 10: [], 6: [] }
  for (let b = shard; b < BRIDGES; b += of) {
    const modes = trueModes(asBuilt(50_000 + b), design)
    const seen: Record<number, Fingerprint[]> = { 14: [], 10: [], 6: [] }
    for (let v = 0; v < BASE + TESTS; v++) {
      const sp = spectra(listen(modes, 14, 60_000_000 + b * 1000 + v))
      for (const n of LAYOUT) {
        seen[n].push(identify(subset(sp, channelDofs(n).map((d) => FULL.indexOf(d))), design.freq, reference(design, n)))
      }
    }
    for (const n of LAYOUT) {
      const base = averageFingerprints(seen[n].slice(0, BASE))
      for (const f of seen[n].slice(BASE)) { const c = change(f, base); noise[n].push([...c.freq, ...c.shape.flatMap((s) => [...s])]) }
    }
  }
  return { atlas, noise }
})

const levels = LOSSES.length - 1
const file = { freq: [] as number[], shape: [] as number[] }
for (let m = 0; m < TRACKED; m++) FULL.forEach((x) => file.shape.push(+(1e4 * design.shape[m][x]).toFixed(1)))
mainMembers.forEach((_, k) => { const a = parts[k % parts.length].atlas[k]; file.freq.push(...a.freq); file.shape.push(...a.shape) })
if (file.freq.length !== mainMembers.length * levels * TRACKED) throw new Error('atlas size')

/** Covariance about zero with shrinkage towards its diagonal, plus a floor for model error. */
function precision(rows: number[][], from: number, n: number, floor: number) {
  const C = new Float64Array(n * n)
  for (const r of rows) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) C[i * n + j] += (r[from + i] * r[from + j]) / rows.length
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) C[i * n + j] = i === j ? C[i * n + j] + floor : C[i * n + j] * 0.9
  return Array.from(spdInverse(C, n), (v) => +v.toPrecision(5))
}
const calibration: Record<number, unknown> = {}
for (const n of LAYOUT) {
  const rows = parts.flatMap((p) => p.noise[n]), nc = channelDofs(n).length
  console.log(n, 'sensors, frequency noise %', Array.from({ length: TRACKED }, (_, m) => (100 * Math.sqrt(rows.reduce((s, r) => s + r[m] ** 2, 0) / rows.length)).toFixed(2)).join(' '))
  calibration[n] = {
    freq: precision(rows, 0, TRACKED, 0.0007 ** 2),
    shape: Array.from({ length: TRACKED }, (_, m) => precision(rows, TRACKED + m * nc, nc, 0.004 ** 2)),
    temper: 0.25, modelError: 0.03,
  }
}
mkdirSync('src/data', { recursive: true })
writeFileSync('src/data/atlas.json', JSON.stringify(file))
writeFileSync('src/data/calibration.json', JSON.stringify(calibration))

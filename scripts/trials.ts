/**
 * Simulates blind trials and keeps the measured changes in .cache, keyed by the code
 * that produced them, so scoring can be re-run without repeating the simulation.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { mainMembers } from '../src/engine/bridge'
import { averageFingerprints, change, type Change } from '../src/engine/diagnose'
import { identify, spectra, subset, type Fingerprint } from '../src/engine/identify'
import { channelDofs, type SensorCount } from '../src/engine/listen'
import { assemble, healthy, solveModes } from '../src/engine/model'
import { asBuilt, listen, reference, trueModes } from '../src/engine/patient'
import { makeRng } from '../src/engine/rng'
import { parallel } from './parallel'

export const LAYOUT: SensorCount[] = [14, 10, 6]
export const LOSS = [0.2, 0.4, 0.6]
const BRIDGES = 6, HEALTHY = 60, VISITS = 6
export interface Measured { member: number; loss: number; change: Record<number, Change> }

export async function trials(round: number): Promise<Measured[]> {
  const sources = ['engine/bridge', 'engine/model', 'engine/listen', 'engine/identify', 'engine/patient', 'engine/signal', 'engine/rng', 'engine/linalg']
  const key = createHash('sha1').update(sources.map((f) => readFileSync(`src/${f}.ts`, 'utf8')).join() + readFileSync('scripts/trials.ts', 'utf8')).digest('hex').slice(0, 10)
  const path = `.cache/trials-${round}-${key}.json`
  if (!existsSync(path)) {
    const parts = await parallel((shard, of) => simulate(round, shard, of))
    mkdirSync('.cache', { recursive: true })
    writeFileSync(path, JSON.stringify(parts.flat()))
  }
  const read = (a: number[]) => Float64Array.from(a)
  return (JSON.parse(readFileSync(path, 'utf8')) as { member: number; loss: number; change: Record<number, { freq: number[]; shape: number[][] }> }[])
    .map((t) => ({ ...t, change: Object.fromEntries(LAYOUT.map((n) => [n, { freq: read(t.change[n].freq), shape: t.change[n].shape.map(read) }])) }))
}

function simulate(round: number, shard: number, of: number) {
  const design = solveModes(assemble(healthy()), 24)
  const FULL = channelDofs(14)
  const ref = Object.fromEntries(LAYOUT.map((n) => [n, reference(design, n)]))
  const pick = Object.fromEntries(LAYOUT.map((n) => [n, channelDofs(n).map((d) => FULL.indexOf(d))]))
  const jobs = [...mainMembers.flatMap((_, k) => LOSS.map((loss) => ({ k, loss }))), ...Array.from({ length: HEALTHY }, () => ({ k: -1, loss: 0 }))]
  const plain = (c: Change) => ({ freq: Array.from(c.freq, (v) => +v.toFixed(7)), shape: c.shape.map((s) => Array.from(s, (v) => +v.toFixed(6))) })
  const out: unknown[] = []
  for (let b = shard; b < BRIDGES; b += of) {
    const built = asBuilt(7_000 + round * 100 + b)
    const own = trueModes(built, design)
    const seen: Record<number, Fingerprint[]> = { 14: [], 10: [], 6: [] }
    for (let v = 0; v < VISITS; v++) {
      const sp = spectra(listen(own, 14, 800_000_000 + round * 100_000 + b * 100 + v))
      for (const n of LAYOUT) seen[n].push(identify(subset(sp, pick[n]), design.freq, ref[n]))
    }
    const base = Object.fromEntries(LAYOUT.map((n) => [n, averageFingerprints(seen[n])]))
    jobs.forEach(({ k, loss }, j) => {
      if ((j + round) % BRIDGES !== b) return
      const r = makeRng(round * 10_000 + j)
      const s = Float64Array.from(built)
      const actual = loss ? loss + 0.08 * (r.uniform() - 0.5) : 0
      if (k >= 0) s[mainMembers[k].index] *= 1 - actual
      const sp = spectra(listen(k < 0 ? own : trueModes(s, design), 14, 900_000_000 + round * 10_000 + j))
      out.push({ member: k < 0 ? -1 : mainMembers[k].index, loss: +actual.toFixed(3), change: Object.fromEntries(LAYOUT.map((n) => [n, plain(change(identify(subset(sp, pick[n]), design.freq, ref[n]), base[n]))])) })
    })
  }
  return out
}

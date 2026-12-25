/**
 * Blind trials: damage one member of a bridge the method has never seen, listen once, diagnose.
 *   npm run benchmark -- fit      tunes the confidence on its own set of trials (round 90)
 *   npm run benchmark -- 1 2      scores rounds 1 and 2 and writes src/data/benchmark.json
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { loadHypotheses } from '../src/engine/atlas'
import { diagnose, weigh } from '../src/engine/diagnose'
import { LAYOUT, LOSS, trials, type Measured } from './trials'

const args = process.argv.slice(2)
const read = (f: string) => JSON.parse(readFileSync(`src/data/${f}.json`, 'utf8'))

if (args[0] === 'fit') {
  const set = await trials(90)
  const atlas = read('atlas'), calibration = read('calibration')
  for (const n of LAYOUT) {
    const hyp = loadHypotheses(atlas, calibration, n)
    const evidence = set.map((t) => weigh(t.change[n], hyp))
    let best = { s: Infinity, temper: 1, modelError: 0 }
    for (const temper of [0.7, 0.5, 0.35, 0.25, 0.18, 0.12, 0.08]) for (const modelError of [0, 0.01, 0.02, 0.03, 0.04, 0.06]) {
      Object.assign(hyp.cal, { temper, modelError })
      const s = set.reduce((q, t, i) => {
        const d = diagnose(t.change[n], hyp, 0.5, evidence[i])
        return q - Math.log(Math.max(1e-9, t.member < 0 ? d.healthy : d.suspects.find((x) => x.member === t.member)!.probability)) / set.length
      }, 0)
      if (s < best.s) best = { s, temper, modelError }
    }
    console.log(n, best)
    Object.assign(calibration[n], { temper: best.temper, modelError: best.modelError })
  }
  writeFileSync('src/data/calibration.json', JSON.stringify(calibration))
} else {
  const rounds = (args.length ? args : ['1']).map(Number)
  const set: Measured[] = []
  for (const r of rounds) set.push(...(await trials(r)))
  const atlas = read('atlas'), calibration = read('calibration')
  const all = LAYOUT.flatMap((n) => {
    const hyp = loadHypotheses(atlas, calibration, n)
    return set.map((t) => {
      const d = diagnose(t.change[n], hyp), top = d.suspects[0]
      return { n, member: t.member, loss: t.loss, healthy: +d.healthy.toFixed(3), rank: d.suspects.findIndex((x) => x.member === t.member), top: top.member, topP: +top.probability.toFixed(3), topLoss: +top.loss.toFixed(2) }
    })
  })
  type T = (typeof all)[number]
  const pct = (a: T[], f: (t: T) => boolean) => `${((100 * a.filter(f).length) / a.length).toFixed(0)}%`.padStart(5)
  for (const n of LAYOUT) {
    const mine = all.filter((x) => x.n === n), h = mine.filter((x) => x.member < 0)
    console.log(`${n} sensors  false alarms ${pct(h, (x) => x.healthy < 0.5)} of ${h.length}`)
    for (const l of LOSS) {
      const r = mine.filter((x) => x.member >= 0 && Math.abs(x.loss - l) < 0.05)
      const err = r.filter((x) => x.rank === 0).map((x) => Math.abs(x.topLoss - x.loss))
      console.log(`  loss ~${l}: noticed ${pct(r, (x) => x.healthy < 0.5)}  first guess ${pct(r, (x) => x.rank === 0)}  top three ${pct(r, (x) => x.rank < 3)}  loss error ${(err.reduce((a, b) => a + b, 0) / err.length).toFixed(3)}  (${r.length})`)
    }
    for (const [a, b] of [[0.9, 1.01], [0.6, 0.9], [0.3, 0.6]]) {
      const s = mine.filter((x) => x.topP >= a && x.topP < b)
      console.log(`  says ${a}-${Math.min(b, 1)}: right ${pct(s, (x) => x.rank === 0)} of ${s.length}`)
    }
  }
  writeFileSync('src/data/benchmark.json', JSON.stringify({ rounds, bridges: rounds.length * 6, trials: all }))
}

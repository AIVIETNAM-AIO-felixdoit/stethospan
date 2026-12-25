import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { loadHypotheses } from '../src/engine/atlas'
import { members } from '../src/engine/bridge'
import { change, diagnose } from '../src/engine/diagnose'
import { assemble, healthy, solveModes } from '../src/engine/model'
import { MARGIN } from '../src/engine/rating'
import { asBuilt, baseline, trueModes, visit } from '../src/engine/patient'

const read = (f: string) => JSON.parse(readFileSync(`src/data/${f}.json`, 'utf8'))
const design = solveModes(assemble(healthy()), 24), hyp = loadHypotheses(read('atlas'), read('calibration'), 14)
const built = asBuilt(424_242), own = trueModes(built, design), before = baseline(own, design, 14, 515, 6)

test('an undamaged bridge is called undamaged', () => {
  expect(diagnose(change(visit(own, design, 14, 99).fingerprint, before), hyp).healthy).toBeGreaterThan(0.5)
}, 30_000)
test('a weakened chord is found from vibration alone', () => {
  const m = members.find((x) => x.id === 'U3-U4S')!, s = Float64Array.from(built)
  s[m.index] *= 0.5
  const d = diagnose(change(visit(trueModes(s, design), design, 14, 98).fingerprint, before), hyp)
  expect(d.suspects[0].member).toBe(m.index)
  expect(Math.abs(d.suspects[0].loss - 0.5)).toBeLessThan(0.15)
}, 30_000)
test('the safety margin covers every underestimated loss in the blind trials', () => {
  const right = (read('benchmark').trials as { member: number; rank: number; loss: number; topLoss: number }[]).filter((t) => t.member >= 0 && t.rank === 0)
  expect(right.length).toBeGreaterThan(800)
  expect(Math.max(...right.map((t) => t.loss - t.topLoss))).toBeLessThan(MARGIN)
})

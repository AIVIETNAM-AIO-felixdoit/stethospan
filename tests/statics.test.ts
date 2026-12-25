import { expect, test } from 'vitest'
import { HEIGHT, PANEL, SPAN, WIDTH, members, nodes, nodeIndex } from '../src/engine/bridge'
import { assemble, axialForces, healthy, solveStatic } from '../src/engine/model'
import { deckShares, rate, respond, TRUCK } from '../src/engine/rating'

const P = 100_000
const F = new Float64Array(nodes.length * 3)
for (let i = 1; i < 8; i++) for (const s of ['N', 'S']) F[nodeIndex(`L${i}${s}`) * 3 + 1] = -P
const solve = (k: Float64Array) => { const f = axialForces(solveStatic(assemble(k), F), k); return (id: string) => f[members.find((m) => m.id === id)!.index] }
const force = solve(healthy())
// The hand calculation knows only the two trusses, so compare it with bracing switched off
const bare = solve(healthy().map((v, i) => (members[i].kind.endsWith('bracing') ? 1e-4 : v)))
const near = (got: number, want: number, tol: number) => expect(Math.abs(got / want - 1), `${got} vs ${want}`).toBeLessThan(tol)

// Hand calculation for one truss with load P at seven panel points
const R = 3.5 * P
const moment = (k: number) => R * k * PANEL - P * PANEL * ((k * (k - 1)) / 2)
const slope = Math.hypot(PANEL, HEIGHT) / HEIGHT

test('without bracing, forces match the method of sections', () => {
  near(bare('U3-U4N'), -moment(4) / HEIGHT, 0.02)
  near(bare('L2-L3N'), moment(2) / HEIGHT, 0.02)
  near(bare('L3-L4N'), moment(3) / HEIGHT, 0.02)
  near(bare('L0-U1N'), -R * slope, 0.02)
  near(bare('U1-L2N'), 2.5 * P * slope, 0.02)
  near(bare('U2-L3N'), 1.5 * P * slope, 0.03)
})
test('bracing relieves the chords slightly', () => {
  for (const id of ['U3-U4N', 'L3-L4N']) {
    const ratio = force(id) / bare(id)
    expect(ratio).toBeLessThan(1)
    expect(ratio).toBeGreaterThan(0.9)
  }
})
test('the bridge is symmetric', () => {
  near(force('U1-L2N'), force('U7-L6S'), 1e-6)
  near(force('L3-L4N'), force('L3-L4S'), 1e-6)
})
test('truck axles are fully handed to the deck nodes', () => {
  const w = deckShares(30, 1, 1.5)
  near(w.reduce((a, b) => a + b, 0), TRUCK.axles.reduce((a, b) => a + b, 0), 1e-9)
  near(w.slice(9).reduce((a, b) => a + b, 0) / w.reduce((a, b) => a + b, 0), 0.5 + 1.5 / WIDTH, 1e-9)
  expect(deckShares(SPAN + 50, 1, 0).every((v) => v === 0)).toBe(true)
})
test('losing steel never raises the weight limit, and the damaged member governs', () => {
  const s = healthy(), m = members.find((x) => x.id === 'U1-L2N')!
  const limits = [1, 0.7, 0.5, 0.3].map((k) => { s[m.index] = k; return rate(respond(s)) })
  for (let i = 1; i < 4; i++) expect(limits[i].tonnes).toBeLessThanOrEqual(limits[i - 1].tonnes)
  expect(limits[0].factor).toBeGreaterThan(1)
  expect(limits[3].governs).toBe(m.index)
})

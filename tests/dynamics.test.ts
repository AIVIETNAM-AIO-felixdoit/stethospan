import { expect, test } from 'vitest'
import { members } from '../src/engine/bridge'
import { assemble, healthy, refineModes, solveModes } from '../src/engine/model'
import { fft } from '../src/engine/signal'

const design = solveModes(assemble(healthy()), 24)

test('fast mode update agrees with the full solution on a badly damaged bridge', () => {
  const s = healthy()
  s[members.find((m) => m.id === 'L0-U1N')!.index] = 0.3
  const asm = assemble(s), full = solveModes(asm, 12), quick = refineModes(asm, design, 5)
  for (let k = 0; k < 12; k++) expect(Math.abs(quick.freq[k] / full.freq[k] - 1)).toBeLessThan(1e-4)
})
test('frequencies follow the square root of stiffness', () => {
  const soft = solveModes(assemble(healthy().map(() => 0.81)), 3)
  for (let k = 0; k < 3; k++) expect(soft.freq[k] / design.freq[k]).toBeCloseTo(0.9, 6)
})
test('damage only ever lowers natural frequencies', () => {
  const s = healthy(); s[members.find((m) => m.id === 'U2-L3S')!.index] = 0.5
  refineModes(assemble(s), design).freq.slice(0, 12).forEach((f, k) => expect(f).toBeLessThanOrEqual(design.freq[k] * (1 + 1e-6)))
})
test('FFT finds a pure tone in the right bin', () => {
  const n = 1024, re = Float64Array.from({ length: n }, (_, t) => Math.cos((2 * Math.PI * 37 * t) / n)), im = new Float64Array(n)
  fft(re, im)
  expect(re[37]).toBeCloseTo(n / 2, 6); expect(Math.hypot(re[38], im[38])).toBeLessThan(1e-6)
})

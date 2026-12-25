/** Small seeded generator (mulberry32) so every run can be reproduced. */
export function makeRng(seed: number) {
  let a = seed >>> 0
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  let spare = 0, has = false
  const normal = () => {
    if (has) {
      has = false
      return spare
    }
    let u = 0, v = 0, r = 0
    do {
      u = uniform() * 2 - 1
      v = uniform() * 2 - 1
      r = u * u + v * v
    } while (r >= 1 || r === 0)
    const k = Math.sqrt((-2 * Math.log(r)) / r)
    spare = v * k
    has = true
    return u * k
  }
  return { uniform, normal }
}
export type Rng = ReturnType<typeof makeRng>

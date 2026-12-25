/** In-place radix-2 FFT. Length must be a power of two. */
const twiddles = new Map<number, { c: Float64Array; s: Float64Array }>()
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length
  let tw = twiddles.get(n)
  if (!tw) {
    tw = { c: new Float64Array(n / 2), s: new Float64Array(n / 2) }
    for (let i = 0; i < n / 2; i++) { tw.c[i] = Math.cos((2 * Math.PI * i) / n); tw.s[i] = -Math.sin((2 * Math.PI * i) / n) }
    twiddles.set(n, tw)
  }
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      let t = re[i]; re[i] = re[j]; re[j] = t
      t = im[i]; im[i] = im[j]; im[j] = t
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, step = n / len
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
      const c = tw.c[k * step], s = tw.s[k * step]
      const a = i + k, b = a + half
      const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c
      re[b] = re[a] - xr; im[b] = im[a] - xi
      re[a] += xr; im[a] += xi
    }
  }
}

/** Nelder-Mead minimiser for the small peak-fitting problems. */
export function nelderMead(f: (x: number[]) => number, x0: number[], step: number[], iters = 160) {
  const n = x0.length
  const pts = [x0, ...x0.map((_, i) => x0.map((v, j) => (i === j ? v + step[i] : v)))].map((x) => ({ x, v: f(x) }))
  for (let it = 0; it < iters; it++) {
    pts.sort((a, b) => a.v - b.v)
    if (Math.abs(pts[n].v - pts[0].v) < 1e-7) break
    const c = x0.map((_, j) => pts.slice(0, n).reduce((s, p) => s + p.x[j], 0) / n)
    const mix = (t: number) => { const x = c.map((v, j) => v + t * (pts[n].x[j] - v)); return { x, v: f(x) } }
    const r = mix(-1)
    if (r.v < pts[0].v) { const e = mix(-2); pts[n] = e.v < r.v ? e : r }
    else if (r.v < pts[n - 1].v) pts[n] = r
    else {
      const k = mix(r.v < pts[n].v ? -0.5 : 0.5)
      if (k.v < Math.min(r.v, pts[n].v)) pts[n] = k
      else for (let i = 1; i <= n; i++) { const x = pts[i].x.map((v, j) => pts[0].x[j] + 0.5 * (v - pts[0].x[j])); pts[i] = { x, v: f(x) } }
    }
  }
  pts.sort((a, b) => a.v - b.v)
  return pts[0]
}

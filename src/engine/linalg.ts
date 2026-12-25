/** Dense linear algebra on row-major Float64Array matrices. */

/** In-place Cholesky, lower triangle. Throws if the matrix is not positive definite. */
export function cholesky(A: Float64Array, n: number): Float64Array {
  for (let j = 0; j < n; j++) {
    const jn = j * n
    let d = A[jn + j]
    for (let k = 0; k < j; k++) d -= A[jn + k] * A[jn + k]
    if (!(d > 0)) throw new Error('The structure is unstable: stiffness matrix is not positive definite')
    d = Math.sqrt(d)
    A[jn + j] = d
    for (let i = j + 1; i < n; i++) {
      const iN = i * n
      let s = A[iN + j]
      for (let k = 0; k < j; k++) s -= A[iN + k] * A[jn + k]
      A[iN + j] = s / d
    }
  }
  return A
}

/** Solve L y = b in place. */
export function forward(L: Float64Array, n: number, b: Float64Array) {
  for (let i = 0; i < n; i++) {
    let s = b[i]
    const iN = i * n
    for (let k = 0; k < i; k++) s -= L[iN + k] * b[k]
    b[i] = s / L[iN + i]
  }
  return b
}

/** Solve L^T x = b in place. */
export function backward(L: Float64Array, n: number, b: Float64Array) {
  for (let i = n - 1; i >= 0; i--) {
    const x = b[i] / L[i * n + i]
    b[i] = x
    const iN = i * n
    for (let k = 0; k < i; k++) b[k] -= L[iN + k] * x
  }
  return b
}

export function cholSolve(L: Float64Array, n: number, b: Float64Array) {
  return backward(L, n, forward(L, n, b))
}

/** Cyclic Jacobi for a symmetric matrix. Eigenvalues ascending, vectors in columns. */
export function jacobiEigen(Ain: Float64Array, n: number) {
  const A = Float64Array.from(Ain)
  const V = new Float64Array(n * n)
  for (let i = 0; i < n; i++) V[i * n + i] = 1
  let scale = 0
  for (let i = 0; i < n * n; i++) scale += A[i] * A[i]
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p * n + q] ** 2
    if (off <= 1e-24 * scale) break
    for (let p = 0; p < n; p++) {
      for (let q = p + 1; q < n; q++) {
        const apq = A[p * n + q]
        if (apq === 0) continue
        const theta = (A[q * n + q] - A[p * n + p]) / (2 * apq)
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1))
        const c = 1 / Math.sqrt(t * t + 1)
        const s = t * c
        for (let k = 0; k < n; k++) {
          const akp = A[k * n + p], akq = A[k * n + q]
          A[k * n + p] = c * akp - s * akq
          A[k * n + q] = s * akp + c * akq
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p * n + k], aqk = A[q * n + k]
          A[p * n + k] = c * apk - s * aqk
          A[q * n + k] = s * apk + c * aqk
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k * n + p], vkq = V[k * n + q]
          V[k * n + p] = c * vkp - s * vkq
          V[k * n + q] = s * vkp + c * vkq
        }
      }
    }
  }
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => A[a * n + a] - A[b * n + b])
  const values = new Float64Array(n)
  const vectors = new Float64Array(n * n)
  order.forEach((o, j) => {
    values[j] = A[o * n + o]
    for (let i = 0; i < n; i++) vectors[i * n + j] = V[i * n + o]
  })
  return { values, vectors }
}

/** Inverse of a small symmetric positive definite matrix. */
export function spdInverse(Ain: Float64Array, n: number) {
  const L = cholesky(Float64Array.from(Ain), n)
  const inv = new Float64Array(n * n)
  const e = new Float64Array(n)
  for (let j = 0; j < n; j++) {
    e.fill(0)
    e[j] = 1
    cholSolve(L, n, e)
    for (let i = 0; i < n; i++) inv[i * n + j] = e[i]
  }
  return inv
}

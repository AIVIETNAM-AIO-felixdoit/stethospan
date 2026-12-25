/**
 * 3D frame finite element model: 12-DOF Euler-Bernoulli beam elements, lumped mass.
 * `stiffness[i]` scales member i: 1 is healthy, 0.4 has lost 60 % of its section.
 */
import { DECK_MASS, E, G, PANELS, members, memberMass, nodes, nodeIndex, supports, type Member } from './bridge'
import { cholSolve, cholesky, jacobiEigen } from './linalg'

export const N = nodes.length
const fixed = new Set(supports.map(([id, d]) => nodeIndex(id) * 3 + d))
/** Free translations (node*3+dir). Rotations carry no mass and are condensed out exactly. */
export const freeT: number[] = []
for (let i = 0; i < N * 3; i++) if (!fixed.has(i)) freeT.push(i)
export const NT = freeT.length
const NR = N * 3
/** position of a translation in the condensed system, or -1 when supported */
export const tPos = new Int32Array(N * 3).fill(-1)
freeT.forEach((t, i) => (tPos[t] = i))

interface Elem { K: Float64Array; T: Float64Array; kl: Float64Array }

function element(m: Member): Elem {
  const p = nodes[m.a], q = nodes[m.b], L = m.length
  const ex = [(q.x - p.x) / L, (q.y - p.y) / L, (q.z - p.z) / L]
  const ref = Math.abs(ex[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]
  const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  let ez = cross(ex, ref)
  const n = Math.hypot(...ez)
  ez = ez.map((v) => v / n)
  const ey = cross(ez, ex)
  const R = [ex, ey, ez]
  const { A, Iy, Iz, J } = m.section
  const k = new Float64Array(144)
  const set = (i: number, j: number, v: number) => { k[i * 12 + j] = v; k[j * 12 + i] = v }
  set(0, 0, (E * A) / L); set(6, 6, (E * A) / L); set(0, 6, (-E * A) / L)
  set(3, 3, (G * J) / L); set(9, 9, (G * J) / L); set(3, 9, (-G * J) / L)
  // Bending in local x-y uses Iy (strong axis, vertical plane for horizontal members)
  const a = (12 * E * Iy) / L ** 3, b = (6 * E * Iy) / L ** 2, c = (4 * E * Iy) / L, d = (2 * E * Iy) / L
  set(1, 1, a); set(7, 7, a); set(1, 7, -a); set(1, 5, b); set(1, 11, b); set(5, 7, -b); set(7, 11, -b)
  set(5, 5, c); set(11, 11, c); set(5, 11, d)
  const a2 = (12 * E * Iz) / L ** 3, b2 = (6 * E * Iz) / L ** 2, c2 = (4 * E * Iz) / L, d2 = (2 * E * Iz) / L
  set(2, 2, a2); set(8, 8, a2); set(2, 8, -a2); set(2, 4, -b2); set(2, 10, -b2); set(4, 8, b2); set(8, 10, b2)
  set(4, 4, c2); set(10, 10, c2); set(4, 10, d2)
  const T = new Float64Array(144)
  for (let blk = 0; blk < 4; blk++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) T[(blk * 3 + i) * 12 + blk * 3 + j] = R[i][j]
  const kl = new Float64Array(144) // k * T
  const K = new Float64Array(144)
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    let s = 0
    for (let l = 0; l < 12; l++) s += k[i * 12 + l] * T[l * 12 + j]
    kl[i * 12 + j] = s
  }
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    let s = 0
    for (let l = 0; l < 12; l++) s += T[l * 12 + i] * kl[l * 12 + j]
    K[i * 12 + j] = s
  }
  return { K, T, kl }
}
const elems = members.map(element)

/** Lumped nodal mass in kg: steel plus deck shared by the bottom panel points. */
export const nodeMass = new Float64Array(N)
for (const m of members) { nodeMass[m.a] += memberMass(m) / 2; nodeMass[m.b] += memberMass(m) / 2 }
for (let i = 0; i <= PANELS; i++) {
  const share = (DECK_MASS * 6 * (i === 0 || i === PANELS ? 0.5 : 1)) / 2
  nodeMass[nodeIndex(`L${i}N`)] += share
  nodeMass[nodeIndex(`L${i}S`)] += share
}

export interface Assembled {
  /** Cholesky factor of the condensed translational stiffness */
  L: Float64Array
  /** condensed translational stiffness */
  K: Float64Array
  /** Krr^-1 Krt, maps translations to rotations (with a minus sign) */
  X: Float64Array
}

export function assemble(stiffness: ArrayLike<number>): Assembled {
  const Ktt = new Float64Array(NT * NT)
  const Krr = new Float64Array(NR * NR)
  const Krt = new Float64Array(NR * NT)
  members.forEach((m, e) => {
    const s = stiffness[e]
    const K = elems[e].K
    const dof = (l: number) => {
      const node = l < 6 ? m.a : m.b
      const r = l % 6
      return r < 3 ? { rot: false, i: tPos[node * 3 + r] } : { rot: true, i: node * 3 + r - 3 }
    }
    for (let i = 0; i < 12; i++) {
      const di = dof(i)
      if (di.i < 0) continue
      for (let j = 0; j < 12; j++) {
        const dj = dof(j)
        if (dj.i < 0) continue
        const v = s * K[i * 12 + j]
        if (di.rot && dj.rot) Krr[di.i * NR + dj.i] += v
        else if (di.rot) Krt[di.i * NT + dj.i] += v
        else if (!dj.rot) Ktt[di.i * NT + dj.i] += v
      }
    }
  })
  cholesky(Krr, NR)
  const X = new Float64Array(NR * NT)
  const col = new Float64Array(NR)
  for (let j = 0; j < NT; j++) {
    for (let i = 0; i < NR; i++) col[i] = Krt[i * NT + j]
    cholSolve(Krr, NR, col)
    for (let i = 0; i < NR; i++) X[i * NT + j] = col[i]
  }
  for (let r = 0; r < NR; r++) for (let i = 0; i < NT; i++) {
    const v = Krt[r * NT + i]
    if (v === 0) continue
    for (let j = 0; j < NT; j++) Ktt[i * NT + j] -= v * X[r * NT + j]
  }
  const L = cholesky(Float64Array.from(Ktt), NT)
  return { L, K: Ktt, X }
}

/** Nodal translations (N*3) under nodal forces (N*3). */
export function solveStatic(asm: Assembled, force: ArrayLike<number>) {
  const b = new Float64Array(NT)
  for (let i = 0; i < NT; i++) b[i] = force[freeT[i]]
  cholSolve(asm.L, NT, b)
  const u = new Float64Array(N * 3)
  for (let i = 0; i < NT; i++) u[freeT[i]] = b[i]
  return u
}

/** Axial force per member in newtons, tension positive. */
export function axialForces(u: Float64Array, stiffness: ArrayLike<number>) {
  const f = new Float64Array(members.length)
  members.forEach((m, e) => {
    const p = nodes[m.a], q = nodes[m.b], L = m.length
    const ext = ((q.x - p.x) * (u[m.b * 3] - u[m.a * 3]) + (q.y - p.y) * (u[m.b * 3 + 1] - u[m.a * 3 + 1]) + (q.z - p.z) * (u[m.b * 3 + 2] - u[m.a * 3 + 2])) / L
    f[e] = (stiffness[e] * E * m.section.A * ext) / L
  })
  return f
}

export interface Modes {
  /** Hz */
  freq: Float64Array
  /** count x (N*3), mass-normalised, supported entries zero */
  shape: Float64Array[]
}

export function solveModes(asm: Assembled, count: number): Modes {
  const ms = new Float64Array(NT)
  for (let i = 0; i < NT; i++) ms[i] = 1 / Math.sqrt(nodeMass[(freeT[i] / 3) | 0])
  const A = new Float64Array(NT * NT)
  for (let i = 0; i < NT; i++) for (let j = 0; j < NT; j++) A[i * NT + j] = asm.K[i * NT + j] * ms[i] * ms[j]
  const { values, vectors } = jacobiEigen(A, NT)
  return pack(values, (i, k) => vectors[i * NT + k] * ms[i], count)
}

function pack(values: ArrayLike<number>, get: (i: number, k: number) => number, count: number): Modes {
  const freq = new Float64Array(count)
  const shape: Float64Array[] = []
  for (let k = 0; k < count; k++) {
    freq[k] = Math.sqrt(Math.max(values[k], 0)) / (2 * Math.PI)
    const s = new Float64Array(N * 3)
    for (let i = 0; i < NT; i++) s[freeT[i]] = get(i, k)
    shape.push(s)
  }
  return { freq, shape }
}

/**
 * Subspace iteration started from a nearby structure's modes. Used to test
 * hundreds of damage hypotheses quickly; agrees with solveModes (see tests).
 */
export function refineModes(asm: Assembled, start: Modes, iterations = 6): Modes {
  const q = start.shape.length
  let Q = start.shape.map((s) => { const v = new Float64Array(NT); for (let i = 0; i < NT; i++) v[i] = s[freeT[i]]; return v })
  const m = new Float64Array(NT)
  for (let i = 0; i < NT; i++) m[i] = nodeMass[(freeT[i] / 3) | 0]
  let lam: Float64Array = new Float64Array(q)
  for (let it = 0; it < iterations; it++) {
    const Y = Q.map((v) => { const y = new Float64Array(NT); for (let i = 0; i < NT; i++) y[i] = v[i] * m[i]; return y })
    const Z = Y.map((y) => cholSolve(asm.L, NT, Float64Array.from(y)))
    const Kq = new Float64Array(q * q), Mq = new Float64Array(q * q)
    for (let a = 0; a < q; a++) for (let b = 0; b <= a; b++) {
      let kk = 0, mm = 0
      for (let i = 0; i < NT; i++) { kk += Z[a][i] * Y[b][i]; mm += Z[a][i] * m[i] * Z[b][i] }
      Kq[a * q + b] = Kq[b * q + a] = kk
      Mq[a * q + b] = Mq[b * q + a] = mm
    }
    // Generalised problem K v = lam M v through the Cholesky factor of M
    const L = cholesky(Mq, q)
    const C = new Float64Array(q * q)
    const tmp = new Float64Array(q)
    for (let j = 0; j < q; j++) {
      for (let i = 0; i < q; i++) tmp[i] = Kq[i * q + j]
      for (let i = 0; i < q; i++) { let s = tmp[i]; for (let k = 0; k < i; k++) s -= L[i * q + k] * tmp[k]; tmp[i] = s / L[i * q + i] }
      for (let i = 0; i < q; i++) C[i * q + j] = tmp[i]
    }
    for (let i = 0; i < q; i++) {
      for (let j = 0; j < q; j++) tmp[j] = C[i * q + j]
      for (let j = 0; j < q; j++) { let s = tmp[j]; for (let k = 0; k < j; k++) s -= L[j * q + k] * tmp[k]; tmp[j] = s / L[j * q + j] }
      for (let j = 0; j < q; j++) C[i * q + j] = tmp[j]
    }
    const { values, vectors } = jacobiEigen(C, q)
    lam = values
    Q = Array.from({ length: q }, (_, k) => {
      const c = new Float64Array(q)
      for (let i = 0; i < q; i++) c[i] = vectors[i * q + k]
      for (let i = q - 1; i >= 0; i--) { let s = c[i]; for (let j = i + 1; j < q; j++) s -= L[j * q + i] * c[j]; c[i] = s / L[i * q + i] }
      const v = new Float64Array(NT)
      for (let a = 0; a < q; a++) for (let i = 0; i < NT; i++) v[i] += c[a] * Z[a][i]
      return v
    })
  }
  return pack(lam, (i, k) => Q[k][i], q)
}

export const healthy = () => new Float64Array(members.length).fill(1)

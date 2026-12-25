/**
 * How heavy a truck may still cross. Follows the rating-factor idea of the AASHTO
 * Manual for Bridge Evaluation (allowable stress, operating level):
 *     RF = (capacity - dead load) / (truck load x impact)
 * Axial force only, as is usual for truss members. Simplified: one truck, no fatigue,
 * gusset plates not checked. A screening number, not a signed load rating.
 */
import { E, PANEL, PANELS, SPAN, WIDTH, YIELD, members, nodeIndex, nodes, type Member } from './bridge'
import { assemble, axialForces, nodeMass, solveStatic } from './model'

export const GRAVITY = 9.81
/** HS20 truck: axle loads in newtons and distance behind the front axle in metres. */
export const TRUCK = { axles: [35_600, 142_300, 142_300], at: [0, 4.27, 8.54] }
export const TRUCK_TONNES = TRUCK.axles.reduce((a, b) => a + b, 0) / GRAVITY / 1000
/** AASHTO impact allowance 15.24 / (span + 38.1), at most 30 %. */
export const IMPACT = 1 + Math.min(0.3, 15.24 / (SPAN + 38.1))
/** Lane centre, metres from the bridge centre line. */
export const LANE = 1.5
/** Added to an estimated steel loss. Covers the largest underestimate in the blind trials, see tests/diagnosis.test.ts. */
export const MARGIN = 0.25
/** Below three tonnes a bridge is closed rather than posted. */
export const CLOSE_BELOW = 3

/** Safe axial force in newtons once the section has shrunk to `remaining`. */
export function capacity(m: Member, remaining = 1) {
  const A = m.section.A * remaining
  const r = Math.sqrt(Math.min(m.section.Iy, m.section.Iz) / m.section.A)
  const slender = m.length / r
  const limit = Math.sqrt((2 * Math.PI ** 2 * E) / YIELD)
  const buckling = slender < limit ? YIELD * (1 - (YIELD * slender ** 2) / (4 * Math.PI ** 2 * E)) : (Math.PI ** 2 * E) / slender ** 2
  return { tension: 0.75 * YIELD * A, compression: (buckling / 1.7) * A }
}

export interface Response {
  /** axial force from the bridge's own weight */
  dead: Float64Array
  /** axial force per newton at each deck node: [north L0..L8, south L0..L8] x members */
  force: Float64Array[]
  /** nodal movement per newton at each deck node */
  move: Float64Array[]
  remaining: Float64Array
}

export const deckNodes = (['N', 'S'] as const).flatMap((s) => Array.from({ length: PANELS + 1 }, (_, i) => nodeIndex(`L${i}${s}`)))

export function respond(stiffness: Float64Array): Response {
  const asm = assemble(stiffness)
  const F = new Float64Array(nodes.length * 3)
  const run = () => { const u = solveStatic(asm, F); return { u, f: axialForces(u, stiffness) } }
  for (let i = 0; i < nodes.length; i++) F[i * 3 + 1] = -GRAVITY * nodeMass[i]
  const dead = run().f
  const force: Float64Array[] = [], move: Float64Array[] = []
  for (const n of deckNodes) { F.fill(0); F[n * 3 + 1] = -1; const r = run(); force.push(r.f); move.push(r.u) }
  return { dead, force, move, remaining: stiffness.map((s) => Math.min(1, s)) }
}

/** Share of the truck carried by each deck node. `front` is the front axle's x, `dir` its heading. */
export function deckShares(front: number, dir: 1 | -1, z: number, axles = TRUCK.axles, at = TRUCK.at) {
  const w = new Float64Array(deckNodes.length)
  axles.forEach((P, i) => {
    const x = front - dir * at[i]
    if (x < 0 || x > SPAN) return
    const p = Math.min(PANELS - 1, Math.floor(x / PANEL)), t = x / PANEL - p
    const south = 0.5 + z / WIDTH
    for (const [side, s] of [[0, 1 - south], [1, south]]) {
      w[side * (PANELS + 1) + p] += P * s * (1 - t)
      w[side * (PANELS + 1) + p + 1] += P * s * t
    }
  })
  return w
}

export interface Rating { tonnes: number; governs: number; factor: number }

export function rate(r: Response): Rating {
  let factor = Infinity, governs = -1
  const caps = members.map((m, i) => capacity(m, r.remaining[i]))
  for (const dir of [1, -1] as const) for (const z of [-LANE, LANE]) for (let x = 0; x <= SPAN + TRUCK.at[2]; x += 0.5) {
    const w = deckShares(dir === 1 ? x : SPAN - x, dir, z)
    for (const m of members) {
      if (!m.main) continue
      let L = 0
      for (let n = 0; n < w.length; n++) if (w[n]) L += w[n] * r.force[n][m.index]
      if (Math.abs(L) < 100) continue
      const D = r.dead[m.index], c = caps[m.index]
      const room = L > 0 ? c.tension - D : c.compression + D
      const rf = Math.max(0, room) / (Math.abs(L) * IMPACT)
      if (rf < factor) { factor = rf; governs = m.index }
    }
  }
  return { factor, governs, tonnes: factor * TRUCK_TONNES }
}

/** What goes on the sign: whole tonnes, rounded down; 0 means closed. */
export const posted = (r: Rating) => (r.tonnes < CLOSE_BELOW ? 0 : Math.floor(r.tonnes))

/** Where every joint is right now: truck sag plus traffic vibration, both exaggerated. */
import { members, nodes } from '../engine/bridge'
import { capacity, deckShares, IMPACT, LANE, TRUCK_TONNES, type Response } from '../engine/rating'
import type { Boot } from '../engine/worker'

export const SAG = 60
export const position = new Float32Array(nodes.length * 3)
export const usage = new Float32Array(members.length)
nodes.forEach((n, i) => position.set([n.x, n.y, n.z], i * 3))

export interface TruckState { front: number; dir: 1 | -1; z: number; tonnes: number }

const caps = new WeakMap<Response, ReturnType<typeof capacity>[]>()

export function update(t: number, r: Response, trucks: TruckState[], shake: number, boot: Boot) {
  const load = new Float64Array(18)
  for (const k of trucks) deckShares(k.front, k.dir, k.z).forEach((w, i) => (load[i] += (w * k.tonnes) / TRUCK_TONNES))
  const amp = boot.freq.slice(0, 6).map((f, k) => (shake * 26 * Math.sin(2 * Math.PI * f * 0.45 * t + k * 1.7) * (0.6 + 0.4 * Math.sin(t * (0.6 + 0.23 * k)))) / (1 + k * 0.5))
  for (let i = 0; i < nodes.length; i++) for (let d = 0; d < 3; d++) {
    let u = 0
    for (let n = 0; n < 18; n++) if (load[n]) u += load[n] * r.move[n][i * 3 + d]
    u *= SAG
    if (shake > 0) for (let k = 0; k < 6; k++) u += amp[k] * boot.shapes[k][i * 3 + d]
    position[i * 3 + d] = (d === 0 ? nodes[i].x : d === 1 ? nodes[i].y : nodes[i].z) + u
  }
  let c = caps.get(r)
  if (!c) { c = members.map((m, i) => capacity(m, r.remaining[i])); caps.set(r, c) }
  for (let i = 0; i < members.length; i++) {
    let f = 0
    for (let n = 0; n < 18; n++) if (load[n]) f += load[n] * r.force[n][i]
    const total = r.dead[i] + f * IMPACT
    usage[i] = total > 0 ? total / c[i].tension : -total / c[i].compression
  }
}

/** Deck height at a point along the road, for wheels and the slab. */
export function deckY(x: number, z: number) {
  if (x <= 0 || x >= 48) return 0
  const p = Math.min(7, Math.floor(x / 6)), t = x / 6 - p, s = 0.5 + z / 7
  const at = (i: number) => position[i * 3 + 1]
  const north = at(p) * (1 - t) + at(p + 1) * t, south = at(16 + p) * (1 - t) + at(17 + p) * t
  return north * (1 - s) + south * s
}
export const EAST: Omit<TruckState, 'front' | 'tonnes'> = { dir: 1, z: LANE }
export const WEST: Omit<TruckState, 'front' | 'tonnes'> = { dir: -1, z: -LANE }

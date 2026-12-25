/**
 * Geometry and sections of the patient: a 48 m steel Pratt through-truss road bridge.
 * Axes: x along the road, y up, z across the road. SI units throughout.
 */
export type MemberKind =
  | 'bottom chord' | 'top chord' | 'end post' | 'vertical' | 'diagonal'
  | 'floor beam' | 'top strut' | 'bottom bracing' | 'top bracing'

export interface Section { A: number; Iy: number; Iz: number; J: number }
export interface Node { id: string; x: number; y: number; z: number }
export interface Member {
  index: number
  id: string
  kind: MemberKind
  a: number
  b: number
  length: number
  section: Section
  /** Members of the two main trusses are the ones the diagnosis covers. */
  main: boolean
}

export const E = 200e9
export const G = 77e9
export const STEEL_DENSITY = 7850
export const YIELD = 250e6
export const PANELS = 8
export const PANEL = 6
export const SPAN = PANELS * PANEL
export const HEIGHT = 8
export const WIDTH = 7
/** 200 mm concrete deck plus surfacing, in kg per metre of road. */
export const DECK_MASS = 3600

const box = (A: number, I: number): Section => ({ A, Iy: I, Iz: I * 0.7, J: I * 0.02 })
const SECTIONS: Record<MemberKind, Section> = {
  'bottom chord': box(0.0125, 1.4e-4),
  'top chord': box(0.0145, 1.9e-4),
  'end post': box(0.0145, 1.9e-4),
  vertical: box(0.0068, 5.2e-5),
  diagonal: box(0.0066, 4.2e-5),
  'floor beam': box(0.0155, 1.0e-3),
  'top strut': box(0.0045, 3.0e-5),
  'bottom bracing': box(0.0034, 1.9e-5),
  'top bracing': box(0.0034, 1.9e-5),
}

export const nodes: Node[] = []
export const members: Member[] = []
const at = new Map<string, number>()

for (const [side, z] of [['N', -WIDTH / 2], ['S', WIDTH / 2]] as const) {
  for (let i = 0; i <= PANELS; i++) {
    at.set(`L${i}${side}`, nodes.length)
    nodes.push({ id: `L${i}${side}`, x: i * PANEL, y: 0, z })
  }
  for (let i = 1; i < PANELS; i++) {
    at.set(`U${i}${side}`, nodes.length)
    nodes.push({ id: `U${i}${side}`, x: i * PANEL, y: HEIGHT, z })
  }
}
export const nodeIndex = (id: string) => at.get(id)!

function add(from: string, to: string, kind: MemberKind, main = false) {
  const a = nodeIndex(from), b = nodeIndex(to)
  const p = nodes[a], q = nodes[b]
  members.push({
    index: members.length,
    id: main ? `${from.slice(0, -1)}-${to}` : `${from}-${to}`,
    kind, a, b, main,
    length: Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z),
    section: SECTIONS[kind],
  })
}

for (const s of ['N', 'S']) {
  for (let i = 0; i < PANELS; i++) add(`L${i}${s}`, `L${i + 1}${s}`, 'bottom chord', true)
  for (let i = 1; i < PANELS - 1; i++) add(`U${i}${s}`, `U${i + 1}${s}`, 'top chord', true)
  add(`L0${s}`, `U1${s}`, 'end post', true)
  add(`U${PANELS - 1}${s}`, `L${PANELS}${s}`, 'end post', true)
  for (let i = 1; i < PANELS; i++) add(`U${i}${s}`, `L${i}${s}`, 'vertical', true)
  for (let i = 1; i < PANELS / 2; i++) add(`U${i}${s}`, `L${i + 1}${s}`, 'diagonal', true)
  for (let i = PANELS / 2 + 1; i < PANELS; i++) add(`U${i}${s}`, `L${i - 1}${s}`, 'diagonal', true)
}
for (let i = 0; i <= PANELS; i++) add(`L${i}N`, `L${i}S`, 'floor beam')
for (let i = 1; i < PANELS; i++) add(`U${i}N`, `U${i}S`, 'top strut')
for (let i = 0; i < PANELS; i++) {
  add(`L${i}N`, `L${i + 1}S`, 'bottom bracing')
  add(`L${i}S`, `L${i + 1}N`, 'bottom bracing')
}
for (let i = 1; i < PANELS - 1; i++) {
  add(`U${i}N`, `U${i + 1}S`, 'top bracing')
  add(`U${i}S`, `U${i + 1}N`, 'top bracing')
}

export const mainMembers = members.filter((m) => m.main)
export const memberMass = (m: Member) => m.section.A * m.length * STEEL_DENSITY
export const steelMass = members.reduce((s, m) => s + memberMass(m), 0)

/** Restrained translations: pinned at the west bank, sliding along the road at the east bank. */
export const supports: [string, number][] = [
  ['L0N', 0], ['L0N', 1], ['L0N', 2], ['L0S', 0], ['L0S', 1], ['L0S', 2],
  [`L${PANELS}N`, 1], [`L${PANELS}N`, 2], [`L${PANELS}S`, 1], [`L${PANELS}S`, 2],
]

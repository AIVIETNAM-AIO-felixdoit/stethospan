import { create } from 'zustand'
import { mainMembers, members, type Member } from './engine/bridge'
import type { SensorCount } from './engine/listen'
import type { Ask, Boot, Exam } from './engine/worker'

const worker = new Worker(new URL('./engine/worker.ts', import.meta.url), { type: 'module' })
const waiting = new Map<number, { ok: (v: never) => void; no: (e: Error) => void }>()
let next = 1
worker.onmessage = (e: MessageEvent<{ id: number; value?: unknown; error?: string }>) => {
  const w = waiting.get(e.data.id)
  waiting.delete(e.data.id)
  if (e.data.error) w?.no(new Error(e.data.error))
  else w?.ok(e.data.value as never)
}
const fail = (message: string) => { for (const w of waiting.values()) w.no(new Error(message)); waiting.clear() }
worker.onerror = () => fail('The calculation could not start in this browser. Reload the page, or try a current version of Chrome, Edge, Firefox or Safari.')
type Question = Ask extends infer A ? (A extends Ask ? Omit<A, 'id'> : never) : never
const ask = <T,>(q: Question) => new Promise<T>((ok, no) => { const id = next++; waiting.set(id, { ok: ok as never, no }); worker.postMessage({ ...q, id }) })

export type Stage = 'choose' | 'listening' | 'checking' | 'result'
export const LISTEN_MS = 7000
export const CHECK_MS = 3200

interface State {
  boot: Boot | null
  error: string | null
  stage: Stage
  /** what the visitor did to the bridge; never passed to the diagnosis or shown until revealed */
  picked: number | null
  /** picked by the app, so the visitor does not know either */
  blind: boolean
  loss: number
  actualLoss: number
  sensors: SensorCount
  truck: number
  exam: Exam | null
  /** members in the order they light up while checking */
  since: number
  revealed: boolean
  hover: number | null
  start: () => Promise<void>
  pick: (m: number | null) => void
  set: (s: Partial<Pick<State, 'loss' | 'sensors' | 'truck' | 'hover'>>) => void
  listen: (how: 'picked' | 'random' | 'none') => Promise<void>
  reveal: () => void
  again: () => void
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

export const useStore = create<State>((set, get) => ({
  boot: null, error: null, stage: 'choose', picked: null, blind: false, loss: 0.45, actualLoss: 0, sensors: 14, truck: 33,
  exam: null, since: 0, revealed: false, hover: null,
  start: async () => {
    if (get().boot) return
    try { set({ boot: await ask<Boot>({ kind: 'boot' }) }) } catch (e) { set({ error: (e as Error).message }) }
  },
  pick: (m) => { if (get().stage === 'choose') set({ picked: m, blind: false }) },
  set: (s) => set(s),
  listen: async (how) => {
    if (!get().boot || get().stage !== 'choose') return
    let { picked, loss } = get()
    if (how === 'random') { picked = mainMembers[Math.floor(Math.random() * mainMembers.length)].index; loss = 0.25 + Math.random() * 0.45 }
    if (how === 'none') { picked = null; loss = 0 }
    if (how === 'picked' && picked === null) return
    set({ stage: 'listening', picked, actualLoss: loss, blind: how === 'random', since: performance.now(), exam: null, revealed: false, hover: null, error: null })
    try {
      const [exam] = await Promise.all([
        ask<Exam>({ kind: 'examine', member: picked, loss, sensors: get().sensors, seed: Math.floor(Math.random() * 2 ** 31) }).then((x) => { set({ exam: x }); return x }),
        wait(LISTEN_MS),
      ])
      set({ stage: 'checking', since: performance.now(), exam })
      await wait(CHECK_MS)
      set({ stage: 'result', since: performance.now(), revealed: how === 'none' })
    } catch (e) { set({ stage: 'choose', error: (e as Error).message }) }
  },
  reveal: () => set({ revealed: true }),
  again: () => set({ stage: 'choose', picked: null, blind: false, exam: null, revealed: false, hover: null }),
}))

/** "L3-L4N" becomes "L3-L4, north truss". */
export const memberName = (m: Member) => `${m.id.slice(0, -1)}, ${m.id.endsWith('N') ? 'north' : 'south'} truss`
export const memberAt = (i: number) => members[i]

/** Members meeting in the same panel, which pass the same force along and so sound alike. */
export function related(a: number, b: number) {
  const A = members[a], B = members[b]
  return a !== b && A.id.slice(-1) === B.id.slice(-1) && [A.a, A.b].some((n) => n === B.a || n === B.b)
}

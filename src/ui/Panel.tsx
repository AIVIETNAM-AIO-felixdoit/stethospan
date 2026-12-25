import { useEffect, useState } from 'react'
import { mainMembers, members, memberMass, steelMass } from '../engine/bridge'
import { posted } from '../engine/rating'
import { CHECK_MS, LISTEN_MS, memberName, related, useStore } from '../store'

/** worldsteel, 2025 average: tonnes of CO2 per tonne of crude steel */
const CO2 = 1.95
export const LEGAL = 40
const pct = (x: number) => `${Math.round(x * 100)}%`

export function Panel() {
  const stage = useStore((s) => s.stage), error = useStore((s) => s.error)
  return (
    <section aria-live="polite" className="z-20 bg-white px-5 pb-6 pt-5 min-[861px]:absolute min-[861px]:right-6 min-[861px]:top-6 min-[861px]:max-h-[calc(100%-48px)] min-[861px]:w-[350px] min-[861px]:overflow-y-auto min-[861px]:rounded-lg min-[861px]:shadow-[0_18px_50px_-12px_rgba(20,38,43,.45)]">
      {error && <p role="alert" className="mb-4 rounded border-2 border-lead p-3 font-medium">{error}</p>}
      {stage === 'choose' && <Choose />}
      {stage === 'listening' && <Busy title="Listening" ms={LISTEN_MS}><Recording /></Busy>}
      {stage === 'checking' && <Busy title="Checking every member" ms={CHECK_MS}>Comparing the vibration with what each of the {mainMembers.length} truss members would sound like if it were losing steel.</Busy>}
      {stage === 'result' && <Result />}
    </section>
  )
}

const Title = ({ children }: { children: React.ReactNode }) => <h2 className="font-sign text-3xl font-bold leading-none">{children}</h2>

function Choose() {
  const { boot, picked, loss, sensors, set, listen, pick } = useStore()
  const m = picked === null ? null : members[picked]
  return (
    <>
      <Title>Damage a member</Title>
      <p className="mt-2 leading-snug text-slate">Click any steel member of the two side trusses, then choose how much of it has rusted away. The diagnosis is not told.</p>
      <label className="mt-4 block font-semibold" htmlFor="member">Member</label>
      <select id="member" value={picked ?? ''} onChange={(e) => pick(e.target.value === '' ? null : +e.target.value)} className="mt-1 w-full rounded-md border-[1.5px] border-[#9fb0b4] bg-white px-3 py-2.5">
        <option value="">Click the bridge or choose here</option>
        {mainMembers.map((x) => <option key={x.index} value={x.index}>{memberName(x)} ({x.kind})</option>)}
      </select>
      <div className="mt-4 flex items-baseline justify-between"><label className="font-semibold" htmlFor="loss">Steel lost</label><output className="font-sign text-2xl font-bold">{pct(loss)}</output></div>
      <input id="loss" type="range" min={0.15} max={0.8} step={0.05} value={loss} onChange={(e) => set({ loss: +e.target.value })} />
      <fieldset className="mt-2">
        <legend className="font-semibold">Sensors on the deck</legend>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {([14, 10, 6] as const).map((n) => (
            <label key={n} className={`cursor-pointer rounded-md border-[1.5px] py-1.5 text-center font-semibold has-focus-visible:outline-3 ${n === sensors ? 'border-ink bg-ink text-white' : 'border-[#9fb0b4]'}`}>
              <input type="radio" name="sensors" className="sr-only" checked={n === sensors} onChange={() => set({ sensors: n })} />{n}
            </label>
          ))}
        </div>
      </fieldset>
      <button className="go mt-5" disabled={!m || !boot} onClick={() => listen('picked')}>{!boot ? 'Preparing the bridge' : m ? 'Listen to the bridge' : 'Choose a member first'}</button>
      <button className="alt mt-2.5" disabled={!boot} onClick={() => listen('random')}>Damage one at random</button>
      <button className="text-link mt-3.5 text-[15px]" disabled={!boot} onClick={() => listen('none')}>Listen without damaging it</button>
    </>
  )
}

function Recording() {
  const sensors = useStore((s) => s.sensors)
  return <>{sensors} accelerometers are recording how the deck shakes under traffic. This is eight and a half minutes of simulated vibration, sped up. The bridge's movement is exaggerated so you can see it.</>
}

function Busy({ title, ms, children }: { title: string; ms: number; children: React.ReactNode }) {
  const since = useStore((s) => s.since), [k, setK] = useState(0)
  useEffect(() => {
    let id = 0
    const tick = () => { setK(Math.min(1, (performance.now() - since) / ms)); id = requestAnimationFrame(tick) }
    tick()
    return () => cancelAnimationFrame(id)
  }, [since, ms])
  return (
    <>
      <Title>{title}</Title>
      <p className="mt-2 leading-snug text-slate">{children}</p>
      <div className="mt-5 h-2 overflow-hidden rounded bg-fog" role="progressbar" aria-label={title} aria-valuenow={Math.round(k * 100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full bg-caution" style={{ width: `${k * 100}%` }} /></div>
    </>
  )
}

function Result() {
  const { exam, picked, actualLoss, revealed, reveal, again } = useStore()
  if (!exam) return null
  const { suspects, healthy } = exam.diagnosis
  if (!exam.assumed || !exam.assumedLimit) {
    return (
      <>
        <Title>No damage found</Title>
        <p className="mt-2 leading-snug text-slate">The vibration matches earlier visits to this bridge. Chance that nothing has changed: {pct(healthy)}.</p>
        {picked !== null && !revealed && <button className="alt mt-4" onClick={reveal}>Show what was damaged</button>}
        {picked !== null && revealed && <p className="mt-4 rounded-md bg-fog p-3 leading-snug"><strong>It missed one.</strong> {memberName(members[picked])} had lost {pct(actualLoss)} of its steel. {members[picked].id.startsWith('U4-L4') ? 'This member carries almost no force, so losing steel barely changes how the bridge moves.' : 'Light damage can hide in the everyday variation of a bridge. A second visit or more sensors would help.'}</p>}
        <button className="go mt-5" onClick={again}>Try another</button>
      </>
    )
  }
  const top = suspects[0], m = members[top.member], limit = posted(exam.assumedLimit), kg = memberMass(m)
  const others = suspects.slice(1, 3).filter((s) => s.probability >= 0.01)
  return (
    <>
      <Title>{memberName(m)}</Title>
      <p className="mt-2 leading-snug text-slate">Most likely a {m.kind} that has lost about <strong className="text-ink">{pct(top.loss)}</strong> of its steel.</p>
      <h3 className="mt-4 font-semibold">Where to look first</h3>
      <ul className="mt-1.5 space-y-2">
        {[top, ...others].map((s) => (
          <li key={s.member}>
            <div className="flex justify-between text-[15px]"><span>{memberName(members[s.member])}</span><span className="font-semibold">{s.probability > 0.99 ? 'over 99%' : pct(s.probability)}</span></div>
            <div className="mt-1 h-2 rounded bg-fog"><div className="h-full rounded bg-ink" style={{ width: pct(s.probability) }} /></div>
          </li>
        ))}
      </ul>
      {others[0]?.probability >= 0.05 && related(top.member, others[0].member) && <p className="mt-2.5 text-[15px] leading-snug text-slate">These neighbours share a joint and pass on much the same force, so they are hard to tell apart. Inspect both.</p>}
      {picked !== null && !revealed && <button className="go mt-4" onClick={reveal}>Show the real damage</button>}
      {revealed && <Verdict actual={picked} loss={actualLoss} top={top.member} rank={suspects.findIndex((s) => s.member === picked)} />}
      <div className="mt-5 flex gap-4 border-t border-[#d5dedf] pt-4">
        <Plate limit={exam.assumedLimit.tonnes >= LEGAL ? null : limit} />
        <p className="text-[15px] leading-snug text-slate">
          {exam.assumedLimit.tonnes >= LEGAL ? `Whichever suspect it is, the bridge still carries a ${limit} tonne truck. No weight limit is needed, but plan the repair.`
            : limit === 0 ? 'In the worst case not even a three tonne vehicle has a safe margin. Close the bridge until the member is replaced.'
            : `Trucks over ${limit} tonnes should stay off until the member is replaced. This covers the worst case among the likely suspects.`}
        </p>
      </div>
      <p className="mt-4 text-[15px] leading-snug text-slate">Replacing this member takes <strong className="text-ink">{(kg / 1000).toFixed(1)} t</strong> of steel, about {((kg / 1000) * CO2).toFixed(1)} t of CO₂. Rebuilding the whole steel structure would take {Math.round(steelMass / 1000)} t and {Math.round((steelMass / 1000) * CO2)} t of CO₂.</p>
      <button className="alt mt-5" onClick={again}>Try another</button>
    </>
  )
}

function Verdict({ actual, loss, top, rank }: { actual: number | null; loss: number; top: number; rank: number }) {
  if (actual === null) return <p className="mt-4 rounded-md bg-fog p-3 leading-snug"><strong>False alarm.</strong> Nothing was damaged this time.</p>
  const name = memberName(members[actual])
  return (
    <p className="mt-4 rounded-md bg-fog p-3 leading-snug">
      {actual === top ? <><strong>Correct.</strong> {name} had lost {pct(loss)} of its steel.</>
        : rank < 3 ? <><strong>Close.</strong> The damage was in {name}, number {rank + 1} on the list. It had lost {pct(loss)} of its steel.</>
        : <><strong>Wrong member.</strong> The damage was in {name}, which had lost {pct(loss)} of its steel.</>}
    </p>
  )
}

function Plate({ limit }: { limit: number | null }) {
  const text = limit === null ? ['No limit', 'needed'] : limit === 0 ? ['Bridge', 'closed'] : ['Weight', 'limit']
  return (
    <div className={`flex h-[112px] w-[92px] shrink-0 flex-col items-center justify-center rounded-lg border-[3px] p-1 text-center font-sign font-bold uppercase leading-none ring-4 ${limit === 0 ? 'border-white bg-lead text-white ring-lead' : 'border-ink bg-white ring-white'}`}>
      <span className="text-[21px]">{text[0]}</span><span className="text-[21px]">{text[1]}</span>
      {limit ? <><span className="mt-1 text-[42px] leading-[.85]">{limit}</span><span className="text-[15px]">tonnes</span></> : null}
    </div>
  )
}

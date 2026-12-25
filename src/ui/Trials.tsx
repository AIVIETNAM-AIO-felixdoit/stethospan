import { useState } from 'react'
import data from '../data/benchmark.json'
import { mainMembers, members, nodes, SPAN } from '../engine/bridge'

const LAYOUTS = [14, 10, 6]
const share = <T,>(a: T[], f: (t: T) => boolean) => (a.length ? a.filter(f).length / a.length : 0)
/** Never rounds an imperfect score up to 100%. */
const pct = (x: number) => `${x < 1 ? Math.min(99, Math.round(x * 100)) : 100}%`
/** One hue, light to dark: darker is found more often. */
const shade = (x: number) => { const a = [201, 221, 216], b = [18, 74, 65]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * x)).join(',')})` }

export default function Trials() {
  const [hover, setHover] = useState<number | null>(null)
  const damaged = data.trials.filter((t) => t.member >= 0), sound = data.trials.filter((t) => t.member < 0)
  const full = damaged.filter((t) => t.n === 14), sure = full.filter((t) => t.topP >= 0.9)
  // Both trusses are mirror images, so each member pools the north and south results
  const twin = (i: number) => mainMembers.findIndex((m) => m.index === i) % (mainMembers.length / 2)
  const rate = Array.from({ length: mainMembers.length / 2 }, (_, k) => { const r = full.filter((t) => twin(t.member) === k); return { n: r.length, first: share(r, (t) => t.rank === 0 && t.healthy < 0.5), three: share(r, (t) => t.rank < 3 && t.healthy < 0.5) } })
  const px = (x: number) => 40 + (x / SPAN) * 920, py = (y: number) => 200 - (y / 8) * 153
  return (
    <main className="min-h-full bg-[#eef3f2] px-5 py-8 min-[861px]:px-16 min-[861px]:py-12">
      <div className="mx-auto max-w-[1000px]">
        <a className="text-link" href="#">Back to the bridge</a>
        <h1 className="mt-6 max-w-[20ch] font-sign text-5xl font-bold leading-[.95] min-[861px]:text-7xl">Right first time in {pct(share(full, (t) => t.rank === 0))} of blind trials</h1>
        <p className="mt-4 max-w-[62ch] text-lg leading-relaxed">We damaged one member at a time on {data.bridges} simulated bridges the method had never seen, {full.length} trials in all, and recorded each once with 14 sensors. It noticed a change in {full.filter((t) => t.healthy < 0.5).length} of them, and the true member was among the first three suspects in {full.filter((t) => t.rank < 3).length}. In {sound.filter((t) => t.n === 14).length} recordings of undamaged bridges it raised {sound.filter((t) => t.n === 14 && t.healthy < 0.5).length || 'no'} false alarms.</p>

        <h2 className="mt-12 font-sign text-3xl font-bold">Which members it can hear</h2>
        <p className="mt-1 max-w-[62ch] leading-relaxed text-slate">Darker members were noticed and named first more often. Middle members carry little force, so damage there is harder to hear.</p>
        <svg viewBox="0 0 1000 240" className="mt-3 w-full" role="img" aria-label="Side view of the truss shaded by detection rate">
          {mainMembers.slice(0, 29).map((m, k) => { const a = nodes[m.a], b = nodes[m.b], p = { x1: px(a.x), y1: py(a.y), x2: px(b.x), y2: py(b.y) }; return (
            <g key={m.index} onPointerEnter={() => setHover(k)} onPointerLeave={() => setHover(null)}>
              <line {...p} stroke="transparent" strokeWidth={26} />
              <line {...p} stroke={shade(rate[k].first)} strokeWidth={hover === k ? 16 : 11} strokeLinecap="round" />
            </g>) })}
          {nodes.slice(0, 16).map((n) => <circle key={n.id} cx={px(n.x)} cy={py(n.y)} r={8} fill="#eef3f2" stroke="#14262b" strokeWidth={2.5} />)}
        </svg>
        <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-1">
          <span>Never</span><span className="h-3 w-40 rounded-sm" style={{ background: `linear-gradient(90deg,${shade(0)},${shade(1)})` }} /><span>Every time</span>
          {hover !== null && <strong className="font-semibold">{mainMembers[hover].id.slice(0, -1)}: first in {pct(rate[hover].first)}, top three in {pct(rate[hover].three)} of {rate[hover].n} trials</strong>}
        </div>

        <h2 className="mt-12 font-sign text-3xl font-bold">Fewer sensors, lighter damage</h2>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[560px] text-left [&_td]:py-1.5">
          <thead><tr className="border-b-2 border-ink align-bottom">{['Sensors', 'Steel lost', 'Noticed', 'Right first time', 'In first three', 'Trials'].map((h) => <th key={h} className="py-2 pr-4 font-semibold">{h}</th>)}</tr></thead>
          <tbody>{LAYOUTS.flatMap((n) => [0.2, 0.4, 0.6].map((l, i) => { const r = damaged.filter((t) => t.n === n && Math.abs(t.loss - l) < 0.05); return (
            <tr key={`${n}${l}`} className={i === 2 ? 'border-b border-[#b9c7c9]' : ''}><td className="font-semibold">{i === 0 ? n : ''}</td><td>about {pct(l)}</td><td>{pct(share(r, (t) => t.healthy < 0.5))}</td><td>{pct(share(r, (t) => t.rank === 0))}</td><td>{pct(share(r, (t) => t.rank < 3))}</td><td>{r.length}</td></tr>) }))}</tbody>
        </table></div>
        <p className="mt-3 max-w-[62ch] leading-relaxed text-slate">"Right first time" counts the top suspect even when the change was too small to raise an alarm. When the method gave its top suspect 90% or more with 14 sensors, it was right in {pct(share(sure, (t) => t.rank === 0))} of {sure.length} cases.</p>

        <div className="mt-12 grid gap-10 min-[861px]:grid-cols-2">
          <section><h2 className="font-sign text-3xl font-bold">How it works</h2>
            <ol className="mt-3 list-decimal space-y-2 pl-5 leading-relaxed">
              <li>A 3D frame model of the 48 m bridge ({members.length} members) predicts how it vibrates and how force flows through it.</li>
              <li>Traffic shakes the bridge. Each accelerometer records 8.5 minutes at 64 samples a second, with its own noise.</li>
              <li>The recordings are separated into the bridge's 12 lowest natural vibrations, each with a frequency and a shape.</li>
              <li>Changes since earlier visits are compared with the predicted effect of steel loss in all {mainMembers.length} truss members, and each gets a probability.</li>
              <li>Every plausible suspect goes back into the model, with 25 points more steel loss than estimated, because that covers the largest underestimate in these trials. The weight limit is the heaviest truck that is still safe in the worst of those cases.</li>
            </ol></section>
          <section><h2 className="font-sign text-3xl font-bold">What this does not prove</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed">
              <li>Every bridge and recording here is simulated. Real recordings are the next test.</li>
              <li>To keep the trials fair, each simulated bridge differs from its drawing by about 3% per member, and weather shifts its notes. The method is told neither.</li>
              <li>It needs recordings from when the bridge was in known condition.</li>
              <li>It looks for one damaged member at a time and does not check bracing, deck or joints.</li>
              <li>The weight limit covers axial force under one truck. An engineer must confirm it before a sign goes up.</li>
            </ul></section>
        </div>
        <h2 className="mt-12 font-sign text-3xl font-bold">Sources</h2>
        <ul className="mt-3 max-w-[70ch] space-y-2 leading-relaxed">
          <li><a className="text-link" href="https://eprints.lib.hokudai.ac.jp/repo/huscap/all/54450/easec13-H-2-1.pdf">Vibration tests on a real truss bridge in Japan before and after a diagonal was damaged</a>, the kind of experiment this method should face next.</li>
          <li><a className="text-link" href="https://www.ajot.com/news/worldsteel-association-sustainability-indicators-report-2026">worldsteel Sustainability Indicators 2026</a>: 1.95 t of CO₂ per tonne of crude steel.</li>
          <li>AASHTO Manual for Bridge Evaluation: the rating factor idea behind the weight limit, with the HS20 truck.</li>
        </ul>
      </div>
    </main>
  )
}

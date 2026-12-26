import { useEffect, useRef, useState } from 'react'
import { LISTEN_MS, useStore } from '../store'

const INK = '#14262b', GRID = '#c5d2d3', BEFORE = '#7f9298', AFTER = '#b5402a'

function useCanvas(draw: (g: CanvasRenderingContext2D, w: number, h: number) => boolean | void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c) return // the table is showing instead of the chart
    const g = c.getContext('2d')!
    let id = 0
    const frame = () => {
      const w = c.clientWidth, h = c.clientHeight, d = Math.min(2, devicePixelRatio)
      if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d) }
      g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h)
      if (draw(g, w, h)) id = requestAnimationFrame(frame)
    }
    frame()
    document.fonts.ready.then(() => { cancelAnimationFrame(id); frame() })
    const ro = new ResizeObserver(() => { cancelAnimationFrame(id); frame() })
    ro.observe(c)
    return () => { cancelAnimationFrame(id); ro.disconnect() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return ref
}

/** Chart recorder along the bottom: raw vibration while listening, then the spectrum before and after. */
export function Strip() {
  const stage = useStore((s) => s.stage), exam = useStore((s) => s.exam)
  return (
    <section className="z-10 bg-[#eef3f2] px-5 py-4 min-[861px]:absolute min-[861px]:inset-x-0 min-[861px]:bottom-0 min-[861px]:h-[170px] min-[861px]:pl-8 min-[861px]:pr-[400px] min-[861px]:py-3">
      {(stage === 'choose' || !exam) && <Quiet waiting={stage === 'listening'} />}
      {stage === 'listening' && exam && <Traces />}
      {(stage === 'checking' || stage === 'result') && exam && <Spectrum />}
    </section>
  )
}

function Quiet({ waiting }: { waiting: boolean }) {
  const ref = useCanvas((g, w, h) => {
    g.strokeStyle = GRID; g.lineWidth = 1
    for (let i = 0; i < 7; i++) { const y = Math.round((h * (i + 0.5)) / 7) + 0.5; g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke() }
  }, [])
  return <><h2 className="font-semibold">{waiting ? 'Sensors starting' : 'Vibration recorder'}</h2><canvas ref={ref} className="mt-1 h-[110px] w-full" aria-hidden="true" /></>
}

function Traces() {
  const exam = useStore((s) => s.exam)!, since = useStore((s) => s.since)
  const ref = useCanvas((g, w, h) => {
    const rows = exam.traces.slice(0, exam.traces.length / 2), k = Math.min(1, (performance.now() - since) / LISTEN_MS), row = h / rows.length
    g.lineWidth = 1; g.strokeStyle = INK
    rows.forEach((t, r) => {
      const n = Math.floor(t.length * k), mid = row * (r + 0.5)
      g.beginPath()
      for (let i = 0; i < n; i += 2) { const y = mid - Math.max(-1.1, Math.min(1.1, t[i] / 0.33)) * row * 0.9; i ? g.lineTo((i / t.length) * w, y) : g.moveTo(0, y) }
      g.stroke()
    })
    g.fillStyle = AFTER; g.fillRect(k * w, 0, 2, h)
    return k < 1
  }, [exam, since])
  return <><h2 className="font-semibold">Vertical shaking at each sensor on the north side</h2><canvas ref={ref} className="mt-1 h-[118px] w-full" role="img" aria-label="Vibration traces drawing from left to right" /></>
}

function Spectrum() {
  const { spectrum: s, freq, assumed } = useStore((st) => st.exam)!
  const [at, setAt] = useState<number | null>(null), [table, setTable] = useState(false)
  const pad = { l: 4, b: 22 }
  const all = [...s.before, ...s.after], hi = Math.max(...all) + 2, lo = hi - 44
  const ref = useCanvas((g, w, h) => {
    const X = (f: number) => pad.l + (f / 14) * (w - pad.l * 2), Y = (v: number) => (h - pad.b) * (1 - (Math.max(lo, v) - lo) / (hi - lo))
    g.font = '14px Barlow, sans-serif'; g.fillStyle = '#4a5f65'; g.strokeStyle = GRID; g.lineWidth = 1
    for (let f = 0; f <= 14; f += 2) { const x = Math.round(X(f)) + 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h - pad.b); g.stroke(); g.textAlign = f === 0 ? 'left' : f === 14 ? 'right' : 'center'; g.fillText(f === 14 ? '14 Hz' : `${f}`, x, h - 5) }
    for (const [d, c] of [[s.before, BEFORE], [s.after, AFTER]] as const) {
      g.strokeStyle = c; g.lineWidth = 2; g.lineJoin = 'round'; g.beginPath()
      d.forEach((v, i) => (i ? g.lineTo(X(s.hz[i]), Y(v)) : g.moveTo(X(s.hz[i]), Y(v)))); g.stroke()
    }
    if (at !== null) { g.strokeStyle = INK; g.lineWidth = 1; g.beginPath(); g.moveTo(X(s.hz[at]), 0); g.lineTo(X(s.hz[at]), h - pad.b); g.stroke() }
  }, [s, at, table])
  const shift = freq.after.map((f, i) => ({ i, d: (f / freq.before[i] - 1) * 100 }))
  const most = shift.reduce((a, b) => (Math.abs(b.d) > Math.abs(a.d) ? b : a))
  return (
    <div className="gap-6 min-[861px]:flex">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-5">
          <h2 className="font-semibold">Notes the bridge hums at</h2>
          <span className="flex items-center gap-2 text-[15px]"><i className="h-[3px] w-5" style={{ background: BEFORE }} />Earlier visit</span>
          <span className="flex items-center gap-2 text-[15px]"><i className="h-[3px] w-5" style={{ background: AFTER }} />Now</span>
          {at !== null && !table && <span className="text-[15px]">{s.hz[at].toFixed(1)} Hz: {Math.abs(s.after[at] - s.before[at]).toFixed(0)} dB {s.after[at] >= s.before[at] ? 'louder' : 'quieter'} now</span>}
          <button className="text-link ml-auto text-[15px]" onClick={() => setTable(!table)}>{table ? 'Show the chart' : 'Show the numbers'}</button>
        </div>
        {table ? (
          <div tabIndex={0} role="group" aria-label="Frequency table, earlier visit and now" className="mt-1 h-[118px] overflow-auto"><table className="text-[15px]"><tbody>
            {([['Earlier, Hz', freq.before.map((f) => f.toFixed(3))], ['Now, Hz', freq.after.map((f) => f.toFixed(3))], ['Change', freq.after.map((f, i) => `${((f / freq.before[i] - 1) * 100).toFixed(2)}%`)]] as const).map(([h, v]) => <tr key={h}><th className="whitespace-nowrap pr-5 text-left font-semibold">{h}</th>{v.map((x, i) => <td key={i} className="pr-4 text-right tabular-nums">{x}</td>)}</tr>)}
          </tbody></table></div>
        ) : (
          <canvas ref={ref} className="mt-1 h-[118px] w-full" role="img" aria-label="Vibration spectrum from 0 to 14 hertz, earlier visit and now"
            onPointerMove={(e) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(s.hz.length - 1, Math.round(((e.clientX - r.left) / r.width) * s.hz.length)))) }} onPointerLeave={() => setAt(null)} />
        )}
      </div>
      <p className="mt-2 leading-snug min-[861px]:mt-7 min-[861px]:w-[215px] text-[15px]">{assumed ? <>Biggest change: the {freq.before[most.i].toFixed(2)} Hz note is now {freq.after[most.i].toFixed(2)} Hz, <strong>{Math.abs(most.d).toFixed(1)}% {most.d < 0 ? 'lower' : 'higher'}</strong>. Lost steel makes a bridge softer, so its notes drop.</> : <>No note has moved more than {Math.abs(most.d).toFixed(1)}%. Changes this small come from weather and measurement noise.</>}</p>
    </div>
  )
}

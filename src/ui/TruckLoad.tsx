import { useStore } from '../store'

/** Truck weight and the key to the colours on the steel. */
export function TruckLoad() {
  const { truck, set, exam, stage, boot } = useStore()
  const limit = stage === 'result' && exam?.assumedLimit ? exam.assumedLimit : boot?.limit
  const over = limit && truck > limit.tonnes
  return (
    <div className="bg-white px-5 pb-5 min-[861px]:absolute min-[861px]:bottom-[186px] min-[861px]:left-8 min-[861px]:w-[270px] min-[861px]:rounded-lg min-[861px]:px-4 min-[861px]:py-3">
      <div className="flex items-baseline justify-between"><label htmlFor="truck" className="font-semibold">Truck weight</label><output className="font-sign text-2xl font-bold">{truck} t</output></div>
      <input id="truck" type="range" min={5} max={100} step={1} value={truck} onChange={(e) => set({ truck: +e.target.value })} />
      <div className="mt-1 h-3 rounded-sm" style={{ background: 'linear-gradient(90deg,#4f8a80,#7ba69a 40%,#f0c24b 62%,#e0702a 85%,#a5231b)' }} />
      <div className="mt-1 flex justify-between text-[15px]"><span>Steel at rest</span><span>At its safe limit</span></div>
      {over && <p className="mt-1 text-[15px] font-semibold">Too heavy for this bridge.</p>}
    </div>
  )
}

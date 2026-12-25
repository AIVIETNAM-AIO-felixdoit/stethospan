import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { useStore } from './store'
import { Panel } from './ui/Panel'
import { Strip } from './ui/Strip'
import { TruckLoad } from './ui/TruckLoad'

const Scene = lazy(() => import('./scene/Scene'))
const Trials = lazy(() => import('./ui/Trials'))

class SceneGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  render() {
    if (!this.state.broken) return this.props.children
    return <p className="absolute left-6 top-24 max-w-sm text-lg">The 3D bridge needs WebGL, which this browser has switched off. Turn on hardware acceleration in the browser settings, or open the page in another browser.</p>
  }
}

const useHash = () => {
  const [hash, set] = useState(location.hash)
  useEffect(() => { const f = () => set(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return hash
}

export default function App() {
  const start = useStore((s) => s.start), hash = useHash()
  useEffect(() => { void start() }, [start])
  if (hash === '#trials') return <Suspense fallback={<p className="p-8 text-lg">Loading the trial results</p>}><Trials /></Suspense>
  return (
    <main className="relative flex min-h-full flex-col min-[861px]:block min-[861px]:h-full min-[861px]:overflow-hidden">
      <div className="relative h-[46vh] shrink-0 min-[861px]:absolute min-[861px]:inset-0 min-[861px]:h-auto">
        <SceneGuard><Suspense fallback={null}><Scene /></Suspense></SceneGuard>
      </div>
      <header className="pointer-events-none absolute left-5 top-4 max-w-md min-[861px]:left-8 min-[861px]:top-6">
        <h1 className="font-sign text-4xl font-bold leading-none min-[861px]:text-5xl">Stethospan</h1>
        <p className="mt-1.5 max-w-[19rem] text-base leading-snug min-[861px]:max-w-sm min-[861px]:text-lg">Hide damage in this bridge. It will be found by listening.</p>
        <a className="text-link pointer-events-auto mt-2 inline-block" href="#trials">See how often it is right</a>
      </header>
      <Panel />
      <TruckLoad />
      <Strip />
    </main>
  )
}

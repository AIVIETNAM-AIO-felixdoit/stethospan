import { Html, OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { OrbitControls as Controls } from 'three-stdlib'
import { members, SPAN } from '../engine/bridge'
import { posted } from '../engine/rating'
import { memberName, useStore } from '../store'
import { EAST, position, update, WEST, type TruckState } from './motion'
import { Road, Sensors } from './Road'
import { RoadSign } from './Sign'
import { Truck } from './Truck'
import { Halo, Truss } from './Truss'
import { FOG, SUN, Valley } from './Valley'

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

/** Runs before everything else each frame so all parts agree on where the bridge is. */
function Clockwork({ trucks }: { trucks: TruckState[] }) {
  const shake = useRef(0)
  useFrame(({ clock }, dt) => {
    const s = useStore.getState()
    if (!s.boot) return
    const step = Math.min(dt, 0.05)
    trucks.forEach((t) => {
      t.tonnes = s.truck
      t.front += t.dir * step * (s.stage === 'listening' ? 17 : 9)
      if (t.dir === 1 && t.front > SPAN + 62) t.front = -50
      if (t.dir === -1 && t.front < -62) t.front = SPAN + 50
    })
    shake.current += ((s.stage === 'listening' && !calm ? 1 : 0) - shake.current) * step * 3
    // Colours follow the drawing until a diagnosis exists, so they never give the damage away
    const r = s.stage === 'result' && s.exam?.assumed ? s.exam.assumed : s.boot.drawing
    update(clock.elapsedTime, r, trucks, shake.current < 0.01 ? 0 : shake.current, s.boot)
  }, -1)
  return null
}

const HOME = { eye: new THREE.Vector3(-17, 15, 53), aim: new THREE.Vector3(23, 1.6, 0) }

function Camera() {
  const controls = useRef<Controls>(null)
  const { camera, size } = useThree()
  const goal = useRef<{ eye: THREE.Vector3; aim: THREE.Vector3 } | null>(null)
  const stage = useStore((s) => s.stage), top = useStore((s) => (s.stage === 'result' && !s.revealed && s.exam?.assumed ? s.exam.diagnosis.suspects[0].member : null))
  // Leave room for the panel: beside the bridge on wide screens, below it on narrow ones
  useEffect(() => {
    const c = camera as THREE.PerspectiveCamera, wide = size.width > 860
    if (wide) c.setViewOffset(size.width, size.height, Math.min(170, size.width * 0.115), 62, size.width, size.height)
    else c.clearViewOffset()
    c.fov = wide ? 38 : 58
    c.updateProjectionMatrix()
  }, [camera, size])
  useEffect(() => {
    if (top !== null) {
      const m = members[top], a = m.a * 3, b = m.b * 3, side = m.id.endsWith('N') ? -1 : 1
      const aim = new THREE.Vector3((position[a] + position[b]) / 2, (position[a + 1] + position[b + 1]) / 2, side * 3.5)
      goal.current = { aim, eye: new THREE.Vector3(aim.x - 9, aim.y + 6, 27) }
    } else goal.current = { eye: HOME.eye.clone(), aim: HOME.aim.clone() }
  }, [top, stage])
  useFrame((_, dt) => {
    const c = controls.current
    if (!c || !goal.current) return
    const k = calm ? 1 : 1 - Math.exp(-Math.min(dt, 0.05) * 2.4)
    camera.position.lerp(goal.current.eye, k); c.target.lerp(goal.current.aim, k); c.update()
    if (camera.position.distanceTo(goal.current.eye) < 0.05) goal.current = null
  })
  return <OrbitControls ref={controls} makeDefault target={HOME.aim} enablePan={false} minDistance={12} maxDistance={85} minPolarAngle={0.5} maxPolarAngle={1.62} onStart={() => { goal.current = null }} />
}

function Tag({ member, children, tone }: { member: number; children: React.ReactNode; tone: 'plain' | 'suspect' | 'actual' }) {
  const g = useRef<THREE.Group>(null), { a, b } = members[member]
  useFrame(() => g.current!.position.set((position[a * 3] + position[b * 3]) / 2, (position[a * 3 + 1] + position[b * 3 + 1]) / 2 + 0.5, (position[a * 3 + 2] + position[b * 3 + 2]) / 2))
  return <group ref={g}><Html center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}><div className={`tag tag-${tone}`}>{children}</div></Html></group>
}

function Marks() {
  const { stage, picked, hover, exam, revealed, blind, boot } = useStore()
  const top = stage === 'result' && exam?.assumed ? exam.diagnosis.suspects[0].member : null
  const show = stage === 'result' && revealed && picked !== null && picked !== top ? picked : null
  const limit = stage === 'result' && exam?.assumedLimit && boot && exam.assumedLimit.tonnes < 40 ? posted(exam.assumedLimit) : null
  return (
    <>
      {stage === 'choose' && picked !== null && !blind && <Tag member={picked} tone="plain">{memberName(members[picked])}</Tag>}
      {stage === 'choose' && hover !== null && hover !== picked && <Tag member={hover} tone="plain">{memberName(members[hover])}</Tag>}
      {top !== null && <><Halo member={top} color="#ffd21f" /><Tag member={top} tone="suspect">{revealed && top === picked ? 'Found it' : 'Most likely'}</Tag></>}
      {show !== null && <><Halo member={show} color="#ffffff" /><Tag member={show} tone="actual">Actually damaged</Tag></>}
      <RoadSign limit={limit} />
    </>
  )
}

export default function Scene() {
  const trucks = useMemo<TruckState[]>(() => [{ ...EAST, front: 14, tonnes: 33 }, { ...WEST, front: SPAN + 40, tonnes: 33 }], [])
  return (
    <Canvas shadows="percentage" dpr={[1, 1.75]} camera={{ position: HOME.eye, fov: 38, near: 0.5, far: 1000 }} gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => useStore.getState().pick(null)} role="img" aria-label="3D model of the bridge. Drag to look around.">
      <fogExp2 attach="fog" args={[FOG, 0.0042]} />
      <hemisphereLight args={['#dcebef', '#7d7a5c', 1.5]} />
      <directionalLight position={SUN} intensity={2.6} color="#fff0d6" castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0004} shadow-normalBias={0.05} shadow-camera-left={-55} shadow-camera-right={55} shadow-camera-top={40} shadow-camera-bottom={-40} shadow-camera-near={10} shadow-camera-far={190} />
      <Clockwork trucks={trucks} />
      <Valley />
      <Truss /><Road /><Sensors />
      <Truck state={trucks[0]} paint="#b5402a" /><Truck state={trucks[1]} paint="#2f5d73" />
      <Marks /><Camera />
    </Canvas>
  )
}

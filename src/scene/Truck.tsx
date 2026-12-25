import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { TRUCK } from '../engine/rating'
import { deckY, type TruckState } from './motion'

const WHEEL = 0.5
const none = () => null

/** Three-axle tractor and trailer. Local x = 0 is the front axle, heading +x. */
export function Truck({ state, paint }: { state: TruckState; paint: string }) {
  const root = useRef<THREE.Group>(null), wheels = useRef<THREE.Group>(null)
  const tyre = useMemo(() => new THREE.CylinderGeometry(WHEEL, WHEEL, 0.34, 20).rotateX(Math.PI / 2), [])
  const hub = useMemo(() => new THREE.CylinderGeometry(0.24, 0.24, 0.36, 10).rotateX(Math.PI / 2), [])
  useFrame(() => {
    const g = root.current!, { front, dir, z } = state
    const back = front - dir * TRUCK.at[2], a = deckY(front, z), b = deckY(back, z)
    g.position.set(front, 0.62 + a, z)
    g.rotation.set(0, dir === 1 ? 0 : Math.PI, Math.atan2(a - b, TRUCK.at[2]))
    wheels.current!.children.forEach((w) => (w.rotation.z = (-front * dir) / WHEEL))
  })
  const body = <meshStandardMaterial color={paint} roughness={0.45} metalness={0.1} />
  return (
    <group ref={root}>
      <mesh position={[0.25, 1.75, 0]} castShadow raycast={none}><boxGeometry args={[2.1, 2.1, 2.3]} />{body}</mesh>
      <mesh position={[0.95, 2.95, 0]} rotation={[0, 0, 0.32]} castShadow raycast={none}><boxGeometry args={[0.9, 0.5, 2.0]} />{body}</mesh>
      <mesh position={[1.31, 2.1, 0]} raycast={none}><boxGeometry args={[0.03, 0.85, 2.0]} /><meshStandardMaterial color="#1d3036" roughness={0.12} metalness={0.5} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[0.55, 2.1, s * 1.155]} raycast={none}><boxGeometry args={[0.95, 0.7, 0.02]} /><meshStandardMaterial color="#1d3036" roughness={0.12} metalness={0.5} /></mesh>)}
      <mesh position={[1.36, 0.78, 0]} castShadow raycast={none}><boxGeometry args={[0.22, 0.36, 2.35]} /><meshStandardMaterial color="#d7dcd9" metalness={0.6} roughness={0.35} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[1.48, 1.12, s * 0.85]} raycast={none}><boxGeometry args={[0.04, 0.2, 0.34]} /><meshBasicMaterial color="#fff6d8" toneMapped={false} /></mesh>)}
      <mesh position={[-4.3, 0.92, 0]} castShadow raycast={none}><boxGeometry args={[9.4, 0.22, 1.1]} /><meshStandardMaterial color="#26353a" /></mesh>
      <mesh position={[-5.35, 2.4, 0]} castShadow receiveShadow raycast={none}><boxGeometry args={[8.6, 2.7, 2.45]} /><meshStandardMaterial color="#edf0ec" roughness={0.6} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[-5.35, 1.35, s * 1.232]} raycast={none}><boxGeometry args={[8.6, 0.28, 0.02]} />{body}</mesh>)}
      <group ref={wheels}>
        {TRUCK.at.flatMap((d) => [-1, 1].map((s) => (
          <group key={`${d}${s}`} position={[-d, WHEEL, s * 1.02]}>
            <mesh geometry={tyre} castShadow raycast={none}><meshStandardMaterial color="#1b2224" roughness={0.9} /></mesh>
            <mesh geometry={hub} raycast={none}><meshStandardMaterial color="#c9cfcc" metalness={0.6} roughness={0.4} /></mesh>
          </group>
        )))}
      </group>
    </group>
  )
}

import { useFrame } from '@react-three/fiber'
import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { LAYOUTS } from '../engine/listen'
import { nodeIndex } from '../engine/bridge'
import { useStore } from '../store'
import { deckY, position } from './motion'

const TOP = 0.62
const STEPS = 48
const HALF = 3.0

/** Ribbon of road that follows the sagging deck. */
function ribbon(cross: [number, number][], x0: number, x1: number, steps: number) {
  const g = new THREE.BufferGeometry(), n = cross.length
  const pos = new Float32Array((steps + 1) * n * 2 * 3), idx: number[] = []
  let v = 0
  for (let s = 0; s <= steps; s++) for (let c = 0; c < n; c++) for (let k = 0; k < 2; k++) {
    const p = cross[(c + k) % n]
    pos.set([x0 + ((x1 - x0) * s) / steps, p[1], p[0]], v++ * 3)
  }
  for (let s = 0; s < steps; s++) for (let c = 0; c < n; c++) {
    const a = (s * n + c) * 2, b = a + n * 2
    idx.push(a, a + 1, b, a + 1, b + 1, b)
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals()
  return g
}
const rect = (z0: number, z1: number, y0: number, y1: number): [number, number][] => [[z0, y0], [z0, y1], [z1, y1], [z1, y0]]

function Following({ cross, color, roughness = 0.9, metalness = 0 }: { cross: [number, number][]; color: string; roughness?: number; metalness?: number }) {
  const [geometry, rest] = useMemo(() => { const g = ribbon(cross, 0, 48, STEPS); return [g, Float32Array.from(g.attributes.position.array)] }, [cross])
  useFrame(() => {
    const p = geometry.attributes.position as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setY(i, rest[i * 3 + 1] + deckY(rest[i * 3], rest[i * 3 + 2]))
    p.needsUpdate = true
  })
  return <mesh geometry={geometry} castShadow receiveShadow raycast={() => null} frustumCulled={false}><meshStandardMaterial color={color} roughness={roughness} metalness={metalness} side={THREE.DoubleSide} /></mesh>
}

const SLAB = rect(-HALF, HALF, 0.3, TOP), KERBS = [rect(-HALF, -HALF + 0.22, TOP, 0.82), rect(HALF - 0.22, HALF, TOP, 0.82)]
const RAILS = [-1, 1].flatMap((s) => [1.15, 1.5].map((y) => rect(s * 2.88 - 0.04, s * 2.88 + 0.04, y, y + 0.12)))
const EDGE = [-1, 1].map((s) => rect(s * 2.62 - 0.05, s * 2.62 + 0.05, TOP + 0.004, TOP + 0.01))

export function Road() {
  const posts = useRef<THREE.InstancedMesh>(null), dashes = useRef<THREE.InstancedMesh>(null)
  const M = useMemo(() => new THREE.Matrix4(), [])
  useFrame(() => {
    let k = 0
    for (let x = 0; x <= 48; x += 2) for (const z of [-2.88, 2.88]) posts.current!.setMatrixAt(k++, M.makeScale(0.09, 1, 0.09).setPosition(x, 1.1 + deckY(x, z), z))
    posts.current!.instanceMatrix.needsUpdate = true
    k = 0
    for (let x = -160.5; x < 210; x += 3) dashes.current!.setMatrixAt(k++, M.makeScale(1.5, 0.012, 0.11).setPosition(x, TOP + 0.008 + deckY(x, 0), 0))
    dashes.current!.count = k
    dashes.current!.instanceMatrix.needsUpdate = true
  })
  return (
    <group>
      <Following cross={SLAB} color="#59605f" />
      {KERBS.map((c, i) => <Following key={i} cross={c} color="#b9beb8" />)}
      {EDGE.map((c, i) => <Following key={i} cross={c} color="#eef0ea" />)}
      {RAILS.map((c, i) => <Following key={i} cross={c} color="#c4cbc8" roughness={0.4} metalness={0.6} />)}
      <instancedMesh ref={posts} args={[undefined, undefined, 50]} castShadow raycast={() => null} frustumCulled={false}><boxGeometry /><meshStandardMaterial color="#aab3b0" metalness={0.5} roughness={0.5} /></instancedMesh>
      <instancedMesh ref={dashes} args={[undefined, undefined, 124]} raycast={() => null} frustumCulled={false}><boxGeometry /><meshStandardMaterial color="#f3c534" /></instancedMesh>
      {[-1, 1].map((s) => {
        const x = s < 0 ? -130.2 : 178.2
        return (
          <group key={s}>
            <mesh position={[x, 0.31, 0]} receiveShadow raycast={() => null}><boxGeometry args={[260, 0.62, 7]} /><meshStandardMaterial color="#59605f" roughness={0.95} /></mesh>
            {[-1, 1].map((z) => <mesh key={z} position={[x, 0.625, z * 2.62]} raycast={() => null}><boxGeometry args={[260, 0.012, 0.1]} /><meshStandardMaterial color="#eef0ea" /></mesh>)}
            <mesh position={[s < 0 ? -1.6 : 49.6, -4.2, 0]} castShadow receiveShadow raycast={() => null}><boxGeometry args={[3.6, 7.6, 10]} /><meshStandardMaterial color="#a9aca3" roughness={0.95} /></mesh>
            {[-1, 1].map((z) => <mesh key={z} position={[s < 0 ? -1.4 : 49.4, 0.15, z * 4.4]} castShadow receiveShadow raycast={() => null}><boxGeometry args={[4, 1.6, 0.7]} /><meshStandardMaterial color="#b6b9b0" roughness={0.95} /></mesh>)}
          </group>
        )
      })}
    </group>
  )
}

/** Accelerometers clamped under the deck joints. They ripple while recording. */
export function Sensors() {
  const count = useStore((s) => s.sensors), stage = useStore((s) => s.stage)
  const at = useMemo(() => (['N', 'S'] as const).flatMap((s) => LAYOUTS[count].map((i) => ({ i: nodeIndex(`L${i}${s}`), out: s === 'N' ? -1 : 1 }))), [count])
  const group = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    group.current!.children.forEach((g, k) => {
      const { i, out } = at[k]
      g.position.set(position[i * 3], position[i * 3 + 1] + 0.02, position[i * 3 + 2] + out * 0.46)
      const ring = g.children[2] as THREE.Mesh, p = (clock.elapsedTime * 0.9 + k * 0.13) % 1
      ring.visible = stage === 'listening'
      ring.scale.setScalar(0.4 + p * 2.2)
      ;(ring.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.9
    })
  })
  return (
    <group ref={group}>
      {at.map(({ i }) => (
        <group key={i}>
          <mesh castShadow raycast={() => null}><boxGeometry args={[0.55, 0.42, 0.26]} /><meshStandardMaterial color="#f5b800" roughness={0.5} /></mesh>
          <mesh position={[0.18, 0.4, 0]} raycast={() => null}><cylinderGeometry args={[0.022, 0.022, 0.45]} /><meshStandardMaterial color="#14262b" /></mesh>
          <mesh raycast={() => null}><ringGeometry args={[0.44, 0.52, 32]} /><meshBasicMaterial color="#ffd21f" transparent depthWrite={false} side={THREE.DoubleSide} toneMapped={false} /></mesh>
        </group>
      ))}
    </group>
  )
}

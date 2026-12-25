import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { members, nodes, type MemberKind } from '../engine/bridge'
import { CHECK_MS, useStore } from '../store'
import { position, usage } from './motion'

const SIZE: Record<MemberKind, [number, number]> = {
  'bottom chord': [0.42, 0.36], 'top chord': [0.46, 0.42], 'end post': [0.46, 0.42], vertical: [0.32, 0.3], diagonal: [0.32, 0.28],
  'floor beam': [0.6, 0.26], 'top strut': [0.3, 0.24], 'bottom bracing': [0.13, 0.13], 'top bracing': [0.13, 0.13],
}
const rolled = (k: MemberKind) => k !== 'bottom chord' && k !== 'top chord' && k !== 'end post'

/** Wide-flange profile, unit length along x and unit size across. */
function wideFlange() {
  const s = new THREE.Shape(), w = 0.5, t = 0.11, b = 0.06
  s.moveTo(-w, -w); s.lineTo(w, -w); s.lineTo(w, -w + t); s.lineTo(b, -w + t); s.lineTo(b, w - t); s.lineTo(w, w - t); s.lineTo(w, w)
  s.lineTo(-w, w); s.lineTo(-w, w - t); s.lineTo(-b, w - t); s.lineTo(-b, -w + t); s.lineTo(-w, -w + t); s.closePath()
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false })
  g.translate(0, 0, -0.5); g.rotateY(Math.PI / 2)
  return g
}

/** Paint at rest, then amber, then deep red as a member nears its safe limit. */
const RAMP = ([[0, '#4f8a80'], [0.4, '#7ba69a'], [0.62, '#f0c24b'], [0.85, '#e0702a'], [1, '#a5231b'], [1.5, '#6d0f14']] as const).map(([at, c]) => ({ at, c: new THREE.Color(c) }))
export function stressColor(u: number, out: THREE.Color) {
  for (let i = 1; i < RAMP.length; i++) if (u <= RAMP[i].at) return out.lerpColors(RAMP[i - 1].c, RAMP[i].c, (u - RAMP[i - 1].at) / (RAMP[i].at - RAMP[i - 1].at))
  return out.copy(RAMP[RAMP.length - 1].c)
}

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(0, 0, 1)
export function memberMatrix(i: number, h: number, w: number, out: THREE.Matrix4) {
  const { a, b } = members[i]
  P.set(position[a * 3], position[a * 3 + 1], position[a * 3 + 2])
  X.set(position[b * 3], position[b * 3 + 1], position[b * 3 + 2])
  X.sub(P)
  P.addScaledVector(X, 0.5)
  const L = X.length()
  Z.crossVectors(X, Math.abs(X.y) > 0.98 * L ? SIDE : UP).normalize()
  Y.crossVectors(Z, X).normalize()
  return out.makeBasis(X, Y.multiplyScalar(h), Z.multiplyScalar(w)).setPosition(P)
}

const M = new THREE.Matrix4(), C = new THREE.Color(), GLOW = new THREE.Color('#ffd21f'), PICK = new THREE.Color('#ffffff')

function Members({ list, geometry }: { list: number[]; geometry: THREE.BufferGeometry }) {
  const ref = useRef<THREE.InstancedMesh>(null)
  const drag = useRef(false)
  useLayoutEffect(() => { list.forEach((_, k) => ref.current!.setColorAt(k, C.set('#4f8a80'))) }, [list])
  useFrame(() => {
    const mesh = ref.current!, s = useStore.getState()
    const sweep = s.stage === 'checking' ? (performance.now() - s.since) / CHECK_MS : -1
    list.forEach((i, k) => {
      const [h, w] = SIZE[members[i].kind]
      mesh.setMatrixAt(k, memberMatrix(i, h, w, M))
      stressColor(usage[i], C)
      if (s.stage === 'choose') {
        if (s.picked === i) C.lerp(PICK, 0.85)
        else if (s.hover === i) C.lerp(PICK, 0.5)
      }
      if (sweep >= 0 && members[i].main) {
        const m = members[i], x = (nodes[m.a].x + nodes[m.b].x) / 2
        C.lerp(GLOW, Math.exp(-(((x - (sweep * 1.5 * 60 - 8)) / 4) ** 2)))
      }
      mesh.setColorAt(k, C)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor!.needsUpdate = true
  })
  const over = (e: ThreeEvent<PointerEvent>) => {
    const i = list[e.instanceId ?? -1]
    if (i === undefined || !members[i].main || useStore.getState().stage !== 'choose') return
    e.stopPropagation()
    if (useStore.getState().hover !== i) useStore.getState().set({ hover: i })
    document.body.style.cursor = 'pointer'
  }
  return (
    <instancedMesh ref={ref} args={[geometry, undefined, list.length]} castShadow receiveShadow frustumCulled={false}
      onPointerMove={over}
      onPointerOut={() => { useStore.getState().set({ hover: null }); document.body.style.cursor = '' }}
      onPointerDown={() => { drag.current = false }}
      onClick={(e) => {
        const i = list[e.instanceId ?? -1]
        if (e.delta > 6 || i === undefined || !members[i].main) return
        e.stopPropagation()
        useStore.getState().pick(i)
      }}>
      <meshStandardMaterial roughness={0.55} metalness={0.25} />
    </instancedMesh>
  )
}

/** Gusset plates with bolts where the main members meet. */
function Joints() {
  const plates = useRef<THREE.InstancedMesh>(null), bolts = useRef<THREE.InstancedMesh>(null)
  const BOLTS = useMemo(() => [-0.42, -0.14, 0.14, 0.42].flatMap((x) => [-0.32, 0.32].map((y) => [x, y])), [])
  useFrame(() => {
    let b = 0
    nodes.forEach((n, i) => {
      const x = position[i * 3], y = position[i * 3 + 1], z = position[i * 3 + 2], out = Math.sign(n.z)
      for (const [k, side] of [[0, 1], [1, -1]]) plates.current!.setMatrixAt(i * 2 + k, M.makeScale(1.25, 0.95, 0.04).setPosition(x, y, z + side * 0.25))
      for (const [dx, dy] of BOLTS) bolts.current!.setMatrixAt(b++, M.makeRotationX(Math.PI / 2).setPosition(x + dx, y + dy, z + out * 0.285))
    })
    plates.current!.instanceMatrix.needsUpdate = true
    bolts.current!.instanceMatrix.needsUpdate = true
  })
  return (
    <>
      <instancedMesh ref={plates} args={[undefined, undefined, nodes.length * 2]} castShadow receiveShadow frustumCulled={false} raycast={() => null}>
        <boxGeometry /><meshStandardMaterial color="#5c8f86" roughness={0.6} metalness={0.25} />
      </instancedMesh>
      <instancedMesh ref={bolts} args={[undefined, undefined, nodes.length * BOLTS.length]} frustumCulled={false} raycast={() => null}>
        <cylinderGeometry args={[0.045, 0.045, 0.05, 6]} /><meshStandardMaterial color="#34524d" roughness={0.5} metalness={0.4} />
      </instancedMesh>
    </>
  )
}

/** Outline around one member; pulses so it reads from a distance. */
export function Halo({ member, color }: { member: number; color: string }) {
  const ref = useRef<THREE.Mesh>(null)
  const geometry = useMemo(() => new THREE.BoxGeometry(), [])
  useFrame(({ clock }) => {
    const [h, w] = SIZE[members[member].kind], p = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 4)
    memberMatrix(member, h + 0.35 + 0.2 * p, w + 0.35 + 0.2 * p, ref.current!.matrix)
    ;(ref.current!.material as THREE.MeshBasicMaterial).opacity = 0.38 + 0.25 * p
  })
  return (
    <mesh ref={ref} geometry={geometry} matrixAutoUpdate={false} frustumCulled={false} raycast={() => null} renderOrder={3}>
      <meshBasicMaterial color={color} transparent depthWrite={false} depthTest={false} toneMapped={false} />
    </mesh>
  )
}

export function Truss() {
  const [boxes, flanges, box, flange] = useMemo(() => {
    const all = members.map((m) => m.index)
    return [all.filter((i) => !rolled(members[i].kind)), all.filter((i) => rolled(members[i].kind)), new THREE.BoxGeometry(), wideFlange()]
  }, [])
  return (
    <>
      <Members list={boxes} geometry={box} />
      <Members list={flanges} geometry={flange} />
      <Joints />
    </>
  )
}

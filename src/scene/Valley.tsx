import { useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { makeRng } from '../engine/rng'

export const FOG = new THREE.Color('#cfdcde')
export const SUN = new THREE.Vector3(-46, 58, 62)
const WATER = -8.2

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s) }
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g)
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v
}
const fbm = (x: number, y: number) => noise(x, y) * 0.55 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.17
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** Ground height. The river runs along z between x = 0 and x = 48 and the road stays level. */
export function ground(x: number, z: number) {
  const bend = 10 * Math.sin(z * 0.018) * smooth(14, 80, Math.abs(z))
  const d = Math.abs(x - 24 - bend)
  const bank = smooth(16, 27, d) * 9.4 - 9.6
  const far = smooth(26, 150, d)
  const road = smooth(5, 26, Math.abs(z))
  const hills = far * (6 + 52 * fbm(x * 0.013 + 7, z * 0.013)) * road
  return bank + (fbm(x * 0.09, z * 0.09) - 0.5) * 1.6 * road * smooth(18, 30, d) + hills
}

function Land() {
  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(620, 620, 230, 230).rotateX(-Math.PI / 2).translate(24, 0, 0)
    const p = g.attributes.position, col = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)))
    g.computeVertexNormals()
    const grass = new THREE.Color('#8a9a63'), dry = new THREE.Color('#b1ac74'), rock = new THREE.Color('#8b8a80'), mud = new THREE.Color('#77715e'), c = new THREE.Color()
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), up = g.attributes.normal.getY(i)
      c.lerpColors(grass, dry, fbm(p.getX(i) * 0.05, p.getZ(i) * 0.05)).lerp(rock, 1 - smooth(0.68, 0.86, up)).lerp(mud, 1 - smooth(WATER, WATER + 3, y))
      c.toArray(col, i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }, [])
  return <mesh geometry={geometry} receiveShadow raycast={() => null}><meshStandardMaterial vertexColors roughness={1} /></mesh>
}

function Trees() {
  const crowns = useRef<THREE.InstancedMesh>(null), trunks = useRef<THREE.InstancedMesh>(null)
  const spots = useMemo(() => {
    const r = makeRng(11), out: [number, number, number, number][] = []
    for (let tries = 0; tries < 14000 && out.length < 900; tries++) {
      const x = 24 + (r.uniform() - 0.5) * 420, z = (r.uniform() - 0.62) * 420, y = ground(x, z)
      if (y < -3 || Math.abs(z) < 11 || (z > 14 && z < 95 && x > -40 && x < 90)) continue
      if (fbm(x * 0.03 + 3, z * 0.03) < 0.46) continue
      out.push([x, y, z, 0.6 + r.uniform() * 0.75])
    }
    return out
  }, [])
  useLayoutEffect(() => {
    const M = new THREE.Matrix4(), S = new THREE.Vector3(), c = new THREE.Color(), a = new THREE.Color('#4c6b4a'), b = new THREE.Color('#7f8a48')
    spots.forEach(([x, y, z, s], i) => {
      crowns.current!.setMatrixAt(i, M.makeRotationY(i).scale(S.set(1.9 * s, (1.6 + hash(z, x) * 0.8) * s, 1.7 * s)).setPosition(x, y + 3 * s, z))
      crowns.current!.setColorAt(i, c.lerpColors(a, b, hash(x, z)))
      trunks.current!.setMatrixAt(i, M.makeScale(0.22 * s, 2.4 * s, 0.22 * s).setPosition(x, y + 0.9 * s, z))
    })
    for (const m of [crowns.current!, trunks.current!]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere() }
    crowns.current!.instanceColor!.needsUpdate = true
  }, [spots])
  return (
    <>
      <instancedMesh ref={crowns} args={[undefined, undefined, spots.length]} castShadow raycast={() => null}><icosahedronGeometry args={[1, 1]} /><meshStandardMaterial roughness={1} flatShading /></instancedMesh>
      <instancedMesh ref={trunks} args={[undefined, undefined, spots.length]} raycast={() => null}><cylinderGeometry args={[0.7, 1, 1, 5]} /><meshStandardMaterial color="#5d5245" /></instancedMesh>
    </>
  )
}

function River() {
  const material = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, sun: { value: SUN.clone().normalize() }, fog: { value: FOG }, deep: { value: new THREE.Color('#35606a') }, sky: { value: new THREE.Color('#c3d6da') } },
    vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `
      varying vec3 w; uniform float t; uniform vec3 sun, fog, deep, sky;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float s(vec2 p){ return n(p+vec2(0.,t*.9))*.6+n(p*2.3+vec2(t*.4,t*1.3))*.3+n(p*5.1+vec2(-t*.6,t*1.7))*.12; }
      void main(){
        vec2 p=w.xz*.55; float d=distance(cameraPosition,w); float e=.08;
        float a=s(p); vec3 N=normalize(vec3((a-s(p+vec2(e,0.)))*1.1,1.6*e/.08*.35,(a-s(p+vec2(0.,e)))*1.1)); N=normalize(mix(N,vec3(0,1,0),smoothstep(20.,160.,d)*.8));
        vec3 V=normalize(cameraPosition-w); float F=.04+.96*pow(1.-max(dot(N,V),0.),4.);
        vec3 c=mix(deep,sky,clamp(F+.12,0.,1.)); c+=vec3(1.,.96,.85)*pow(max(dot(reflect(-sun,N),V),0.),140.)*.9;
        c=mix(c,fog,1.-exp(-pow(d*.0042,2.)));
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }), [])
  useFrame((_, dt) => { material.uniforms.t.value += Math.min(dt, 0.05) })
  return <mesh material={material} rotation-x={-Math.PI / 2} position={[24, WATER, 0]} raycast={() => null}><planeGeometry args={[130, 620]} /></mesh>
}

function Sky() {
  const material = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { low: { value: FOG }, high: { value: new THREE.Color('#86aebd') } },
    vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 d; uniform vec3 low, high; void main(){ float h=normalize(d).y; gl_FragColor=vec4(mix(low,high,smoothstep(.02,.55,h)),1.);\n#include <colorspace_fragment>\n}',
  }), [])
  return <mesh material={material} raycast={() => null} frustumCulled={false}><sphereGeometry args={[480, 24, 16]} /></mesh>
}

export const Valley = () => (<><Sky /><Land /><River /><Trees /></>)

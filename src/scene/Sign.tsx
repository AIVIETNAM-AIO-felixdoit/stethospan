import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

/** Posted weight limit at the bridge entrance. `limit` null means no posting is needed, 0 means closed. */
export function RoadSign({ limit }: { limit: number | null }) {
  const [canvas, texture] = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 384; c.height = 480
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    return [c, t] as const
  }, [])
  useEffect(() => {
    const draw = () => {
      const g = canvas.getContext('2d')!, closed = limit === 0
      g.fillStyle = closed ? '#a5231b' : '#ffffff'; g.fillRect(0, 0, 384, 480)
      g.strokeStyle = g.fillStyle = closed ? '#ffffff' : '#14262b'
      g.lineWidth = 10; g.beginPath(); g.roundRect(16, 16, 352, 448, 26); g.stroke()
      g.textAlign = 'center'
      const line = (s: string, y: number, px: number) => { g.font = `700 ${px}px "Barlow Condensed", sans-serif`; g.fillText(s, 192, y) }
      if (closed) { line('BRIDGE', 215, 104); line('CLOSED', 325, 104) }
      else { line('WEIGHT', 112, 88); line('LIMIT', 194, 88); line(`${limit}`, 352, 180); line('TONNES', 432, 72) }
      texture.needsUpdate = true
    }
    draw()
    document.fonts.load('700 80px "Barlow Condensed"').then(draw)
  }, [limit, canvas, texture])
  if (limit === null) return null
  return (
    <group position={[-4.2, 0.6, 5.1]} rotation-y={-0.35}>
      <mesh position={[0, 1.9, -0.06]} castShadow raycast={() => null}><cylinderGeometry args={[0.07, 0.07, 3.9]} /><meshStandardMaterial color="#8f9a98" metalness={0.6} roughness={0.4} /></mesh>
      <mesh position={[0, 3.6, 0]} castShadow raycast={() => null}><boxGeometry args={[2.4, 3, 0.06]} /><meshStandardMaterial color="#8f9a98" /></mesh>
      <mesh position={[0, 3.6, 0.035]} raycast={() => null}><planeGeometry args={[2.4, 3]} /><meshStandardMaterial map={texture} roughness={0.6} /></mesh>
    </group>
  )
}

import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Object3D } from 'three'
import { framePoint, GRID_LINE } from './frame'
import type { FrameSide } from './frame'
import { CORD_COLOR, CORD_DEPTH, CORD_PROFILE_Y, CORD_RADIUS, WIRE_COLOR, WIRE_DEPTH, WIRE_INSET, WIRE_SIZE, wireLayout, wirePositions } from './wireGrid'
import type { WireGrid } from './wireGrid'

function Wires({ start, end, height, grid, vertical }: { start: number; end: number; height: number; grid: Exclude<WireGrid, 'none'>; vertical: boolean }) {
  const mesh = useRef<InstancedMesh>(null)
  const positions = useMemo(() => wirePositions(vertical ? end - start + 2 * WIRE_INSET : height, grid), [start, end, height, grid, vertical])
  useLayoutEffect(() => {
    if (!mesh.current) return
    const object = new Object3D()
    for (const [index, position] of positions.entries()) {
      object.position.set(vertical ? start - WIRE_INSET + position : (start + end) / 2, vertical ? height / 2 : position, WIRE_DEPTH)
      object.scale.set(vertical ? WIRE_SIZE : end - start, vertical ? height - 2 * WIRE_INSET : WIRE_SIZE, WIRE_SIZE)
      object.updateMatrix()
      mesh.current.setMatrixAt(index, object.matrix)
    }
    mesh.current.instanceMatrix.needsUpdate = true
    mesh.current.computeBoundingSphere()
  }, [positions, start, end, height, vertical])
  return <instancedMesh ref={mesh} args={[undefined, undefined, positions.length]}>
    <boxGeometry args={[1, 1, 1]} />
    <meshStandardMaterial color={WIRE_COLOR} metalness={0.15} roughness={0.4} />
  </instancedMesh>
}

function Cord({ width, height }: { width: number; height: number }) {
  const geometry = useMemo(() => {
    const faces: number[] = []
    const segments = 32
    for (const side of ['left', 'right', 'top', 'bottom'] as FrameSide[]) {
      const length = side === 'left' || side === 'right' ? height : width
      for (let i = 0; i < segments; i++) {
        const point = (index: number, end: boolean) => {
          const angle = 2 * Math.PI * index / segments
          const profile = { x: CORD_DEPTH + CORD_RADIUS * Math.cos(angle), y: CORD_PROFILE_Y + CORD_RADIUS * Math.sin(angle) }
          return framePoint(side, profile, end ? length + profile.y - GRID_LINE : GRID_LINE - profile.y, width, height)
        }
        const quad = [point(i, false), point(i + 1, false), point(i + 1, true), point(i, true)]
        for (const index of [0, 1, 2, 0, 2, 3]) faces.push(...quad[index])
      }
    }
    const result = new BufferGeometry()
    result.setAttribute('position', new BufferAttribute(new Float32Array(faces), 3))
    result.computeVertexNormals()
    return result
  }, [width, height])
  useEffect(() => () => geometry.dispose(), [geometry])
  return <mesh geometry={geometry}><meshStandardMaterial color={CORD_COLOR} roughness={0.9} side={DoubleSide} /></mesh>
}

export function WireGridViewer({ width, height, grid }: { width: number; height: number; grid: WireGrid }) {
  if (grid === 'none') return null
  return <group>
    {wireLayout(width, grid).fields.map((field, index) => <group key={index}>
      <Wires start={field.start} end={field.end} height={height} grid={grid} vertical />
      <Wires start={field.start} end={field.end} height={height} grid={grid} vertical={false} />
    </group>)}
    <Cord width={width} height={height} />
  </group>
}

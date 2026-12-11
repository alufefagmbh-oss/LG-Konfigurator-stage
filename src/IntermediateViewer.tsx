import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry, DoubleSide, EdgesGeometry, ExtrudeGeometry, Path, Shape, ShapeUtils, Vector2 } from 'three'
import type { Color } from 'three'
import { HOLE_DIAMETER } from './frame'
import type { ProfilePoint } from './frame'
import { sampledProfile } from './framePreview'
import { CONNECTOR_CIRCLES, CONNECTOR_DEPTH, CONNECTOR_PROFILE, CONNECTOR_SLOTS, CONNECTOR_THICKNESS, INTERMEDIATE_DEPTH, INTERMEDIATE_END_INSET, INTERMEDIATE_PROFILE, connectorPoint, intermediateHoles, intermediateLength } from './intermediateProfile'
import { CORD_COLOR, CORD_DEPTH, CORD_RADIUS } from './wireGrid'

function shapeFrom(points: ProfilePoint[]): Shape {
  const shape = new Shape()
  const sampled = sampledProfile(points)
  sampled.forEach((point, index) => index ? shape.lineTo(point.x, point.y) : shape.moveTo(point.x, point.y))
  shape.closePath()
  return shape
}

function Intermediate({ center, height, color }: { center: number; height: number; color: Color }) {
  const { geometries, outlines } = useMemo(() => {
    const profile = sampledProfile(INTERMEDIATE_PROFILE)
    const triangles = ShapeUtils.triangulateShape(profile.map((p) => new Vector2(p.x, p.y)), [])
    const vertices: number[] = []
    const edgeVertices: number[] = []
    const point = (p: ProfilePoint, y: number) => [center + p.x - 15, y, INTERMEDIATE_DEPTH + p.y]
    const bottom = INTERMEDIATE_END_INSET
    const top = height - INTERMEDIATE_END_INSET
    for (const triangle of triangles) for (const y of [bottom, top]) for (const index of triangle) vertices.push(...point(profile[index], y))
    const quad = (a: ProfilePoint, b: ProfilePoint) => {
      const points = [point(a, bottom), point(b, bottom), point(b, top), point(a, top)]
      for (const index of [0, 1, 2, 0, 2, 3]) vertices.push(...points[index])
    }
    for (let i = 0; i < profile.length; i++) {
      const a = profile[i]
      const b = profile[(i + 1) % profile.length]
      for (const y of [bottom, top]) edgeVertices.push(...point(a, y), ...point(b, y))
      if (INTERMEDIATE_PROFILE.includes(a)) edgeVertices.push(...point(a, bottom), ...point(a, top))
      if (a.y === 0 && b.y === 0) {
        quad(a, { x: 23, y: 0 })
        quad({ x: 7, y: 0 }, b)
      } else if (a.y === 1.5 && b.y === 1.5 && Math.abs(a.x - b.x) === 16) {
        continue
      } else quad(a, b)
    }
    const sides = new BufferGeometry()
    sides.setAttribute('position', new BufferAttribute(new Float32Array(vertices), 3))
    sides.computeVertexNormals()
    const web = new Shape()
    web.moveTo(center - 8, bottom); web.lineTo(center + 8, bottom)
    web.lineTo(center + 8, top); web.lineTo(center - 8, top); web.closePath()
    for (const y of intermediateHoles(height)) {
      const hole = new Path()
      hole.absarc(center, y, HOLE_DIAMETER / 2, 0, 2 * Math.PI, true)
      web.holes.push(hole)
      for (const z of [INTERMEDIATE_DEPTH, INTERMEDIATE_DEPTH + 1.5]) {
        for (let i = 0; i < 24; i++) {
          for (const angle of [i * Math.PI / 12, (i + 1) * Math.PI / 12]) {
            edgeVertices.push(center + HOLE_DIAMETER / 2 * Math.cos(angle), y + HOLE_DIAMETER / 2 * Math.sin(angle), z)
          }
        }
      }
    }
    const webGeometry = new ExtrudeGeometry(web, { depth: 1.5, bevelEnabled: false, curveSegments: 16 })
    webGeometry.translate(0, 0, INTERMEDIATE_DEPTH)
    const plates = [true, false].map((atTop) => {
      const map = (p: ProfilePoint) => {
        const [x, y] = connectorPoint(p, center, height, atTop)
        return { x, y, bulge: atTop ? p.bulge : -((p.bulge) ?? 0) }
      }
      const plate = shapeFrom(CONNECTOR_PROFILE.map(map))
      for (const slot of CONNECTOR_SLOTS) {
        const shape = shapeFrom(slot.map(map))
        plate.holes.push(shape)
      }
      for (const circle of CONNECTOR_CIRCLES) {
        const [x, y] = connectorPoint({ x: 4.300048828125, y: circle }, center, height, atTop)
        const hole = new Path()
        hole.absarc(x, y, 2.25, 0, 2 * Math.PI, true)
        plate.holes.push(hole)
      }
      const geometry = new ExtrudeGeometry(plate, { depth: CONNECTOR_THICKNESS, bevelEnabled: false, curveSegments: 16 })
      geometry.translate(0, 0, CONNECTOR_DEPTH)
      return geometry
    })
    const profileEdges = new BufferGeometry()
    profileEdges.setAttribute('position', new BufferAttribute(new Float32Array(edgeVertices), 3))
    return { geometries: [sides, webGeometry, ...plates], outlines: [profileEdges, ...plates.map((plate) => new EdgesGeometry(plate, 20))] }
  }, [center, height])
  useEffect(() => () => { [...geometries, ...outlines].forEach((geometry) => geometry.dispose()) }, [geometries, outlines])
  return <group>
    {geometries.map((geometry, index) => <mesh key={index} geometry={geometry}><meshStandardMaterial color={color} metalness={0.1} roughness={0.42} side={DoubleSide} polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} /></mesh>)}
    {outlines.map((geometry, index) => <lineSegments key={index} geometry={geometry}><lineBasicMaterial color="#111111" /></lineSegments>)}
    {[-11.5, 11.5].map((offset) => <mesh key={offset} position={[center + offset, height / 2, CORD_DEPTH]}>
      <cylinderGeometry args={[CORD_RADIUS, CORD_RADIUS, intermediateLength(height), 16]} />
      <meshStandardMaterial color={CORD_COLOR} roughness={0.9} />
    </mesh>)}
  </group>
}

export function IntermediateViewer({ supports, height, color }: { supports: number[]; height: number; color: Color }) {
  return <>{supports.map((center) => <Intermediate key={center} center={center} height={height} color={color} />)}</>
}

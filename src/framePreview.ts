import { ShapeUtils, Vector2 } from 'three'
import { FRAME_PROFILE, GRID_LINE, HOLE_DIAMETER, HOLE_LINE, HOLE_SPACING, frameError, framePoint, holePositions } from './frame'
import { HOLDER_WIDTH, holderAxes, holderPlacements, holderPointAtAxis } from './holder'
import { HOLDER_PROFILE } from './holderProfile'
import { slatLength, slatPlacements, slatPoint } from './slat'
import { INITIAL_SLAT_PROFILE, LONG_END_SLAT_PROFILE, SHORT_END_SLAT_PROFILE, SLAT_PROFILE } from './slatProfiles'
import type { FrameSide, Point3, ProfilePoint } from './frame'
import type { WireGrid } from './wireGrid'

type Point2 = [number, number]
export interface PreviewPart { faces: Float32Array; edges: Float32Array }

export function sampledProfile(input: ProfilePoint[]): ProfilePoint[] {
  const result: ProfilePoint[] = []
  for (let i = 0; i < input.length; i++) {
    const start = input[i]
    const end = input[(i + 1) % input.length]
    result.push(start)
    if (!start.bulge) continue
    const bulge = start.bulge
    const dx = end.x - start.x
    const dy = end.y - start.y
    const factor = (1 - bulge * bulge) / (4 * bulge)
    const cx = (start.x + end.x) / 2 - dy * factor
    const cy = (start.y + end.y) / 2 + dx * factor
    const radius = Math.hypot(start.x - cx, start.y - cy)
    const startAngle = Math.atan2(start.y - cy, start.x - cx)
    const sweep = 4 * Math.atan(bulge)
    const segments = Math.ceil(Math.abs(sweep) / (Math.PI / 18))
    for (let j = 1; j < segments; j++) {
      const angle = startAngle + sweep * j / segments
      result.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) })
    }
  }
  return result
}

const profile = sampledProfile(FRAME_PROFILE)
const capTriangles = ShapeUtils.triangulateShape(profile.map((p) => new Vector2(p.x, p.y)), [])
const holderProfile = sampledProfile(HOLDER_PROFILE)
const holderTriangles = ShapeUtils.triangulateShape(holderProfile.map((p) => new Vector2(p.x, p.y)), [])
function prepareSlatProfile(points: ProfilePoint[]) {
  const profile = sampledProfile(points)
  return { profile, triangles: ShapeUtils.triangulateShape(profile.map((p) => new Vector2(p.x, p.y)), []), original: points }
}
const slatProfiles = {
  initial: prepareSlatProfile(INITIAL_SLAT_PROFILE),
  normal: prepareSlatProfile(SLAT_PROFILE),
  shortEnd: prepareSlatProfile(SHORT_END_SLAT_PROFILE),
  longEnd: prepareSlatProfile(LONG_END_SLAT_PROFILE),
}
const radius = HOLE_DIAMETER / 2
const halfCell = HOLE_SPACING / 2
const cornerAngle = Math.atan2(halfCell, radius)
const ringAngles = Array.from({ length: 24 }, (_, i) => i * Math.PI / 12)
  .concat([cornerAngle, Math.PI - cornerAngle, Math.PI + cornerAngle, 2 * Math.PI - cornerAngle])
  .sort((a, b) => a - b)
const ring = ringAngles.map((angle) => {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const scale = Math.min(Math.abs(cos) < 1e-12 ? Infinity : radius / Math.abs(cos), Math.abs(sin) < 1e-12 ? Infinity : halfCell / Math.abs(sin))
  return { inner: [HOLE_LINE + radius * cos, radius * sin] as Point2, outer: [HOLE_LINE + scale * cos, scale * sin] as Point2 }
})

function clipPolygon(points: Point2[], distance: (p: Point2) => number): Point2[] {
  const result: Point2[] = []
  if (!points.length) return result
  let previous = points[points.length - 1]
  let lastDistance = distance(previous)
  for (const point of points) {
    const nextDistance = distance(point)
    if ((lastDistance >= 0) !== (nextDistance >= 0)) {
      const fraction = lastDistance / (lastDistance - nextDistance)
      result.push([previous[0] + (point[0] - previous[0]) * fraction, previous[1] + (point[1] - previous[1]) * fraction])
    }
    if (nextDistance >= 0) result.push(point)
    previous = point
    lastDistance = nextDistance
  }
  return result
}

function clipMiter(points: Point2[], length: number): Point2[] {
  return clipPolygon(clipPolygon(points, ([r, t]) => t + r - GRID_LINE), ([r, t]) => length + r - GRID_LINE - t)
}

function clippedLine(a: Point2, b: Point2, length: number): [Point2, Point2] | null {
  let start = 0
  let end = 1
  for (const distance of [
    ([r, t]: Point2) => t + r - GRID_LINE,
    ([r, t]: Point2) => length + r - GRID_LINE - t,
  ]) {
    const da = distance(a)
    const db = distance(b)
    if (da < 0 && db < 0) return null
    if (da < 0) start = Math.max(start, da / (da - db))
    if (db < 0) end = Math.min(end, da / (da - db))
  }
  if (start > end) return null
  const at = (u: number): Point2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
  return [at(start), at(end)]
}

function capHoleIntervals(length: number, atEnd: boolean, holes: number[]): Point2[] {
  const intervals: Point2[] = []
  for (const center of holes) {
    const offset = atEnd ? length - GRID_LINE - center : GRID_LINE - center
    const midpoint = atEnd ? (HOLE_LINE - offset) / 2 : (HOLE_LINE + offset) / 2
    const separation = atEnd ? HOLE_LINE + offset : HOLE_LINE - offset
    const square = (radius * radius - separation * separation / 2) / 2
    if (square > 1e-10) {
      const extent = Math.sqrt(square)
      intervals.push([midpoint - extent, midpoint + extent])
    }
  }
  return intervals.sort((a, b) => a[0] - b[0])
}

function buildPart(side: FrameSide, width: number, height: number): PreviewPart {
  const vertical = side === 'left' || side === 'right'
  const length = vertical ? height : width
  const holes = vertical ? holePositions(height) : []
  const faces: number[] = []
  const edges: number[] = []
  const point = (r: number, t: number, depth: number) => framePoint(side, { x: depth, y: r }, t, width, height)
  const pushPoint = (target: number[], value: Point3) => { target.push(...value) }
  const line = (a: Point3, b: Point3) => { pushPoint(edges, a); pushPoint(edges, b) }
  const polygon = (vertices: Point2[], toPoint: (p: Point2) => Point3) => {
    if (vertices.length < 3) return
    for (let i = 1; i < vertices.length - 1; i++) {
      pushPoint(faces, toPoint(vertices[0]))
      pushPoint(faces, toPoint(vertices[i]))
      pushPoint(faces, toPoint(vertices[i + 1]))
    }
  }
  const strip = (r0: number, r1: number, t0: number, t1: number, depth: number) => {
    if (t1 <= t0 || r1 <= r0) return
    polygon(clipMiter([[r0, t0], [r1, t0], [r1, t1], [r0, t1]], length), ([r, t]) => point(r, t, depth))
  }

  for (let i = 0; i < profile.length; i++) {
    const a = profile[i]
    const b = profile[(i + 1) % profile.length]
    const web = vertical && a.x === b.x && (a.x === 27 || a.x === 28.5)
      && Math.min(a.y, b.y) === 0
    const lowerA = GRID_LINE - a.y
    const lowerB = GRID_LINE - b.y
    const upperA = length + a.y - GRID_LINE
    const upperB = length + b.y - GRID_LINE
    if (!web) {
      const quad = [point(a.y, lowerA, a.x), point(b.y, lowerB, b.x), point(b.y, upperB, b.x), point(a.y, upperA, a.x)]
      for (const index of [0, 1, 2, 0, 2, 3]) pushPoint(faces, quad[index])
    }
    if (FRAME_PROFILE.includes(a)) line(point(a.y, lowerA, a.x), point(a.y, upperA, a.x))
  }

  if (vertical) {
    for (const depth of [27, 28.5]) {
      const maxR = depth === 27 ? 13.5 : 8
      const minT = GRID_LINE - maxR
      const maxT = length + maxR - GRID_LINE
      strip(0, HOLE_LINE - radius, minT, maxT, depth)
      strip(HOLE_LINE + radius, maxR, minT, maxT, depth)
      const minBand = GRID_LINE - (HOLE_LINE + radius)
      const maxBand = length + HOLE_LINE + radius - GRID_LINE
      const ascending = [...holes].reverse()
      strip(HOLE_LINE - radius, HOLE_LINE + radius, minBand, ascending[0] - halfCell, depth)
      strip(HOLE_LINE - radius, HOLE_LINE + radius, ascending[ascending.length - 1] + halfCell, maxBand, depth)
      for (const center of holes) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i]
          const b = ring[(i + 1) % ring.length]
          const innerA: Point2 = [a.inner[0], center + a.inner[1]]
          const innerB: Point2 = [b.inner[0], center + b.inner[1]]
          const outerA: Point2 = [a.outer[0], center + a.outer[1]]
          const outerB: Point2 = [b.outer[0], center + b.outer[1]]
          polygon(clipMiter([outerA, outerB, innerB], length), ([r, t]) => point(r, t, depth))
          polygon(clipMiter([outerA, innerB, innerA], length), ([r, t]) => point(r, t, depth))
          const clipped = clippedLine(innerA, innerB, length)
          if (clipped) line(point(clipped[0][0], clipped[0][1], depth), point(clipped[1][0], clipped[1][1], depth))
          if (depth === 27 && clipped) {
            const [p, q] = clipped
            const quad = [point(p[0], p[1], 27), point(q[0], q[1], 27), point(q[0], q[1], 28.5), point(p[0], p[1], 28.5)]
            for (const index of [0, 1, 2, 0, 2, 3]) pushPoint(faces, quad[index])
          }
        }
      }
    }
  }

  for (const atEnd of [false, true]) {
    const intervals = capHoleIntervals(length, atEnd, holes)
    const mapCap = ([depth, r]: Point2) => point(r, atEnd ? length + r - GRID_LINE : GRID_LINE - r, depth)
    for (const triangle of capTriangles) {
      const base = triangle.map((index): Point2 => [profile[index].x, profile[index].y])
      if (!intervals.length) {
        polygon(base, mapCap)
        continue
      }
      polygon(clipPolygon(base, ([depth]) => 27 - depth), mapCap)
      polygon(clipPolygon(base, ([depth]) => depth - 28.5), mapCap)
      const middle = clipPolygon(clipPolygon(base, ([depth]) => depth - 27), ([depth]) => 28.5 - depth)
      let lower = -100
      for (const [from, to] of intervals) {
        polygon(clipPolygon(clipPolygon(middle, ([, r]) => r - lower), ([, r]) => from - r), mapCap)
        lower = Math.max(lower, to)
      }
      polygon(clipPolygon(middle, ([, r]) => r - lower), mapCap)
    }
    for (let i = 0; i < profile.length; i++) {
      const a = profile[i]
      const b = profile[(i + 1) % profile.length]
      if (intervals.length && a.x === b.x && (a.x === 27 || a.x === 28.5)) {
        let lower = Math.min(a.y, b.y)
        const upper = Math.max(a.y, b.y)
        for (const [from, to] of intervals) {
          if (from > lower) line(mapCap([a.x, lower]), mapCap([a.x, Math.min(from, upper)]))
          lower = Math.max(lower, to)
        }
        if (lower < upper) line(mapCap([a.x, lower]), mapCap([a.x, upper]))
      } else {
        line(mapCap([a.x, a.y]), mapCap([b.x, b.y]))
      }
    }
  }
  return { faces: new Float32Array(faces), edges: new Float32Array(edges) }
}

export function createFramePreview(width: number, height: number, wireGrid: WireGrid = 'none'): PreviewPart[] {
  const error = frameError(width, height)
  if (error) throw new Error(error)
  const frame = (['left', 'right', 'top', 'bottom'] as const).map((side) => buildPart(side, width, height))
  return [...frame, buildHolders(width, height, wireGrid), buildSlats(width, height)]
}

function buildSlats(width: number, height: number): PreviewPart {
  const faces: number[] = []
  const edges: number[] = []
  const length = slatLength(width)
  for (const { kind, offset } of slatPlacements(height)) {
    const { profile, triangles, original } = slatProfiles[kind]
    const point = (p: ProfilePoint, end: number): Point3 => {
      const [x, y, z] = slatPoint(p, offset)
      return [x + end, y, z]
    }
    for (const triangle of triangles) {
      for (const end of [0, length]) {
        for (const index of triangle) faces.push(...point(profile[index], end))
      }
    }
    for (let i = 0; i < profile.length; i++) {
      const a = profile[i]
      const b = profile[(i + 1) % profile.length]
      const quad = [point(a, 0), point(b, 0), point(b, length), point(a, length)]
      for (const index of [0, 1, 2, 0, 2, 3]) faces.push(...quad[index])
      edges.push(...quad[0], ...quad[1], ...quad[3], ...quad[2])
      if (original.includes(a)) edges.push(...quad[0], ...quad[3])
    }
  }
  return { faces: new Float32Array(faces), edges: new Float32Array(edges) }
}

function buildHolders(width: number, height: number, wireGrid: WireGrid): PreviewPart {
  const faces: number[] = []
  const edges: number[] = []
  for (const axis of holderAxes(width, wireGrid)) {
    for (const { offset, cut } of holderPlacements(height)) {
      const point = ([depth, y]: Point2, end: number): Point3 => {
        const [x, mappedY, z] = holderPointAtAxis(axis, { x: depth, y }, offset)
        return [x + end, mappedY, z]
      }
      const line = (a: Point3, b: Point3) => { edges.push(...a, ...b) }
      const polygon = (vertices: Point2[], end: number) => {
        for (let i = 1; i < vertices.length - 1; i++) {
          faces.push(...point(vertices[0], end), ...point(vertices[i], end), ...point(vertices[i + 1], end))
        }
      }
      for (const triangle of holderTriangles) {
        const vertices = triangle.map((index): Point2 => [holderProfile[index].x, holderProfile[index].y])
        const clipped = clipPolygon(vertices, ([, y]) => y - cut)
        polygon(clipped, 0)
        polygon(clipped, HOLDER_WIDTH)
      }
      const intersections: number[] = []
      for (let i = 0; i < holderProfile.length; i++) {
        const a = holderProfile[i]
        const b = holderProfile[(i + 1) % holderProfile.length]
        if ((a.y <= cut && b.y > cut) || (b.y <= cut && a.y > cut)) {
          intersections.push(a.x + (b.x - a.x) * (cut - a.y) / (b.y - a.y))
        }
        if (a.y < cut && b.y < cut) continue
        let start: Point2 = [a.x, a.y]
        let end: Point2 = [b.x, b.y]
        if (a.y < cut || b.y < cut) {
          const intersection: Point2 = [a.x + (b.x - a.x) * (cut - a.y) / (b.y - a.y), cut]
          if (a.y < cut) start = intersection
          else end = intersection
        }
        const quad = [point(start, 0), point(end, 0), point(end, HOLDER_WIDTH), point(start, HOLDER_WIDTH)]
        for (const index of [0, 1, 2, 0, 2, 3]) faces.push(...quad[index])
        line(quad[0], quad[1])
        line(quad[3], quad[2])
        if (HOLDER_PROFILE.includes(a)) line(quad[0], quad[3])
      }
      if (cut > 0) {
        intersections.sort((a, b) => a - b)
        for (let i = 0; i + 1 < intersections.length; i += 2) {
          const start: Point2 = [intersections[i], cut]
          const end: Point2 = [intersections[i + 1], cut]
          const quad = [point(start, 0), point(end, 0), point(end, HOLDER_WIDTH), point(start, HOLDER_WIDTH)]
          for (const index of [0, 1, 2, 0, 2, 3]) faces.push(...quad[index])
          for (let j = 0; j < 4; j++) line(quad[j], quad[(j + 1) % 4])
        }
      }
    }
  }
  return { faces: new Float32Array(faces), edges: new Float32Array(edges) }
}

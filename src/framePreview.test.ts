import { describe, expect, it } from 'vitest'
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three'
import { createFramePreview } from './framePreview'
import { GRID_LINE, holePositions } from './frame'
import { slatPlacements } from './slat'
import { HOLDER_WIDTH, holderPlacements } from './holder'
import { wireLayout } from './wireGrid'

function probe(faces: Float32Array, x: number, y: number): number {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(faces, 3))
  const material = new MeshBasicMaterial({ side: DoubleSide })
  try {
    const mesh = new Mesh(geometry, material)
    return new Raycaster(new Vector3(x, y, 26), new Vector3(0, 0, 1), 0, 4).intersectObject(mesh).length
  } finally { geometry.dispose(); material.dispose() }
}

describe('Schnelle Rahmenvorschau', () => {
  it('zeigt auf beiden Seiten dasselbe Lochraster und oben und unten kein Loch', () => {
    const parts = createFramePreview(200, 200)
    const center = holePositions(200)[1]
    for (const [part, x] of [[parts[0], 13.05], [parts[1], 186.95]] as const) {
      expect(probe(part.faces, x, center)).toBe(0)
      expect(probe(part.faces, x, center + 2.3)).toBeGreaterThan(0)
      expect(probe(part.faces, x, center - 2.3)).toBeGreaterThan(0)
    }
    expect(probe(parts[3].faces, 100, 13.05)).toBeGreaterThan(0)
    expect(probe(parts[2].faces, 100, 186.95)).toBeGreaterThan(0)
  })

  it('zeigt an der oberen Gehrung nur die vorhandene Hälfte des ersten Lochs', () => {
    const [left] = createFramePreview(200, 200)
    const top = holePositions(200)[0]
    expect(probe(left.faces, 13.05, top - 1)).toBe(0)
    expect(probe(left.faces, 13.05, top + 1)).toBe(0)
    expect(probe(left.faces, 13.05, top - 2.3)).toBeGreaterThan(0)
    const geometry = new BufferGeometry()
    const material = new MeshBasicMaterial({ side: DoubleSide })
    geometry.setAttribute('position', new BufferAttribute(left.faces, 3))
    try {
      const mesh = new Mesh(geometry, material)
      const ray = new Raycaster(new Vector3(13.05, 200, 27.75), new Vector3(0, -1, 0), 0, 20)
      const hits = ray.intersectObject(mesh)
      expect(hits.length).toBeGreaterThan(0)
      expect(hits[0].point.y).toBeCloseTo(top - 2, 4)
    } finally { geometry.dispose(); material.dispose() }
  })

  it('zeigt auch ein von der unteren Gehrung angeschnittenes Loch', () => {
    const [left] = createFramePreview(200, 200)
    expect(holePositions(200).at(-1)).toBeCloseTo(11.95)
    expect(probe(left.faces, 13.05, 13.15)).toBe(0)
    expect(probe(left.faces, 13.05, 14.3)).toBeGreaterThan(0)
  })

  it('zeigt beidseitige Halter mit der längsten passenden Schnittstufe', () => {
    const holder = createFramePreview(200, 240)[4]
    const vertices = Array.from({ length: holder.faces.length / 3 }, (_, i) => [
      holder.faces[i * 3], holder.faces[i * 3 + 1], holder.faces[i * 3 + 2],
    ])
    expect(vertices.length).toBeGreaterThan(0)
    expect(Math.min(...vertices.map((point) => point[0]))).toBeCloseTo(7.05)
    expect(Math.max(...vertices.map((point) => point[0]))).toBeCloseTo(192.95)
    expect(Math.min(...vertices.map((point) => point[1]))).toBeCloseTo(30.7)
    expect(Math.max(...vertices.map((point) => point[1]))).toBeCloseTo(240 - GRID_LINE + 13.5)
    expect(Math.max(...vertices.map((point) => point[2]))).toBeCloseTo(27)
  })

  it('ergänzt auf jeder Zwischenleistenachse dieselben Halter wie an den Seiten', () => {
    const width = 3000
    const height = 240
    const without = createFramePreview(width, height, 'none')[4]
    const withGrid = createFramePreview(width, height, 'vsg')[4]
    const supports = wireLayout(width, 'vsg').supports
    expect(supports.length).toBeGreaterThan(1)
    expect(withGrid.faces.length).toBe(without.faces.length * (2 + supports.length) / 2)
    for (const axis of supports) {
      const xs = Array.from({ length: withGrid.faces.length / 3 }, (_, i) => withGrid.faces[3 * i])
      expect(xs.some((x) => Math.abs(x - (axis - HOLDER_WIDTH / 2)) < 0.001)).toBe(true)
      expect(xs.some((x) => Math.abs(x - (axis + HOLDER_WIDTH / 2)) < 0.001)).toBe(true)
    }
    expect(holderPlacements(height).at(-1)!.cut).toBeGreaterThan(0)
  })

  it('zeigt Anfangs- und normale Lamellen innerhalb der seitlichen Profile', () => {
    const slats = createFramePreview(200, 200)[5]
    const vertices = Array.from({ length: slats.faces.length / 3 }, (_, i) => [
      slats.faces[i * 3], slats.faces[i * 3 + 1], slats.faces[i * 3 + 2],
    ])
    expect(vertices.length).toBeGreaterThan(0)
    expect(Math.min(...vertices.map((point) => point[0]))).toBeCloseTo(5.55)
    expect(Math.max(...vertices.map((point) => point[0]))).toBeCloseTo(194.45)
    expect(Math.min(...vertices.map((point) => point[2]))).toBeCloseTo(4.6)
    expect(Math.max(...vertices.map((point) => point[2]))).toBeCloseTo(25)
  })

  it('zeigt beide Endlamellen an der berechneten unteren Position', () => {
    for (const [height, kind] of [[235.70850042912141, 'longEnd'], [250.70850042912141, 'shortEnd']] as const) {
      const last = slatPlacements(height).at(-1)!
      expect(last.kind).toBe(kind)
      const faces = createFramePreview(200, height)[5].faces
      let minimumY = Infinity
      for (let i = 1; i < faces.length; i += 3) minimumY = Math.min(minimumY, faces[i])
      expect(minimumY).toBeCloseTo(last.offset, 2)
    }
  })
})

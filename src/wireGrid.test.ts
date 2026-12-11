import { describe, expect, it } from 'vitest'
import { FRAME_INNER_INSET, HOLE_DIAMETER, MAX_GRID_DIMENSION, holePositions } from './frame'
import { CONNECTOR_PROFILE, INTERMEDIATE_END_INSET, connectorPoint, intermediateHoles, intermediateLength } from './intermediateProfile'
import { WIRE_GRIDS, WIRE_INSET, WIRE_SIZE, wireLayout, wirePositions } from './wireGrid'

describe('Drahtgitter', () => {
  for (const kind of ['isg', 'vsg'] as const) {
    it(`verteilt ${kind} symmetrisch mit korrekter lichter Maschenweite`, () => {
      for (const dimension of [200, 1000, MAX_GRID_DIMENSION]) {
        const positions = wirePositions(dimension, kind)
        expect(positions[0] - WIRE_SIZE / 2).toBeGreaterThanOrEqual(WIRE_INSET - 1e-8)
        expect(positions.at(-1)! + WIRE_SIZE / 2).toBeLessThanOrEqual(dimension - WIRE_INSET + 1e-8)
        expect(positions[0] + positions.at(-1)!).toBeCloseTo(dimension, 8)
        for (let i = 1; i < positions.length; i++) {
          expect(positions[i] - positions[i - 1] - WIRE_SIZE).toBeCloseTo(WIRE_GRIDS[kind].opening, 8)
        }
      }
    })
  }

  it('teilt breite Drahtgitter in gleich breite Felder von höchstens 1100 mm', () => {
        expect(wireLayout(1100 + 2 * WIRE_INSET, 'isg').supports).toHaveLength(0)
        expect(wireLayout(1100 + 2 * WIRE_INSET + 0.001, 'isg').supports).toHaveLength(1)
        for (const width of [1500, 2200, 3500, MAX_GRID_DIMENSION]) {
          const { fields, supports } = wireLayout(width, 'vsg')
          expect(supports).toHaveLength(fields.length - 1)
          expect(fields[0].start).toBeCloseTo(WIRE_INSET)
          expect(fields.at(-1)!.end).toBeCloseTo(width - WIRE_INSET)
          for (const field of fields) {
            expect(field.end - field.start).toBeLessThanOrEqual(1100 + 1e-8)
            expect(field.end - field.start).toBeCloseTo(fields[0].end - fields[0].start)
          }
          supports.forEach((center, i) => {
            expect(fields[i].end).toBeCloseTo(center - 13)
            expect(fields[i + 1].start).toBeCloseTo(center + 13)
          })
        }
        expect(wireLayout(MAX_GRID_DIMENSION, 'none')).toEqual({ fields: [], supports: [] })
  })

  it('setzt die Zwischenleiste und beide T-Verbinder an den Enden um 13,5 mm nach innen', () => {
    const height = 1000
    expect(INTERMEDIATE_END_INSET).toBeCloseTo(FRAME_INNER_INSET + 13.5)
    expect(intermediateLength(height)).toBeCloseTo(height - 2 * FRAME_INNER_INSET - 27)
    const point = CONNECTOR_PROFILE[0]
    expect(connectorPoint(point, 500, height, true)[1]).toBeCloseTo(height - FRAME_INNER_INSET + 8.60009765625 - point.x - 13.5)
    expect(connectorPoint(point, 500, height, false)[1]).toBeCloseTo(FRAME_INNER_INSET - 8.60009765625 + point.x + 13.5)
    expect(intermediateHoles(height)).toEqual(holePositions(height).filter((position) =>
      position - HOLE_DIAMETER / 2 >= INTERMEDIATE_END_INSET &&
      position + HOLE_DIAMETER / 2 <= height - INTERMEDIATE_END_INSET))
  })
})

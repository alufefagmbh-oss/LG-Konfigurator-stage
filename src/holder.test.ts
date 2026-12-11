import { describe, expect, it } from 'vitest'
import { GRID_LINE, HOLE_LINE } from './frame'
import { HOLDER_END_INSET, HOLDER_PROFILE_BACK, HOLDER_PROFILE_HEIGHT, HOLDER_SPACING, HOLDER_WIDTH, holderPlacements, holderPoint } from './holder'

describe('Halteranordnung', () => {
  it('beginnt oben an der vorgegebenen Position und lässt einen zu kurzen letzten Halter weg', () => {
    const height = 200
    const placements = holderPlacements(height)
    expect(placements).toHaveLength(1)
    expect(placements[0].offset + HOLDER_PROFILE_HEIGHT).toBeCloseTo(height - GRID_LINE + 13.5)
    expect(placements[0].cut).toBe(0)
  })

  it('wiederholt mit 166,65 mm Abstand und kürzt nur den letzten Halter', () => {
    const placements = holderPlacements(1000)
    expect(placements).toHaveLength(6)
    for (let i = 1; i < placements.length; i++) {
      expect(placements[i - 1].offset - placements[i].offset).toBeCloseTo(166.65, 8)
    }
    expect(placements.slice(0, -1).every((placement) => placement.cut === 0)).toBe(true)
    expect(HOLDER_PROFILE_HEIGHT - placements.at(-1)!.cut).toBeCloseTo(137.1)
    expect(placements.at(-1)!.offset + placements.at(-1)!.cut).toBeGreaterThanOrEqual(GRID_LINE - 13.5)
  })

  it.each([
    [214.85, 37.1],
    [240, 37.1],
    [248.15, 70.4],
    [281.55, 103.8],
    [314.85, 137.1],
    [347.2, 169.45],
  ])('wählt bei Höhe %s mm die längste passende Halterlänge %s mm', (height, length) => {
    const placements = holderPlacements(height)
    expect(placements).toHaveLength(2)
    const last = placements[1]
    expect(HOLDER_PROFILE_HEIGHT - last.cut).toBeCloseTo(length, 8)
    expect(last.offset + last.cut).toBeGreaterThanOrEqual(HOLDER_END_INSET - 1e-8)
  })

  it.each([
    [248.15, 37.1],
    [281.55, 70.4],
    [314.85, 103.8],
    [347.2, 137.1],
  ])('wählt knapp unter %s mm die kleinere Schnittstufe %s mm', (height, length) => {
    const last = holderPlacements(height - 0.001).at(-1)!
    expect(HOLDER_PROFILE_HEIGHT - last.cut).toBeCloseTo(length, 8)
  })

  it('lässt den letzten Halter weg, wenn selbst 37,1 mm nicht passen', () => {
    const height = 2 * HOLDER_END_INSET + HOLDER_SPACING + 37.1
    expect(holderPlacements(height - 0.001)).toHaveLength(1)
    expect(holderPlacements(height)).toHaveLength(2)
  })

  it('zentriert die 12-mm-Extrusion auf beiden Lochachsen und legt sie auf die Profilfläche', () => {
    const width = 200
    const point = { x: HOLDER_PROFILE_BACK, y: 0 }
    const left = holderPoint('left', point, 0, width)
    const right = holderPoint('right', point, 0, width)
    expect(left[0] + HOLDER_WIDTH / 2).toBeCloseTo(GRID_LINE - HOLE_LINE)
    expect(right[0] + HOLDER_WIDTH / 2).toBeCloseTo(width - GRID_LINE + HOLE_LINE)
    expect(left[2]).toBeCloseTo(27)
    expect(right[2]).toBeCloseTo(27)
  })
})

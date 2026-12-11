import { describe, expect, it } from 'vitest'
import { FRAME_INNER_INSET, GRID_LINE, PROFILE_MAX_Y } from './frame'
import { INITIAL_SLAT_TOP, LONG_END_SLAT_TOP, SHORT_END_SLAT_TOP, SLAT_SPACING, SLAT_TOP, slatLength, slatPlacements, slatPoint } from './slat'

describe('Lamellenanordnung', () => {
  it('positioniert Anfangslamelle und erste normale Lamelle an den vorgegebenen Kanten', () => {
    const height = 200
    const [initial, normal] = slatPlacements(height)
    expect(initial.kind).toBe('initial')
    expect(initial.offset + INITIAL_SLAT_TOP).toBeCloseTo(height + PROFILE_MAX_Y - GRID_LINE - 25.32, 8)
    expect(normal.kind).toBe('normal')
    expect(normal.offset + SLAT_TOP - initial.offset).toBeCloseTo(4.21, 8)
    expect(slatPoint({ x: 0, y: 0 }, initial.offset)[2]).toBeCloseTo(4.6)
    expect(slatLength(200)).toBeCloseTo(188.9)
  })

  it('hält das Raster der Oberkanten auch bei Endlamellen ein', () => {
    const placements = slatPlacements(1000)
    const slats = placements.slice(1)
    const top = { normal: SLAT_TOP, shortEnd: SHORT_END_SLAT_TOP, longEnd: LONG_END_SLAT_TOP, initial: INITIAL_SLAT_TOP }
    expect(slats.length).toBeGreaterThan(2)
    for (let i = 1; i < slats.length; i++) {
      expect(slats[i - 1].offset + top[slats[i - 1].kind] - slats[i].offset - top[slats[i].kind]).toBeCloseTo(SLAT_SPACING, 8)
    }
    expect(slats.at(-1)!.offset).toBeGreaterThanOrEqual(FRAME_INNER_INSET - 1e-8)
  })

  it('wählt kurze, lange oder normale Lamellen entsprechend dem verfügbaren Platz', () => {
    const firstAt200 = slatPlacements(200)[1].offset
    const heightForGap = (gap: number) => 200 + FRAME_INNER_INSET + 4 * SLAT_SPACING + gap - firstAt200
    for (const [gap, expected] of [[5, 'normal'], [15, 'longEnd'], [30, 'shortEnd']] as const) {
      const placements = slatPlacements(heightForGap(gap))
      const last = placements.at(-1)!
      expect(last.kind).toBe(expected)
      expect(last.offset).toBeGreaterThanOrEqual(FRAME_INNER_INSET - 1e-8)
      expect(last.offset).toBeLessThanOrEqual(FRAME_INNER_INSET + gap + 1e-8)
    }
    const longContact = LONG_END_SLAT_TOP - SLAT_TOP
    const shortContact = SLAT_SPACING + SHORT_END_SLAT_TOP - SLAT_TOP
    expect(slatPlacements(heightForGap(longContact - 0.001)).at(-1)!.kind).toBe('normal')
    expect(slatPlacements(heightForGap(longContact)).at(-1)!.kind).toBe('longEnd')
    expect(slatPlacements(heightForGap(shortContact - 0.001)).at(-1)!.kind).toBe('longEnd')
    expect(slatPlacements(heightForGap(shortContact)).at(-1)!.kind).toBe('shortEnd')
  })
})

import { describe, expect, it } from 'vitest'
import { arcMidpoint, dimensionWarning, FRAME_PROFILE, frameError, framePoint, holePositions, MAX_GRID_DIMENSION, MITER_ALLOWANCE, PROFILE_MAX_Y, stepExportTransform } from './frame'

describe('Rahmengeometrie', () => {
  it('setzt das Lochraster an der oberen Gehrung an', () => {
    const positions = holePositions(200)
    expect(positions[0]).toBeCloseTo(186.95)
    expect(positions[1]).toBeCloseTo(181.95)
    expect(positions.at(-1)).toBeCloseTo(11.95)
  })

  it('schließt das untere Gehrungsende nur bei passendem Raster ein', () => {
    expect(holePositions(201.1).at(-1)).toBeCloseTo(13.05)
    expect(holePositions(200).at(-1)).toBeLessThan(13.05)
  })

  it('weist nicht ausführbare Rahmenmaße zurück', () => {
    expect(frameError(199.999, 200)).not.toBeNull()
    expect(frameError(200, 199.999)).not.toBeNull()
    expect(frameError(200, 200)).toBeNull()
    expect(frameError(MAX_GRID_DIMENSION, MAX_GRID_DIMENSION)).toBeNull()
    expect(frameError(MAX_GRID_DIMENSION + 0.001, 200)).not.toBeNull()
    expect(frameError(200, MAX_GRID_DIMENSION + 0.001)).not.toBeNull()
    expect(MAX_GRID_DIMENSION + MITER_ALLOWANCE).toBe(6000)
  })

  it('gibt die Größenhinweise nur außerhalb der Grenzen aus', () => {
    expect(dimensionWarning(299.999)).toBe('Achtung Größe sehr klein')
    expect(dimensionWarning(300)).toBe('')
    expect(dimensionWarning(2500)).toBe('')
    expect(dimensionWarning(2500.001)).toBe('Achtung Größe sehr groß')
  })

  it('erhält die Richtung eines DXF-Bogens', () => {
    expect(arcMidpoint({ x: 0, y: 0, bulge: 1 }, { x: 2, y: 0 })).toEqual({ x: 1, y: -1 })
  })

  it('dreht den STEP-Rahmen mit der Vorderseite nach oben und erhält das obere Lochraster', () => {
    const width = 100
    const height = 200
    const m = stepExportTransform(width)
    const transform = ([x, y, z]: [number, number, number]) => [
      m[0] * x + m[1] * y + m[2] * z + m[3],
      m[4] * x + m[5] * y + m[6] * z + m[7],
      m[8] * x + m[9] * y + m[10] * z + m[11],
    ]
    expect(transform(framePoint('left', { x: 0, y: 13.5 }, 100, width, height))).toEqual([94.45, 100, 33.5])
    expect(transform(framePoint('left', { x: 33.5, y: 15.5 }, 100, width, height))).toEqual([96.45, 100, 0])
    const hole = transform(framePoint('left', { x: 28.5, y: 6 }, holePositions(height)[0], width, height))
    expect(hole[0]).toBeCloseTo(86.95)
    expect(hole[1]).toBeCloseTo(186.95)
    expect(hole[2]).toBeCloseTo(5)
  })

  it('berücksichtigt den Bogenhöchstpunkt bei der Profillänge', () => {
    const start = FRAME_PROFILE[5]
    const end = FRAME_PROFILE[6]
    const bulge = start.bulge!
    const dx = end.x - start.x
    const dy = end.y - start.y
    const centerX = (start.x + end.x) / 2 - dy * (1 - bulge * bulge) / (4 * bulge)
    const centerY = (start.y + end.y) / 2 + dx * (1 - bulge * bulge) / (4 * bulge)
    const maximum = centerY + Math.hypot(start.x - centerX, start.y - centerY)
    expect(PROFILE_MAX_Y).toBeCloseTo(maximum, 10)
    expect(PROFILE_MAX_Y).toBeGreaterThan(end.y)
  })
})

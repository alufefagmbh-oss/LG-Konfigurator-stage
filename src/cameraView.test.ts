import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { cameraView } from './cameraView'

describe('Ansichtssteuerung', () => {
  const previous = { width: 1000, height: 1000, zoom: 2 }
  const target = new Vector3(550, 525, 16.75)
  const position = target.clone().add(new Vector3(1, 2, -3))

  it('erhält Blickrichtung, relativen Zoom und Verschiebung bei Maßänderungen', () => {
    const result = cameraView(position, target, 4, previous, 1200, 800, null)
    expect(result.direction.distanceTo(new Vector3(1, 2, -3).normalize())).toBeLessThan(1e-12)
    expect(result.zoomFactor).toBe(2)
    expect(result.pan.toArray()).toEqual([60, 20, 0])
  })

  it('richtet Vorne und Hinten exakt aus und setzt Zoom und Verschiebung zurück', () => {
    for (const [side, z] of [['front', -1], ['back', 1]] as const) {
      const result = cameraView(position, target, 4, previous, 1200, 800, { side })
      expect(result.direction.toArray()).toEqual([0, 0, z])
      expect(result.zoomFactor).toBe(1)
      expect(result.pan.toArray()).toEqual([0, 0, 0])
    }
  })
})

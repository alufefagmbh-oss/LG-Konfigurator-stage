import { describe, expect, it, vi } from 'vitest'
import initOpenCascade from 'opencascade.js/dist/node.js'
import { exportDxf } from './dxfExport'

describe('CAD-Schnittansichten', () => {
  it('zeigt nur sichtbare Körper hinter den Schnittebenen', async () => {
    vi.stubGlobal('fetch', undefined)
    const oc = await initOpenCascade().finally(() => vi.unstubAllGlobals())
    const boxes = [
      [90, 90, 0, 20, 20, 10],
      [20, 20, 5, 10, 10, 5],
      [10, 22, 6, 5, 6, 3],
      [150, 40, 5, 10, 10, 5],
      [60, 150, 15, 10, 10, 5],
    ]
    const bodies = boxes.map(([x, y, z, dx, dy, dz]) => {
      const point = new oc.gp_Pnt_3(x, y, z)
      const box = new oc.BRepPrimAPI_MakeBox_3(point, dx, dy, dz)
      try { return box.Shape() } finally { box.delete(); point.delete() }
    })
    vi.stubGlobal('self', { postMessage: () => {} })
    try {
      const text = new TextDecoder().decode(exportDxf(oc, bodies, 200, 200, 'none'))
      const groups = text.trim().split(/\r?\n/)
      const lines: Record<string, number[][]> = {}
      let entity: { layer?: string; values: Record<number, number> } | undefined
      for (let i = 0; i < groups.length; i += 2) {
        const code = Number(groups[i])
        const value = groups[i + 1]
        if (code === 0) {
          if (entity?.layer) (lines[entity.layer] ??= []).push([entity.values[10], entity.values[20], entity.values[11], entity.values[21]])
          entity = value === 'LINE' ? { values: {} } : undefined
        } else if (entity) {
          if (code === 8) entity.layer = value
          else if ([10, 20, 11, 21].includes(code)) entity.values[code] = Number(value)
        }
      }
      const vertical = lines.ANSICHT_VERTIKAL
      const horizontal = lines.ANSICHT_HORIZONTAL
      expect(vertical.some((line) => line[1] === 20 && line[3] === 20)).toBe(true)
      expect(vertical.some((line) => line[1] === 40 || line[3] === 40)).toBe(false)
      expect(vertical.some((line) => line[1] === 22 || line[3] === 22)).toBe(false)
      expect(horizontal.some((line) => line[0] === 180 && line[2] === 180)).toBe(true)
      expect(horizontal.some((line) => line[0] === 140 || line[2] === 140)).toBe(false)
      expect(lines.SCHNITT_VERTIKAL).toHaveLength(4)
      expect(lines.SCHNITT_HORIZONTAL).toHaveLength(4)
    } finally {
      vi.unstubAllGlobals()
      for (const body of bodies) body.delete()
    }
  }, 60000)
})

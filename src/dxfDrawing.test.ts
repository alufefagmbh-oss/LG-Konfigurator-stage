import { describe, expect, it } from 'vitest'
import { drawingPoint, makeDxf, projectedPoint, verticalCutPosition } from './dxfDrawing'
import { wireLayout } from './wireGrid'

describe('DXF-Zeichnung', () => {
  it('schneidet ohne Zwischenleiste mittig und sonst 5 mm neben der mittleren Leiste', () => {
    expect(verticalCutPosition(1000, 'none')).toBe(500)
    expect(verticalCutPosition(1200, 'vsg')).toBe(580)
    const supports = wireLayout(3000, 'vsg').supports
    const cut = verticalCutPosition(3000, 'vsg')
    expect(Math.min(...supports.map((position) => Math.abs(position - cut)))).toBeCloseTo(20)
    expect(cut).toBeGreaterThan(supports[0])
    expect(cut).toBeLessThan(supports[1])
  })

  it('ordnet die Schnitte rechts und unter der spiegelrichtigen Vorderansicht an', () => {
    expect(drawingPoint([-200, 150, 0], 'ANSICHT', 1000)).toEqual([800, 150])
    expect(drawingPoint([200, 150, 0], 'SCHNITT_VERTIKAL', 1000)).toEqual([1133.5, 150])
    expect(drawingPoint([200, 150, 0], 'SCHNITT_HORIZONTAL', 1000)).toEqual([800, -133.5])
    expect(projectedPoint([-10, 150, 0], 'SCHNITT_VERTIKAL', 1000)).toEqual(drawingPoint([0, 150, 10], 'SCHNITT_VERTIKAL', 1000))
    expect(projectedPoint([-200, 10, 0], 'SCHNITT_HORIZONTAL', 1000)).toEqual(drawingPoint([200, 0, 10], 'SCHNITT_HORIZONTAL', 1000))
  })

  it('schreibt separate Linienlayer in Millimetern und verweigert leere Ansichten', () => {
    const line: [[number, number], [number, number]] = [[1, 2], [3, 4]]
    const layers = { ANSICHT: [line], SCHNITT_VERTIKAL: [line], SCHNITT_HORIZONTAL: [line], ANSICHT_VERTIKAL: [line], ANSICHT_HORIZONTAL: [line] }
    const content = new TextDecoder().decode(makeDxf(layers)).replace(/\r\n/g, '\n')
    expect(content).toMatch(/\$INSUNITS\n\s*70\n4\n/)
    expect(content.match(/\nLINE\n/g)).toHaveLength(5)
    expect(content).toContain('SCHNITT_VERTIKAL')
    expect(content).toContain('SCHNITT_HORIZONTAL')
    expect(content).toContain('ANSICHT_VERTIKAL')
    expect(content).toContain('ANSICHT_HORIZONTAL')
    expect(content).toContain('AcDbLine')
    expect(content).toContain('BLOCK_RECORD')
    expect(content).toContain('OBJECTS')
    expect(content.trimEnd().endsWith('EOF')).toBe(true)
    const groups = content.trim().split('\n')
    const handles = new Set<string>()
    const references: string[] = []
    for (let i = 0; i < groups.length; i += 2) {
      const code = Number(groups[i])
      const value = groups[i + 1].toUpperCase()
      if (code === 5 || code === 105) handles.add(value)
      if ((code >= 330 && code <= 369) || code === 390 || code === 480 || code === 481) references.push(value)
    }
    expect(references.filter((value) => value !== '0' && !handles.has(value))).toEqual([])
    expect(() => makeDxf({ ...layers, ANSICHT: [] })).toThrow()
    expect(() => makeDxf({ ...layers, ANSICHT_VERTIKAL: [] })).not.toThrow()
  })
})

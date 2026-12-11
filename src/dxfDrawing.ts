import { DxfWriter, Units, point3d } from '@tarikjabiri/dxf'
import { wireLayout } from './wireGrid'
import type { WireGrid } from './wireGrid'

export type DrawingPoint = [number, number]
export type DrawingLine = [DrawingPoint, DrawingPoint]
export type DrawingLayer = 'ANSICHT' | 'SCHNITT_VERTIKAL' | 'SCHNITT_HORIZONTAL'
export type SectionLayer = Exclude<DrawingLayer, 'ANSICHT'>
export type ExportLayer = DrawingLayer | 'ANSICHT_VERTIKAL' | 'ANSICHT_HORIZONTAL'

export function verticalCutPosition(width: number, grid: WireGrid): number {
  const supports = wireLayout(width, grid).supports
  if (!supports.length) return width / 2
  const nearest = supports.reduce((a, b) => Math.abs(a - width / 2) <= Math.abs(b - width / 2) ? a : b)
  return nearest + (nearest < width / 2 ? 20 : -20)
}

export function drawingPoint(point: [number, number, number], layer: DrawingLayer, width: number): DrawingPoint {
  if (layer === 'ANSICHT') return [point[0] + width, point[1]]
  if (layer === 'SCHNITT_VERTIKAL') return [width + 133.5 - point[2], point[1]]
  return [width - point[0], point[2] - 133.5]
}

export function projectedPoint(point: [number, number, number], layer: DrawingLayer, width: number): DrawingPoint {
  if (layer === 'SCHNITT_VERTIKAL') return [point[0] + width + 133.5, point[1]]
  if (layer === 'SCHNITT_HORIZONTAL') return [point[0] + width, point[1] - 133.5]
  return [point[0] + width, point[1]]
}

export function makeDxf(layers: Record<ExportLayer, DrawingLine[]>): Uint8Array<ArrayBuffer> {
  const drawing = new DxfWriter()
  drawing.setUnits(Units.Millimeters)
  for (const [layer, lines] of Object.entries(layers)) {
    if (!lines.length && !layer.startsWith('ANSICHT_')) throw new Error(`Die DXF-Zeichnung enthält keine Linien für ${layer}.`)
    drawing.addLayer(layer, 7)
    for (const [[x1, y1], [x2, y2]] of lines) {
      if (![x1, y1, x2, y2].every(Number.isFinite)) throw new Error('Die DXF-Zeichnung enthält ungültige Koordinaten.')
      drawing.addLine(point3d(x1, y1, 0), point3d(x2, y2, 0), { layerName: layer })
    }
  }
  // The writer emits a hard-coded viewport visual-style handle without the referenced object.
  const content = drawing.stringify().replace('\n348\n10020\n', '\n')
  return new TextEncoder().encode(content)
}

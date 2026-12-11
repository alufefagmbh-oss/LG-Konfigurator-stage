export interface ProfilePoint { x: number; y: number; bulge?: number }

// Kontur und Bezugslinien aus 411_Rahmen.dxf, Layer 0, Gittermaß und 012_Hilfslinie.
export const FRAME_PROFILE: ProfilePoint[] = [
  { x: 4, y: 17.55 }, { x: 4, y: 19.05 }, { x: 1.5, y: 19.05 },
  { x: 1.5, y: 37.383954023663 }, { x: 5, y: 38.433954023663 },
  { x: 5, y: 39.731193869822, bulge: 0.502396887903 },
  { x: 4.742530422887, y: 39.922759126866 }, { x: 0, y: 38.5 },
  { x: 0, y: 13.5 }, { x: 27, y: 13.5 }, { x: 27, y: 0 },
  { x: 28.5, y: 0 }, { x: 28.5, y: 8 },
  { x: 32, y: 8, bulge: 1.732050807569 },
  { x: 31.133974596216, y: 9.5 }, { x: 28.5, y: 9.5 },
  { x: 28.5, y: 13.5 }, { x: 33.5, y: 13.5 }, { x: 33.5, y: 15.5 },
  { x: 32, y: 15.5 }, { x: 32, y: 19.05 }, { x: 28, y: 19.05 },
  { x: 28, y: 17.55 }, { x: 30, y: 17.55 }, { x: 30, y: 15.5 },
  { x: 2, y: 15.5 }, { x: 2, y: 17.55 },
]

export const GRID_LINE = 19.05
export const FRAME_INNER_INSET = GRID_LINE - 13.5
export const HOLE_LINE = 6
export const HOLE_DIAMETER = 4
export const HOLE_SPACING = 5
export const MIN_FRAME_DIMENSION = 200
export const MAX_STOCK_LENGTH = 6000
export const PROFILE_MAX_Y = 39.93119386982172
export const MITER_ALLOWANCE = 2 * (PROFILE_MAX_Y - GRID_LINE)
export const MAX_GRID_DIMENSION = MAX_STOCK_LENGTH - MITER_ALLOWANCE

export function dimensionWarning(dimension: number): string {
  if (dimension < 300) return 'Achtung Größe sehr klein'
  if (dimension > 2500) return 'Achtung Größe sehr groß'
  return ''
}

export function frameError(width: number, height: number): string | null {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < MIN_FRAME_DIMENSION || height < MIN_FRAME_DIMENSION) {
    return `Höhe und Breite müssen mindestens ${MIN_FRAME_DIMENSION.toLocaleString('de-DE')} mm betragen.`
  }
  if (width > MAX_GRID_DIMENSION || height > MAX_GRID_DIMENSION) {
    return 'Höhe und Breite dürfen einschließlich Gehrungszugabe keine Profillänge von 6.000 mm überschreiten. Das Gittermaß darf höchstens 5.958,237 mm betragen.'
  }
  return null
}

export function holePositions(height: number): number[] {
  const error = frameError(MIN_FRAME_DIMENSION, height)
  if (error) throw new Error(error)
  const inset = GRID_LINE - HOLE_LINE
  const top = height - inset
  // Ein schräger Gehrungsschnitt kann auch das nächste Loch außerhalb der Achse noch anschneiden.
  const overlap = HOLE_DIAMETER / 2 * Math.SQRT2
  const count = Math.ceil((height - 2 * inset + overlap) / HOLE_SPACING)
  return Array.from({ length: count }, (_, index) => top - index * HOLE_SPACING)
}

export type FrameSide = 'left' | 'right' | 'top' | 'bottom'
export type Point3 = [number, number, number]

export function framePoint(side: FrameSide, point: ProfilePoint, along: number, width: number, height: number): Point3 {
  const outward = point.y - GRID_LINE
  if (side === 'left') return [-outward, along, point.x]
  if (side === 'right') return [width + outward, along, point.x]
  if (side === 'top') return [along, height + outward, point.x]
  return [along, -outward, point.x]
}

export function stepExportTransform(width: number): [number, number, number, number, number, number, number, number, number, number, number, number] {
  return [-1, 0, 0, width, 0, 1, 0, 0, 0, 0, -1, 33.5]
}

export function arcMidpoint(start: ProfilePoint, end: ProfilePoint): ProfilePoint {
  const bulge = start.bulge ?? 0
  return {
    x: (start.x + end.x) / 2 + (end.y - start.y) * bulge / 2,
    y: (start.y + end.y) / 2 - (end.x - start.x) * bulge / 2,
  }
}

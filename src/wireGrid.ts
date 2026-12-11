import { GRID_LINE } from './frame'

export type WireGrid = 'none' | 'isg' | 'vsg'

export const WIRE_SIZE = 0.5
export const WIRE_COLOR = '#c6cbd0'
export const CORD_COLOR = '#171717'
export const WIRE_DEPTH = 33
export const WIRE_INSET = GRID_LINE - 10
export const CORD_DEPTH = 30.5
export const CORD_PROFILE_Y = 11.5
export const CORD_RADIUS = 2

export const WIRE_GRIDS: Record<WireGrid, { label: string; opening: number }> = {
  none: { label: 'Kein Gitter', opening: 0 },
  isg: { label: 'ISG 1,2', opening: 1.2 },
  vsg: { label: 'VSG 6,0', opening: 6 },
}

export interface WireField { start: number; end: number }
export interface WireLayout { fields: WireField[]; supports: number[] }

export function wireLayout(width: number, grid: WireGrid): WireLayout {
  if (grid === 'none') return { fields: [], supports: [] }
  const length = width - 2 * WIRE_INSET
  const gap = 26
  const count = Math.ceil((length + gap) / (1100 + gap))
  const fieldLength = (length - gap * (count - 1)) / count
  const supports = Array.from({ length: count - 1 }, (_, index) =>
    WIRE_INSET + (index + 1) * fieldLength + index * gap + gap / 2)
  const fields = Array.from({ length: count }, (_, index) => ({
    start: index === 0 ? WIRE_INSET : supports[index - 1] + gap / 2,
    end: index === count - 1 ? width - WIRE_INSET : supports[index] - gap / 2,
  }))
  return { fields, supports }
}

export function wirePositions(dimension: number, grid: Exclude<WireGrid, 'none'>): number[] {
  const length = dimension - 2 * WIRE_INSET
  const pitch = WIRE_GRIDS[grid].opening + WIRE_SIZE
  const count = Math.floor((length - WIRE_SIZE + 1e-9) / pitch) + 1
  const start = (dimension - (count - 1) * pitch) / 2
  return Array.from({ length: count }, (_, index) => start + index * pitch)
}

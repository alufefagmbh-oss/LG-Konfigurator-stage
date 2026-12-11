import { FRAME_INNER_INSET, GRID_LINE, PROFILE_MAX_Y } from './frame'
import type { Point3, ProfilePoint } from './frame'

export const SLAT_FRONT_OFFSET = 4.6
export const SLAT_SPACING = 33.33
export const INITIAL_SLAT_TOP = 44.133974596216
export const SLAT_TOP = 37.47571970272714
export const SHORT_END_SLAT_TOP = 29.926794919243132
export const LONG_END_SLAT_TOP = 49.46854441471014

export interface SlatPlacement {
  kind: 'initial' | 'normal' | 'shortEnd' | 'longEnd'
  offset: number
}

export function slatPlacements(height: number): SlatPlacement[] {
  const top = height + PROFILE_MAX_Y - GRID_LINE - 25.32
  const initialOffset = top - INITIAL_SLAT_TOP
  const placements: SlatPlacement[] = [{ kind: 'initial', offset: initialOffset }]
  const firstNormal = initialOffset + 4.21 - SLAT_TOP
  let offset = firstNormal
  for (; offset >= FRAME_INNER_INSET - 1e-8; offset -= SLAT_SPACING) {
    placements.push({ kind: 'normal', offset })
  }
  const shortOffset = offset + SLAT_TOP - SHORT_END_SLAT_TOP
  const last = placements.at(-1)!
  const longOffset = last.offset + SLAT_TOP - LONG_END_SLAT_TOP
  if (shortOffset >= FRAME_INNER_INSET - 1e-8) {
    placements.push({ kind: 'shortEnd', offset: shortOffset })
  } else if (last.kind === 'normal' && longOffset >= FRAME_INNER_INSET - 1e-8) {
    placements[placements.length - 1] = { kind: 'longEnd', offset: longOffset }
  }
  return placements
}

export function slatPoint(point: ProfilePoint, offset: number): Point3 {
  return [FRAME_INNER_INSET, offset + point.y, SLAT_FRONT_OFFSET + point.x]
}

export function slatLength(width: number): number {
  return width - 2 * FRAME_INNER_INSET
}

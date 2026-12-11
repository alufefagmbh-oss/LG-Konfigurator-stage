import { FRAME_INNER_INSET, GRID_LINE, HOLE_LINE } from './frame'
import type { Point3, ProfilePoint } from './frame'
import { wireLayout } from './wireGrid'
import type { WireGrid } from './wireGrid'

export const HOLDER_WIDTH = 12
export const HOLDER_SPACING = 166.65
export const HOLDER_PROFILE_HEIGHT = 169.45
export const HOLDER_PROFILE_BACK = 20.639039592824
export const HOLDER_END_INSET = FRAME_INNER_INSET
const HOLDER_LENGTHS = [HOLDER_PROFILE_HEIGHT, 137.1, 103.8, 70.4, 37.1]

export interface HolderPlacement {
  offset: number
  cut: number
}

export function holderPlacements(height: number): HolderPlacement[] {
  const top = height - HOLDER_END_INSET
  const placements: HolderPlacement[] = []
  for (let index = 0; ; index++) {
    const holderTop = top - index * HOLDER_SPACING
    const available = holderTop - HOLDER_END_INSET
    const length = HOLDER_LENGTHS.find((candidate) => candidate <= available + 1e-8)
    if (length === undefined) break
    placements.push({ offset: holderTop - HOLDER_PROFILE_HEIGHT, cut: HOLDER_PROFILE_HEIGHT - length })
    if (length < HOLDER_PROFILE_HEIGHT) break
  }
  return placements
}

export function holderPoint(side: 'left' | 'right', point: ProfilePoint, offset: number, width: number): Point3 {
  const axis = side === 'left' ? GRID_LINE - HOLE_LINE : width - GRID_LINE + HOLE_LINE
  return holderPointAtAxis(axis, point, offset)
}

export function holderAxes(width: number, wireGrid: WireGrid): number[] {
  return [GRID_LINE - HOLE_LINE, width - GRID_LINE + HOLE_LINE, ...wireLayout(width, wireGrid).supports]
}

export function holderPointAtAxis(axis: number, point: ProfilePoint, offset: number): Point3 {
  return [axis - HOLDER_WIDTH / 2, offset + point.y, 27 + point.x - HOLDER_PROFILE_BACK]
}

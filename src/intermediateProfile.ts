import { FRAME_INNER_INSET, HOLE_DIAMETER, holePositions } from './frame'
import type { ProfilePoint } from './frame'

export const INTERMEDIATE_PROFILE: ProfilePoint[] = [
  { x: 0, y: 0.5 }, { x: 0, y: 5, bulge: -1.732050807568 },
  { x: 1.5, y: 4.133974596216 }, { x: 1.5, y: 1.5 },
  { x: 5.5, y: 1.5 }, { x: 5.5, y: 6.2, bulge: -0.414213562374 },
  { x: 5.8, y: 6.5 }, { x: 6.7, y: 6.5, bulge: -0.414213562373 },
  { x: 7, y: 6.2 }, { x: 7, y: 5.35, bulge: 0.414213562373 },
  { x: 7.3, y: 5.05 }, { x: 8.2, y: 5.05, bulge: -0.414213562373 },
  { x: 8.5, y: 4.75 }, { x: 8.5, y: 3.85, bulge: -0.414213562374 },
  { x: 8.2, y: 3.55 }, { x: 7, y: 3.55 }, { x: 7, y: 1.5 },
  { x: 23, y: 1.5 }, { x: 23, y: 3.55 }, { x: 21.8, y: 3.55, bulge: -0.414213562374 },
  { x: 21.5, y: 3.85 }, { x: 21.5, y: 4.75, bulge: -0.414213562373 },
  { x: 21.8, y: 5.05 }, { x: 22.7, y: 5.05, bulge: 0.414213562373 },
  { x: 23, y: 5.35 }, { x: 23, y: 6.2, bulge: -0.414213562373 },
  { x: 23.3, y: 6.5 }, { x: 24.2, y: 6.5, bulge: -0.414213562374 },
  { x: 24.5, y: 6.2 }, { x: 24.5, y: 1.5 }, { x: 28.5, y: 1.5 },
  { x: 28.5, y: 4.133974596216, bulge: -1.732050807568 },
  { x: 30, y: 5 }, { x: 30, y: 0.5, bulge: -0.414213562373 },
  { x: 29.5, y: 0 }, { x: 0.5, y: 0, bulge: -0.414213562373 },
]

export const CONNECTOR_PROFILE: ProfilePoint[] = [
  { x: 40.300048828125, y: 29.900024414063, bulge: 0.414213562373 },
  { x: 39.400024414063, y: 30.800048828125 }, { x: 8.60009765625, y: 30.800048828125 },
  { x: 8.60009765625, y: 44.900024414063, bulge: 0.414213562373 },
  { x: 7.700073242188, y: 45.800048828125 }, { x: 0.900024414063, y: 45.800048828125, bulge: 0.414213562373 },
  { x: 0, y: 44.900024414063 }, { x: 0, y: 0.900024414063, bulge: 0.414213562373 },
  { x: 0.900024414063, y: 0 }, { x: 7.700073242188, y: 0, bulge: 0.414213562373 },
  { x: 8.60009765625, y: 0.900024414063 }, { x: 8.60009765625, y: 15 },
  { x: 39.400024414063, y: 15, bulge: 0.414213562373 },
  { x: 40.300048828125, y: 15.900024414063 },
]

export const CONNECTOR_SLOTS: ProfilePoint[][] = [12.5, 27.5].map((x) => [
  { x, y: 20.800048828125 }, { x: x + 7.800048828125, y: 20.800048828125, bulge: 1 },
  { x: x + 7.800048828125, y: 25 }, { x, y: 25, bulge: 1 },
])

export const INTERMEDIATE_DEPTH = 27
export const CONNECTOR_DEPTH = 28.5
export const CONNECTOR_THICKNESS = 2
export const CONNECTOR_CENTRE = 22.900024414063
export const CONNECTOR_CIRCLES = [3.900024414063, 41.900024414063]
export const INTERMEDIATE_END_INSET = FRAME_INNER_INSET + 13.5

export function intermediateLength(height: number): number {
  return height - 2 * INTERMEDIATE_END_INSET
}

export function intermediateHoles(height: number): number[] {
  const end = height - INTERMEDIATE_END_INSET
  return holePositions(height).filter((position) =>
    position - HOLE_DIAMETER / 2 >= INTERMEDIATE_END_INSET &&
    position + HOLE_DIAMETER / 2 <= end)
}

export function connectorPoint(point: ProfilePoint, center: number, height: number, top: boolean): [number, number, number] {
  return [
    center + point.y - CONNECTOR_CENTRE,
    top ? height - INTERMEDIATE_END_INSET + 8.60009765625 - point.x : INTERMEDIATE_END_INSET - 8.60009765625 + point.x,
    CONNECTOR_DEPTH,
  ]
}

import { CORD_COLOR, WIRE_COLOR } from './wireGrid'

export function stepBodyColor(index: number, wireBodyIndex: number | null, aluminum: string): string {
  if (wireBodyIndex === null || index < wireBodyIndex) return aluminum
  return index === wireBodyIndex ? WIRE_COLOR : CORD_COLOR
}

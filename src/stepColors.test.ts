import { describe, expect, it } from 'vitest'
import { stepBodyColor } from './stepColors'
import { CORD_COLOR, WIRE_COLOR } from './wireGrid'

describe('STEP-Farben', () => {
  it('färbt Aluminium, Drahtgitter und Schnur unabhängig', () => {
    expect(stepBodyColor(0, 11, '#922C22')).toBe('#922C22')
    expect(stepBodyColor(10, 11, '#922C22')).toBe('#922C22')
    expect(stepBodyColor(11, 11, '#922C22')).toBe(WIRE_COLOR)
    expect(stepBodyColor(12, 11, '#922C22')).toBe(CORD_COLOR)
    expect(stepBodyColor(15, 11, '#922C22')).toBe(CORD_COLOR)
    expect(stepBodyColor(11, null, '#922C22')).toBe('#922C22')
  })
})

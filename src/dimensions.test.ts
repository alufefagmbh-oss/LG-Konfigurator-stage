import { describe, expect, it } from 'vitest'
import { formatDimension, parseDimension } from './dimensions'

describe('Lüftungsgittermaße', () => {
  it('akzeptiert positive Maße mit Nachkommastellen', () => {
    expect(parseDimension('1250.5')).toBe(1250.5)
    expect(formatDimension(1250.5)).toBe('1.250,5')
  })

  it('lehnt leere, nicht positive und ungültige Maße ab', () => {
    for (const value of ['', ' ', '0', '-1', 'Infinity', 'abc']) {
      expect(parseDimension(value)).toBeNull()
    }
  })
})

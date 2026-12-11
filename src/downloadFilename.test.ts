import { describe, expect, it } from 'vitest'
import { downloadFilename } from './downloadFilename'

describe('downloadFilename', () => {
  it('appends local date and time through seconds before the extension', () => {
    expect(downloadFilename('lueftungsgitter-lg411', 'step', new Date(2026, 0, 2, 3, 4, 5)))
      .toBe('lueftungsgitter-lg411_2026-01-02_03-04-05.step')
  })

  it('preserves the date and time at the end of the year', () => {
    expect(downloadFilename('werkauftrag-lg411-vorlaeufig', 'pdf', new Date(2026, 11, 31, 23, 59, 59)))
      .toBe('werkauftrag-lg411-vorlaeufig_2026-12-31_23-59-59.pdf')
  })
})

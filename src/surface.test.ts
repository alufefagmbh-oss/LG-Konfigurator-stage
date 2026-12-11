import { describe, expect, it } from 'vitest'
import { BLANK_COLOR, POWDER_COLORS, previewMaterialColor, surfaceColor, surfaceLabel } from './surface'
import type { Surface } from './surface'

describe('Oberflächenauswahl', () => {
  const base: Surface = { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: 'Sonderfarbe' }

  it('übernimmt Farbe und Glanzgrad aus dem Pulverkatalog', () => {
    const color = POWDER_COLORS.find((entry) => entry.name === 'DB 701' && entry.gloss === 'Matt')!
    expect(color.color).toBe('#B9BDC5')
    const surface: Surface = { ...base, kind: 'powder', powder: color }
    expect(surfaceColor(surface)).toBe('#B9BDC5')
    expect(surfaceLabel(surface)).toBe('Pulverbeschichtet: DB 701 - Matt')
  })

  it('stellt Eloxal näherungsweise dar und behält Freitext ohne erfundene Farbe', () => {
    expect(surfaceColor({ ...base, kind: 'anodized' })).not.toBe(BLANK_COLOR)
    expect(surfaceColor({ ...base, kind: 'anodized', anodized: 'E6/EV1' })).toBe(BLANK_COLOR)
    expect(surfaceColor({ ...base, kind: 'custom' })).toBe(BLANK_COLOR)
    expect(surfaceLabel({ ...base, kind: 'custom' })).toBe('Eingabe: Sonderfarbe')
  })

  it('hellt dunkle und helle Vorschaufarben auf, ohne Weiß zu verfärben', () => {
    const channel = (hex: number, shift: number) => (hex >> shift) & 0xff
    for (const source of [0x363d41, 0x766253, 0xb4b8bc]) {
      const displayed = previewMaterialColor(`#${source.toString(16).padStart(6, '0')}`).getHex()
      for (const shift of [16, 8, 0]) {
        expect(channel(displayed, shift)).toBeGreaterThan(channel(source, shift))
      }
    }
    expect(channel(previewMaterialColor('#363d41').getHex(), 16)).toBeGreaterThanOrEqual(80)
    expect(previewMaterialColor('#ffffff').getHex()).toBe(0xffffff)
  })
})

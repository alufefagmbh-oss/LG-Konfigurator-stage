import { describe, expect, it } from 'vitest'
import { MITER_ALLOWANCE } from './frame'
import { calculatePrice, newPriceSettings, priceSettingsError } from './pricing'
import type { PriceSettings } from './pricing'
import { POWDER_COLORS } from './surface'
import type { Surface } from './surface'

const surface: Surface = { kind: 'powder', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }
const prices: PriceSettings = {
  ...newPriceSettings(),
  frameDrilled: '60', framePlain: '120', slatInitial: '30', slatNormal: '60', slatShort: '30', slatLong: '40',
  intermediate: '60', wastePercent: '10', holder: '2', corner: '1', connector: '3', wireIsg: '30', wireVsg: '40',
  cord: '2', accessories: '8', consumables: '1', packaging: '5', shipping: '10', hourlyRate: '60', baseMinutes: '30',
  minutesPerArea: '15', coating: '20', markup: '20', vat: '20',
}

describe('Lüftungsgitter-Kalkulation', () => {
  it('berechnet anteilige Stangen, Lagerteile, Arbeitszeit und Quaderoberfläche für mehrere Gitter', () => {
    const result = calculatePrice(1000, 1000, 'none', surface, 2, prices)
    const line = (text: string) => result.lines.find((item) => item.label.includes(text))!
    expect(line('gelocht').quantity).toBeCloseTo(4 * (1000 + MITER_ALLOWANCE) / 6000 * 1.1)
    expect(line('Halter eloxiert').quantity).toBe(24)
    expect(line('Eckverbinder').quantity).toBe(8)
    expect(result.laborHours).toBe(1.5)
    expect(line('Arbeitszeit').total).toBe(90)
    const edge = 1000 + MITER_ALLOWANCE
    expect(result.coatingArea).toBeCloseTo(2 * (edge * edge + 2 * edge * 33.5) / 1e6 * 2)
    expect(line('Pulverbeschichtung').total).toBeCloseTo(Math.round(result.coatingArea * 20 * 100) / 100)
    expect(result.net).toBeCloseTo(Math.round(result.subtotal * 1.2 * 100) / 100)
    expect(result.gross).toBeCloseTo(result.net + result.vat)
  })

  it('berücksichtigt Drahtgitter, Zwischenprofile und Verbinder nur wenn vorhanden', () => {
    const result = calculatePrice(2000, 200, 'vsg', surface, 3, prices)
    expect(result.lines.find((line) => line.label.includes('Zwischenprofil'))?.quantity).toBeCloseTo(161.9 * 3 / 6000 * 1.1)
    expect(result.lines.find((line) => line.label.includes('T-Verbinder'))?.quantity).toBe(6)
    expect(result.lines.find((line) => line.label.includes('Vogelschutzgitter'))?.quantity).toBeCloseTo(2 * 978 * 181.9 / 1e6 * 3)
    const blank = calculatePrice(1000, 200, 'none', { ...surface, kind: 'blank' }, 1, prices)
    expect(blank.lines.some((line) => line.label.includes('Pulverbeschichtung'))).toBe(false)
    expect(blank.lines.some((line) => line.label.includes('Gummischnur'))).toBe(false)
  })

  it('verweigert fehlende und ungültige Preise statt sie als kostenlos zu berechnen', () => {
    expect(() => calculatePrice(1000, 1000, 'none', surface, 1, { ...prices, holder: '' })).toThrow('Halter')
    expect(() => calculatePrice(1000, 1000, 'none', surface, 1, { ...prices, frameDrilled: '-1' })).toThrow('Rahmen gelocht')
    expect(priceSettingsError({ ...prices, vat: '1,5' })).toBeNull()
    expect(() => calculatePrice(1000, 1000, 'none', surface, 0, prices)).toThrow('Stückzahl')
    expect(() => calculatePrice(1000, 1000, 'none', surface, 1, { ...prices, accessories: '' }, 'Schrauben')).toThrow('Zubehör')
    expect(calculatePrice(1000, 1000, 'none', surface, 2, prices, 'Schrauben').lines.find((line) => line.label.includes('Schrauben'))?.total).toBe(16)
  })

  it('rundet halbe Cent kaufmännisch und verweigert nicht mehr centgenaue Beträge', () => {
    const zero = Object.fromEntries(Object.keys(prices).map((key) => [key, '0'])) as PriceSettings
    expect(calculatePrice(1000, 1000, 'none', surface, 1, { ...zero, shipping: '10,075' }).subtotal).toBe(10.08)
    expect(() => calculatePrice(1000, 1000, 'none', surface, 1, { ...zero, shipping: '999999999999999' })).toThrow('centgenaue')
  })
})

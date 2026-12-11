import { CORD_PROFILE_Y, wireLayout, WIRE_INSET } from './wireGrid'
import type { WireGrid } from './wireGrid'
import { frameError, GRID_LINE, MITER_ALLOWANCE } from './frame'
import { intermediateLength } from './intermediateProfile'
import type { Surface } from './surface'
import { workOrderCuts } from './workOrderData'

export const PRICE_GROUPS = [
  { title: 'Profile – Preis je 6 m Stange', fields: [
    { key: 'frameDrilled', label: 'Rahmen gelocht 10B', unit: '€/Stange' },
    { key: 'framePlain', label: 'Rahmen ungelocht 10A', unit: '€/Stange' },
    { key: 'slatInitial', label: 'Anfangslamelle L.033.02', unit: '€/Stange' },
    { key: 'slatNormal', label: 'Lamelle L.033.01', unit: '€/Stange' },
    { key: 'slatShort', label: 'Endlamelle kurz L.033.03', unit: '€/Stange' },
    { key: 'slatLong', label: 'Endlamelle lang L.033.04', unit: '€/Stange' },
    { key: 'intermediate', label: 'Zwischenprofil LD.0065', unit: '€/Stange' },
    { key: 'wastePercent', label: 'Verschnittzuschlag Profile', unit: '%' },
  ] },
  { title: 'Halter und Zubehör', fields: [
    { key: 'holder', label: 'Halter eloxiert 1/5', unit: '€/Stk.' },
    { key: 'corner', label: 'Eckverbinder 11B', unit: '€/Stk.' },
    { key: 'connector', label: 'T-Verbinder', unit: '€/Stk.' },
    { key: 'wireIsg', label: 'Insektenschutzgitter ISG', unit: '€/m²' },
    { key: 'wireVsg', label: 'Vogelschutzgitter VSG', unit: '€/m²' },
    { key: 'cord', label: 'Gummischnur', unit: '€/m' },
    { key: 'accessories', label: 'Zubehör laut Werkauftrag', unit: '€/Gitter' },
    { key: 'consumables', label: 'Kleinteile / Verbrauchsmaterial', unit: '€/Gitter' },
    { key: 'packaging', label: 'Verpackung', unit: '€/Gitter' },
    { key: 'shipping', label: 'Versand', unit: '€/Auftrag' },
  ] },
  { title: 'Arbeit und Beschichtung', fields: [
    { key: 'hourlyRate', label: 'Stundenlohn', unit: '€/h' },
    { key: 'baseMinutes', label: 'Grundzeit', unit: 'min/Gitter' },
    { key: 'minutesPerArea', label: 'Flächenabhängige Arbeitszeit', unit: 'min/m²' },
    { key: 'coating', label: 'Pulverbeschichtung – Quaderoberfläche', unit: '€/m²' },
  ] },
  { title: 'Verkauf', fields: [
    { key: 'markup', label: 'Zuschlag auf Selbstkosten', unit: '%' },
    { key: 'vat', label: 'Mehrwertsteuer', unit: '%' },
  ] },
] as const

export type PriceKey = typeof PRICE_GROUPS[number]['fields'][number]['key']
export type PriceSettings = Record<PriceKey, string>

export function newPriceSettings(): PriceSettings {
  const entries = PRICE_GROUPS.flatMap((group) => group.fields.map((field) => [field.key, ''] as const))
  return Object.fromEntries(entries) as PriceSettings
}

export function priceSettingsError(settings: PriceSettings): string | null {
  for (const group of PRICE_GROUPS) {
    for (const field of group.fields) {
      const value = settings[field.key]
      if (typeof value !== 'string' || (value.trim() !== '' && !validNumber(value))) {
        return `Bitte für „${field.label}“ eine gültige nicht negative Zahl eingeben.`
      }
    }
  }
  return null
}

function validNumber(value: string): boolean {
  const normalized = value.trim().replace(',', '.')
  return /^\d+(?:\.\d+)?$/.test(normalized) && Number.isFinite(Number(normalized))
}

export interface PriceLine {
  label: string
  quantity: number
  unit: string
  unitPrice: number
  total: number
}

export interface PriceCalculation {
  lines: PriceLine[]
  gridArea: number
  coatingArea: number
  laborHours: number
  subtotal: number
  markupPercent: number
  net: number
  vatPercent: number
  vat: number
  gross: number
}

export function calculatePrice(width: number, height: number, wireGrid: WireGrid, surface: Surface, count: number, settings: PriceSettings, accessories = ''): PriceCalculation {
  const error = frameError(width, height) || priceSettingsError(settings)
  if (error) throw new Error(error)
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Bitte eine gültige positive ganzzahlige Stückzahl eingeben.')
  const rate = (key: PriceKey): number => {
    const raw = settings[key].trim()
    if (!raw) {
      let label: string = key
      for (const group of PRICE_GROUPS) {
        for (const field of group.fields) if (field.key === key) label = field.label
      }
      throw new Error(`Bitte einen Wert für „${label}“ eingeben. Für kostenlose Positionen 0 eingeben.`)
    }
    return Number(raw.replace(',', '.'))
  }
  const round = (value: number) => {
    if (!Number.isFinite(value) || value > Number.MAX_SAFE_INTEGER / 100) throw new Error('Das Kalkulationsergebnis ist für eine centgenaue Berechnung zu groß.')
    return Math.round((value + Number.EPSILON * Math.max(1, value)) * 100) / 100
  }
  const lines: PriceLine[] = []
  const add = (label: string, quantity: number, unit: string, key: PriceKey) => {
    if (quantity <= 0) return
    const unitPrice = rate(key)
    const total = round(quantity * unitPrice)
    lines.push({ label, quantity, unit, unitPrice, total })
  }
  const waste = rate('wastePercent')
  const profileKeys: Record<string, PriceKey> = {
    '10B': 'frameDrilled', '10A': 'framePlain', 'L.033.02': 'slatInitial', 'L.033.01': 'slatNormal',
    'L.033.03': 'slatShort', 'L.033.04': 'slatLong', 'LD.0065': 'intermediate',
  }
  const cuts = workOrderCuts(width, height, wireGrid)
  if (!cuts.every((cut) => Number.isSafeInteger(cut.quantity * count))) throw new Error('Die Stückzahl ist für die Mengenberechnung zu groß.')
  for (const [article, key] of Object.entries(profileKeys)) {
    const matching = cuts.filter((cut) => cut.articleNumber === article)
    const length = matching.reduce((sum, cut) => sum + (cut.length ?? 0) * cut.quantity, 0) * count
    if (length > 0) add(`${matching[0].part} (${article})`, length / 6000 * (1 + waste / 100), 'Stangen à 6 m', key)
  }
  for (const [article, key] of [['Halter 1/5', 'holder'], ['11B', 'corner']] as const) {
    const cut = cuts.find((item) => item.articleNumber === article)
    if (cut) add(`${cut.part} (${article})`, cut.quantity * count, 'Stk.', key)
  }
  const connector = cuts.find((cut) => cut.part === 'T-Verbinder Aluminium')
  if (connector) add(connector.part, connector.quantity * count, 'Stk.', 'connector')
  const layout = wireLayout(width, wireGrid)
  if (wireGrid !== 'none') {
    const wireArea = layout.fields.reduce((sum, field) => sum + (field.end - field.start) * (height - 2 * WIRE_INSET), 0) / 1e6 * count
    add(wireGrid === 'isg' ? 'Insektenschutzgitter ISG' : 'Vogelschutzgitter VSG', wireArea, 'm²', wireGrid === 'isg' ? 'wireIsg' : 'wireVsg')
    const cordLength = (2 * (width + height) - 8 * (GRID_LINE - CORD_PROFILE_Y) + 2 * layout.supports.length * intermediateLength(height)) / 1000 * count
    add('Gummischnur (Modelllänge)', cordLength, 'm', 'cord')
  }
  if (accessories.trim()) add(`Zubehör: ${accessories.trim()}`, count, 'Gitter', 'accessories')
  add('Kleinteile / Verbrauchsmaterial', count, 'Gitter', 'consumables')
  add('Verpackung', count, 'Gitter', 'packaging')
  add('Versand', 1, 'Auftrag', 'shipping')
  const gridArea = width * height / 1e6
  const laborHours = (rate('baseMinutes') + rate('minutesPerArea') * gridArea) * count / 60
  add('Arbeitszeit', laborHours, 'h', 'hourlyRate')
  const outerWidth = width + MITER_ALLOWANCE
  const outerHeight = height + MITER_ALLOWANCE
  const coatingArea = 2 * (outerWidth * outerHeight + outerWidth * 33.5 + outerHeight * 33.5) / 1e6 * count
  if (surface.kind === 'powder') add('Pulverbeschichtung – Quaderoberfläche', coatingArea, 'm²', 'coating')
  const subtotal = round(lines.reduce((sum, line) => sum + line.total, 0))
  const markupPercent = rate('markup')
  const net = round(subtotal * (1 + markupPercent / 100))
  const vatPercent = rate('vat')
  const vat = round(net * vatPercent / 100)
  const gross = round(net + vat)
  if (![subtotal, net, vat, gross].every(Number.isFinite)) throw new Error('Das Kalkulationsergebnis ist zu groß.')
  return { lines, gridArea, coatingArea, laborHours, subtotal, markupPercent, net, vatPercent, vat, gross }
}

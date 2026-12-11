import { MITER_ALLOWANCE } from './frame'
import { holderAxes, holderPlacements } from './holder'
import { slatLength, slatPlacements } from './slat'
import { intermediateLength } from './intermediateProfile'
import { wireLayout } from './wireGrid'
import type { WireGrid } from './wireGrid'

export const SHIPPING_OPTIONS = {
  '': 'Nicht angegeben',
  weiss: 'Gebrüder Weiss',
  auer: 'Auer',
  parcel: 'Paketdienst',
  other: 'Andere',
} as const
export type Shipping = keyof typeof SHIPPING_OPTIONS

export const COATER_OPTIONS = {
  '': 'Nicht angegeben',
  mkw: 'MKW',
  agru: 'agru',
  other: 'Freie Eingabe',
} as const
export type Coater = keyof typeof COATER_OPTIONS

export interface WorkOrderDetails {
  dateTime: string
  project: string
  offer: string
  editor: string
  shipping: Shipping
  otherShipping: string
  coater: Coater
  otherCoater: string
  accessories: string
  position: string
  quantity: string
  productionTime: string
}

export function newWorkOrderDetails(date = new Date()): WorkOrderDetails {
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    dateTime: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`,
    project: '', offer: '', editor: '', shipping: '', otherShipping: '', coater: '', otherCoater: '', accessories: '',
    position: '', quantity: '1', productionTime: '',
  }
}

export function workOrderDetailsError(details: WorkOrderDetails, height: number, width = 200, wireGrid: WireGrid = 'none'): string | null {
  const quantity = Number(details.quantity)
  if (!details.quantity.trim() || !Number.isSafeInteger(quantity) || quantity < 1 ||
    !workOrderCuts(width, height, wireGrid).every((cut) => Number.isSafeInteger(quantity * cut.quantity)) ||
    !Number.isSafeInteger(quantity * wireLayout(width, wireGrid).fields.length)) {
    return 'Bitte eine gültige positive ganzzahlige Stückzahl eingeben.'
  }
  if (!details.dateTime || !Number.isFinite(new Date(details.dateTime).getTime())) return 'Bitte ein gültiges Datum und eine Uhrzeit eingeben.'
  if (details.shipping === 'other' && !details.otherShipping.trim()) return 'Bitte die andere Versandart angeben.'
  if (details.coater === 'other' && !details.otherCoater.trim()) return 'Bitte den Beschichter angeben.'
  return null
}

export interface WorkOrderCut {
  section: 'frame' | 'slat' | 'holder'
  articleNumber: string | null
  part: string
  quantity: number
  length: number | null
  cut: string
  position: string
  totalOnly?: boolean
}

export function workOrderCuts(width: number, height: number, wireGrid: WireGrid = 'none'): WorkOrderCut[] {
  const cuts: WorkOrderCut[] = [
    ...(['links', 'rechts'] as const).map((position) => ({
      section: 'frame' as const, articleNumber: '10B', part: '411 Rahmen gelocht Ø4 Raster 5', quantity: 1,
      length: height + MITER_ALLOWANCE, cut: '45° / 45°', position,
    })),
    ...(['unten', 'oben'] as const).map((position) => ({
      section: 'frame' as const, articleNumber: '10A', part: '411 Rahmen ungelocht', quantity: 1,
      length: width + MITER_ALLOWANCE, cut: '45° / 45°', position,
    })),
  ]
  const names = {
    initial: { part: '411 Anfangslamelle oben', articleNumber: 'L.033.02' },
    normal: { part: '411 Lamelle', articleNumber: 'L.033.01' },
    shortEnd: { part: '411 Endlamelle kurz', articleNumber: 'L.033.03' },
    longEnd: { part: '411 Endlamelle lang', articleNumber: 'L.033.04' },
  }
  const slats = slatPlacements(height)
  for (const kind of ['initial', 'normal', 'shortEnd', 'longEnd'] as const) {
    const quantity = slats.filter((slat) => slat.kind === kind).length
    if (quantity) cuts.push({
      section: 'slat', ...names[kind], quantity, length: slatLength(width), cut: 'gerade',
      position: kind === 'initial' ? 'oben' : kind === 'normal' ? 'Feld' : 'unten',
    })
  }
  const supportCount = wireLayout(width, wireGrid).supports.length
  const holderCount = holderPlacements(height).length * holderAxes(width, wireGrid).length
  if (holderCount > 0) {
    cuts.push({ section: 'holder', articleNumber: 'Halter 1/5', part: 'Halter eloxiert', quantity: holderCount, length: null, cut: '–', position: '–', totalOnly: true })
  }
  if (supportCount) {
    cuts.push({ section: 'holder', articleNumber: 'LD.0065', part: 'Zwischenprofil', quantity: supportCount, length: intermediateLength(height), cut: 'gerade', position: 'Feld' })
    cuts.push({ section: 'holder', articleNumber: null, part: 'T-Verbinder Aluminium', quantity: 2 * supportCount, length: null, cut: '–', position: 'oben / unten' })
  }
  cuts.push({ section: 'holder', articleNumber: '11B', part: 'Eckverbinder 11B', quantity: 4, length: null, cut: '–', position: 'Ecken' })
  return cuts
}

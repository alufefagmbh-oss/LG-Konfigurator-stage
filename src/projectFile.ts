import { ANODIZED_OPTIONS, POWDER_COLORS, SURFACE_KINDS } from './surface'
import type { AnodizedCode, Surface, SurfaceKind } from './surface'
import { WIRE_GRIDS } from './wireGrid'
import type { WireGrid } from './wireGrid'
import { COATER_OPTIONS, SHIPPING_OPTIONS } from './workOrderData'
import type { Coater, Shipping, WorkOrderDetails } from './workOrderData'
import { newPriceSettings, priceSettingsError } from './pricing'
import type { PriceKey, PriceSettings } from './pricing'

export interface ProjectData {
  model: string
  width: string
  height: string
  wireGrid: WireGrid
  surface: Surface
  workOrderDetails: WorkOrderDetails
  prices: PriceSettings
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Das Dateiformat ist ungültig.')
  return value as Record<string, unknown>
}

function text(value: unknown, limit = 80): string {
  if (typeof value !== 'string' || value.length > limit) throw new Error('Eine Angabe in der Datei ist ungültig oder zu lang.')
  return value
}

function choice<T extends string>(value: unknown, choices: Record<T, unknown>): T {
  if (typeof value !== 'string' || !Object.hasOwn(choices, value)) throw new Error('Die Datei enthält eine unbekannte Auswahl.')
  return value as T
}

export function readPrices(value: unknown): PriceSettings {
  const data = object(value)
  const prices = newPriceSettings()
  for (const key of Object.keys(prices) as PriceKey[]) prices[key] = text(data[key], 40)
  const error = priceSettingsError(prices)
  if (error) throw new Error(error)
  return prices
}

export function priceFile(prices: PriceSettings): string {
  const error = priceSettingsError(prices)
  if (error) throw new Error(error)
  return JSON.stringify({ format: 'lueftungsgitter-preise', version: 1, prices }, null, 2)
}

export function parsePriceFile(content: string): PriceSettings {
  const file = object(JSON.parse(content))
  if (file.format !== 'lueftungsgitter-preise' || file.version !== 1) throw new Error('Keine unterstützte Preiskonfiguration.')
  return readPrices(file.prices)
}

export function projectFile(project: ProjectData): string {
  const error = priceSettingsError(project.prices)
  if (error) throw new Error(error)
  const content = JSON.stringify({ format: 'lueftungsgitter-projekt', version: 1, project }, null, 2)
  parseProjectFile(content)
  return content
}

export function parseProjectFile(content: string): ProjectData {
  const file = object(JSON.parse(content))
  if (file.format !== 'lueftungsgitter-projekt' || file.version !== 1) throw new Error('Keine unterstützte Projektdatei.')
  const data = object(file.project)
  if (data.model !== 'Renson LG 411') throw new Error('Das Projekt enthält ein unbekanntes Modell.')
  const storedSurface = object(data.surface)
  const powder = object(storedSurface.powder)
  const color = POWDER_COLORS.find((item) => item.name === powder.name && item.gloss === powder.gloss && item.color === powder.color)
  if (!color) throw new Error('Die Projektdatei enthält eine unbekannte Pulverfarbe.')
  const rawDetails = object(data.workOrderDetails)
  const details: WorkOrderDetails = {
    dateTime: text(rawDetails.dateTime), project: text(rawDetails.project), offer: text(rawDetails.offer),
    editor: text(rawDetails.editor), shipping: choice<Shipping>(rawDetails.shipping, SHIPPING_OPTIONS),
    otherShipping: text(rawDetails.otherShipping), coater: choice<Coater>(rawDetails.coater, COATER_OPTIONS),
    otherCoater: text(rawDetails.otherCoater), accessories: text(rawDetails.accessories),
    position: text(rawDetails.position), quantity: text(rawDetails.quantity), productionTime: text(rawDetails.productionTime),
  }
  return {
    model: data.model, width: text(data.width), height: text(data.height),
    wireGrid: choice<WireGrid>(data.wireGrid, WIRE_GRIDS),
    surface: {
      kind: choice<SurfaceKind>(storedSurface.kind, SURFACE_KINDS),
      anodized: choice<AnodizedCode>(storedSurface.anodized, ANODIZED_OPTIONS),
      powder: color, custom: text(storedSurface.custom, 10000),
    },
    workOrderDetails: details, prices: readPrices(data.prices),
  }
}

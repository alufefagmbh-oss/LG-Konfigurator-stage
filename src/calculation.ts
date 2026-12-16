import type { Surface } from './surface'
import type { WireGrid } from './wireGrid'
import { newPriceSettings } from './pricing'
import type { PriceCalculation, PriceSettings } from './pricing'

export interface CalculationRequestBody {
  width: number
  height: number
  wireGrid: WireGrid
  surface: Surface
  count: number
  accessories: string
}

export interface CalculationState {
  calculation: PriceCalculation | null
  calculationError: string
  settings: PriceSettings
}

export function calculationRequestBody(
  width: number, height: number, wireGrid: WireGrid, surface: Surface, quantity: string, accessories: string,
): CalculationRequestBody {
  return { width, height, wireGrid, surface, count: Number(quantity), accessories }
}

export async function parseCalculationResponse(response: Response): Promise<CalculationState> {
  const body = await response.json()
  if (!response.ok) {
    return {
      calculation: null,
      calculationError: typeof body.error === 'string' ? body.error : 'Die Kalkulation ist fehlgeschlagen.',
      settings: newPriceSettings(),
    }
  }
  return { calculation: body.calculation, calculationError: '', settings: body.settings }
}

export function calculationNetworkError(reason: unknown): CalculationState {
  return {
    calculation: null,
    calculationError: `Kalkulation nicht erreichbar: ${reason instanceof Error ? reason.message : String(reason)}`,
    settings: newPriceSettings(),
  }
}

export function calculationIdle(message: string): CalculationState {
  return { calculation: null, calculationError: message, settings: newPriceSettings() }
}

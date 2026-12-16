import { newPriceSettings, priceSettingsError } from '../../src/pricing'
import type { PriceSettings } from '../../src/pricing'
import { supabaseAdmin } from './supabase'

const ROW_ID = 1

export async function loadPriceSettings(): Promise<PriceSettings> {
  const { data, error } = await supabaseAdmin().from('price_settings').select('settings').eq('id', ROW_ID).maybeSingle()
  if (error) throw new Error(`Preise konnten nicht geladen werden: ${error.message}`)
  return (data?.settings as PriceSettings | undefined) ?? newPriceSettings()
}

export async function savePriceSettings(settings: PriceSettings): Promise<void> {
  const validationError = priceSettingsError(settings)
  if (validationError) throw new Error(validationError)
  const { error } = await supabaseAdmin().from('price_settings').upsert({ id: ROW_ID, settings, updated_at: new Date().toISOString() })
  if (error) throw new Error(`Preise konnten nicht gespeichert werden: ${error.message}`)
}

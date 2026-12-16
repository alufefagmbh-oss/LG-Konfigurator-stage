import { describe, expect, it, vi } from 'vitest'
import { newPriceSettings } from '../../src/pricing'
import { loadPriceSettings, savePriceSettings } from './priceSettings'
import { supabaseAdmin } from './supabase'

vi.mock('./supabase', () => ({ supabaseAdmin: vi.fn() }))

function chain(result: unknown) {
  const builder: Record<string, ReturnType<typeof vi.fn>> = {}
  builder.from = vi.fn().mockReturnValue(builder)
  builder.select = vi.fn().mockReturnValue(builder)
  builder.eq = vi.fn().mockReturnValue(builder)
  builder.maybeSingle = vi.fn().mockResolvedValue(result)
  builder.upsert = vi.fn().mockResolvedValue(result)
  return builder
}

describe('loadPriceSettings', () => {
  it('liefert gespeicherte Preise', async () => {
    const settings = { ...newPriceSettings(), frameDrilled: '60' }
    vi.mocked(supabaseAdmin).mockReturnValue(chain({ data: { settings }, error: null }) as never)
    await expect(loadPriceSettings()).resolves.toEqual(settings)
  })

  it('liefert leere Preise, wenn noch keine Zeile existiert', async () => {
    vi.mocked(supabaseAdmin).mockReturnValue(chain({ data: null, error: null }) as never)
    await expect(loadPriceSettings()).resolves.toEqual(newPriceSettings())
  })

  it('wirft bei Datenbankfehler', async () => {
    vi.mocked(supabaseAdmin).mockReturnValue(chain({ data: null, error: { message: 'down' } }) as never)
    await expect(loadPriceSettings()).rejects.toThrow('Preise konnten nicht geladen werden: down')
  })
})

describe('savePriceSettings', () => {
  it('speichert gültige Preise', async () => {
    const client = chain({ error: null })
    vi.mocked(supabaseAdmin).mockReturnValue(client as never)
    const settings = { ...newPriceSettings(), frameDrilled: '60' }
    await savePriceSettings(settings)
    expect(client.upsert).toHaveBeenCalledWith(expect.objectContaining({ id: 1, settings }))
  })

  it('lehnt ungültige Preise vor dem Schreiben ab', async () => {
    const client = chain({ error: null })
    vi.mocked(supabaseAdmin).mockReturnValue(client as never)
    await expect(savePriceSettings({ ...newPriceSettings(), frameDrilled: 'abc' })).rejects.toThrow()
    expect(client.upsert).not.toHaveBeenCalled()
  })
})

import { describe, expect, it, vi } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { newPriceSettings } from '../src/pricing'
import { POWDER_COLORS } from '../src/surface'
import handler from './calculate-price'
import { loadPriceSettings } from './_lib/priceSettings'

vi.mock('./_lib/priceSettings', () => ({ loadPriceSettings: vi.fn() }))

function mockResponse() {
  const res = {} as VercelResponse
  res.status = vi.fn().mockReturnValue(res)
  res.json = vi.fn().mockReturnValue(res)
  return res
}

const validPrices = {
  ...newPriceSettings(),
  frameDrilled: '60', framePlain: '120', slatInitial: '30', slatNormal: '60', slatShort: '30', slatLong: '40',
  intermediate: '60', wastePercent: '10', holder: '2', corner: '1', connector: '3', wireIsg: '30', wireVsg: '40',
  cord: '2', accessories: '8', consumables: '1', packaging: '5', shipping: '10', hourlyRate: '60', baseMinutes: '30',
  minutesPerArea: '15', coating: '20', markup: '20', vat: '20',
}

const surface = { kind: 'powder' as const, anodized: 'E2/C34' as const, powder: POWDER_COLORS[0], custom: '' }

describe('POST /api/calculate-price', () => {
  it('lehnt andere Methoden ab', async () => {
    const res = mockResponse()
    await handler({ method: 'GET' } as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('lehnt ungültige Maße ab', async () => {
    const res = mockResponse()
    await handler({ method: 'POST', body: { width: 'x', height: 1000 } } as unknown as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('liefert eine Kalkulation bei gültiger Eingabe', async () => {
    vi.mocked(loadPriceSettings).mockResolvedValue(validPrices)
    const res = mockResponse()
    await handler(
      { method: 'POST', body: { width: 1000, height: 1000, wireGrid: 'none', surface, count: 1, accessories: '' } } as unknown as VercelRequest,
      res,
    )
    expect(res.status).toHaveBeenCalledWith(200)
    const payload = vi.mocked(res.json).mock.calls[0][0] as { calculation: { net: number }; settings: unknown }
    expect(payload.calculation.net).toBeGreaterThan(0)
    expect(payload.settings).toEqual(validPrices)
  })

  it('meldet fehlende Preisdaten als 400', async () => {
    vi.mocked(loadPriceSettings).mockResolvedValue(newPriceSettings())
    const res = mockResponse()
    await handler(
      { method: 'POST', body: { width: 1000, height: 1000, wireGrid: 'none', surface, count: 1, accessories: '' } } as unknown as VercelRequest,
      res,
    )
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('meldet Supabase-Fehler als 500', async () => {
    vi.mocked(loadPriceSettings).mockRejectedValue(new Error('Supabase down'))
    const res = mockResponse()
    await handler(
      { method: 'POST', body: { width: 1000, height: 1000, wireGrid: 'none', surface, count: 1 } } as unknown as VercelRequest,
      res,
    )
    expect(res.status).toHaveBeenCalledWith(500)
  })
})

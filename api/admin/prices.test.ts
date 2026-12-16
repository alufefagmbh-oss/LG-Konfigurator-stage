import { describe, expect, it, vi } from 'vitest'
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { newPriceSettings } from '../../src/pricing'
import handler from './prices'
import { requireAdmin } from '../_lib/auth'
import { loadPriceSettings, savePriceSettings } from '../_lib/priceSettings'

vi.mock('../_lib/auth', () => ({ requireAdmin: vi.fn() }))
vi.mock('../_lib/priceSettings', () => ({ loadPriceSettings: vi.fn(), savePriceSettings: vi.fn() }))

function mockResponse() {
  const res = {} as VercelResponse
  res.status = vi.fn().mockReturnValue(res)
  res.json = vi.fn().mockReturnValue(res)
  return res
}

describe('/api/admin/prices', () => {
  it('lehnt nicht angemeldete Nutzer ab', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ ok: false, status: 401, message: 'Nicht angemeldet.' })
    const res = mockResponse()
    await handler({ method: 'GET', headers: {} } as unknown as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(401)
  })

  it('lehnt Nicht-Admins ab', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ ok: false, status: 403, message: 'Kein Admin-Zugriff.' })
    const res = mockResponse()
    await handler({ method: 'GET', headers: {} } as unknown as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(403)
  })

  it('liefert Preise für Admins per GET', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ ok: true, userId: 'user_1' })
    vi.mocked(loadPriceSettings).mockResolvedValue(newPriceSettings())
    const res = mockResponse()
    await handler({ method: 'GET', headers: {} } as unknown as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('speichert Preise für Admins per PUT', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ ok: true, userId: 'user_1' })
    vi.mocked(savePriceSettings).mockResolvedValue(undefined)
    const res = mockResponse()
    await handler({ method: 'PUT', headers: {}, body: { settings: newPriceSettings() } } as unknown as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(200)
  })

  it('meldet Validierungsfehler beim Speichern als 400', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ ok: true, userId: 'user_1' })
    vi.mocked(savePriceSettings).mockRejectedValue(new Error('ungültig'))
    const res = mockResponse()
    await handler({ method: 'PUT', headers: {}, body: { settings: {} } } as unknown as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(400)
  })

  it('lehnt andere Methoden ab', async () => {
    vi.mocked(requireAdmin).mockResolvedValue({ ok: true, userId: 'user_1' })
    const res = mockResponse()
    await handler({ method: 'DELETE', headers: {} } as unknown as VercelRequest, res)
    expect(res.status).toHaveBeenCalledWith(405)
  })

  it('antwortet mit 500, wenn requireAdmin verwirft (z.B. Clerk-API nicht erreichbar)', async () => {
    vi.mocked(requireAdmin).mockRejectedValue(new Error('Clerk-API nicht erreichbar'))
    const res = mockResponse()
    await expect(handler({ method: 'GET', headers: {} } as unknown as VercelRequest, res)).resolves.not.toThrow()
    expect(res.status).toHaveBeenCalledWith(500)
    const body = vi.mocked(res.json).mock.calls[0][0] as { error: string }
    expect(body.error).not.toMatch(/Clerk-API nicht erreichbar/)
  })
})

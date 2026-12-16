import type { VercelRequest, VercelResponse } from '@vercel/node'
import { calculatePrice } from '../src/pricing'
import type { PriceSettings } from '../src/pricing'
import type { Surface } from '../src/surface'
import type { WireGrid } from '../src/wireGrid'
import { loadPriceSettings } from './_lib/priceSettings'

export default async function handler(request: VercelRequest, response: VercelResponse) {
  if (request.method !== 'POST') {
    response.status(405).json({ error: 'Method not allowed' })
    return
  }
  const body = (request.body ?? {}) as {
    width?: unknown; height?: unknown; wireGrid?: unknown; surface?: unknown; count?: unknown; accessories?: unknown
  }
  const width = Number(body.width)
  const height = Number(body.height)
  const count = Number(body.count)
  const wireGrid = body.wireGrid as WireGrid
  const surface = body.surface as Surface
  const accessories = typeof body.accessories === 'string' ? body.accessories : ''
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    response.status(400).json({ error: 'Ungültige Maße.' })
    return
  }

  let settings: PriceSettings
  try {
    settings = await loadPriceSettings()
  } catch (reason) {
    response.status(500).json({ error: reason instanceof Error ? reason.message : String(reason) })
    return
  }

  try {
    const calculation = calculatePrice(width, height, wireGrid, surface, count, settings, accessories)
    response.status(200).json({ calculation, settings })
  } catch (reason) {
    response.status(400).json({ error: reason instanceof Error ? reason.message : String(reason) })
  }
}

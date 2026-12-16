import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClerkClient } from '@clerk/backend'
import { requireAdmin } from '../_lib/auth'
import { loadPriceSettings, savePriceSettings } from '../_lib/priceSettings'
import type { PriceSettings } from '../../src/pricing'

const clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })

export default async function handler(request: VercelRequest, response: VercelResponse) {
  let admin
  try {
    admin = await requireAdmin(request, clerkClient)
  } catch (reason) {
    console.error('requireAdmin failed', reason)
    response.status(500).json({ error: 'Berechtigungsprüfung fehlgeschlagen.' })
    return
  }
  if (!admin.ok) {
    response.status(admin.status).json({ error: admin.message })
    return
  }

  if (request.method === 'GET') {
    try {
      response.status(200).json({ settings: await loadPriceSettings() })
    } catch (reason) {
      response.status(500).json({ error: reason instanceof Error ? reason.message : String(reason) })
    }
    return
  }

  if (request.method === 'PUT') {
    const body = (request.body ?? {}) as { settings?: unknown }
    if (typeof body.settings !== 'object' || body.settings === null) {
      response.status(400).json({ error: 'Preise fehlen oder sind ungültig.' })
      return
    }
    try {
      await savePriceSettings(body.settings as PriceSettings)
      response.status(200).json({ ok: true })
    } catch (reason) {
      response.status(400).json({ error: reason instanceof Error ? reason.message : String(reason) })
    }
    return
  }

  response.status(405).json({ error: 'Method not allowed' })
}

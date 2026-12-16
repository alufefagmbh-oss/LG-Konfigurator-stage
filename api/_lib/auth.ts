import type { VercelRequest } from '@vercel/node'
import { createClerkClient, verifyToken } from '@clerk/backend'

export type ClerkClient = ReturnType<typeof createClerkClient>
export type AdminCheck = { ok: true; userId: string } | { ok: false; status: number; message: string }

export async function requireAdmin(request: VercelRequest, clerkClient: ClerkClient): Promise<AdminCheck> {
  const header = request.headers.authorization
  const token = typeof header === 'string' ? header.replace('Bearer ', '') : ''
  if (!token) return { ok: false, status: 401, message: 'Nicht angemeldet.' }
  let userId: string
  try {
    const verified = await verifyToken(token, { secretKey: process.env.CLERK_SECRET_KEY })
    userId = verified.sub
  } catch {
    return { ok: false, status: 401, message: 'Sitzung ungültig oder abgelaufen.' }
  }
  const user = await clerkClient.users.getUser(userId)
  const role = (user.publicMetadata as Record<string, unknown> | undefined)?.role
  if (role !== 'admin') return { ok: false, status: 403, message: 'Kein Admin-Zugriff.' }
  return { ok: true, userId }
}

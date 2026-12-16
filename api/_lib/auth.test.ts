import { describe, expect, it, vi } from 'vitest'
import type { VercelRequest } from '@vercel/node'
import { verifyToken } from '@clerk/backend'
import { requireAdmin } from './auth'
import type { ClerkClient } from './auth'

vi.mock('@clerk/backend', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@clerk/backend')>()
  return { ...actual, verifyToken: vi.fn() }
})

function request(authorization?: string): VercelRequest {
  return { headers: { authorization } } as unknown as VercelRequest
}

function clerkClientWithRole(role: string | undefined): ClerkClient {
  return { users: { getUser: vi.fn().mockResolvedValue({ publicMetadata: { role } }) } } as unknown as ClerkClient
}

describe('requireAdmin', () => {
  it('lehnt fehlendes Token ab', async () => {
    const result = await requireAdmin(request(undefined), clerkClientWithRole('admin'))
    expect(result).toEqual({ ok: false, status: 401, message: 'Nicht angemeldet.' })
  })

  it('lehnt ungültiges Token ab', async () => {
    vi.mocked(verifyToken).mockRejectedValueOnce(new Error('invalid'))
    const result = await requireAdmin(request('Bearer abc'), clerkClientWithRole('admin'))
    expect(result).toEqual({ ok: false, status: 401, message: 'Sitzung ungültig oder abgelaufen.' })
  })

  it('lehnt Nutzer ohne Admin-Rolle ab', async () => {
    vi.mocked(verifyToken).mockResolvedValueOnce({ sub: 'user_1' } as never)
    const result = await requireAdmin(request('Bearer abc'), clerkClientWithRole('member'))
    expect(result).toEqual({ ok: false, status: 403, message: 'Kein Admin-Zugriff.' })
  })

  it('akzeptiert Admins', async () => {
    vi.mocked(verifyToken).mockResolvedValueOnce({ sub: 'user_1' } as never)
    const result = await requireAdmin(request('Bearer abc'), clerkClientWithRole('admin'))
    expect(result).toEqual({ ok: true, userId: 'user_1' })
  })
})

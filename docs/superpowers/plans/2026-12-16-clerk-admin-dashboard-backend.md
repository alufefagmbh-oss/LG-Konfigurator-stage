# Clerk-Login + Admin-Dashboard-Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move price calculation and price configuration from the public client bundle into a Vercel-hosted backend (Supabase-backed), and add optional Clerk login so users with `publicMetadata.role === "admin"` see a Dashboard button and can manage prices at `/dashboard`.

**Architecture:** Vite/React SPA (unchanged for the configurator itself) + Vercel Serverless Functions under `/api` (Node runtime) as the backend + Supabase Postgres (one JSONB row, accessed only via service-role key from the functions, no client-side Supabase access, no RLS). Clerk (`@clerk/react` client-side, `@clerk/backend` server-side) handles auth; routing between `/` and `/dashboard` is a plain `window.location.pathname` check, no router library.

**Tech Stack:** Vite 6, React 19, TypeScript 5.8, Vitest 5, Vercel Serverless Functions (`@vercel/node`), `@clerk/react`, `@clerk/backend`, `@supabase/supabase-js`.

## Global Constraints

- The public configurator stays usable without login (no login wall).
- `calculatePrice()` (the actual formulas) must only run server-side from here on; `App.tsx` must not import it.
- Supabase is accessed only from `/api/*` functions using the service-role key — never from the browser. No RLS/third-party-auth setup.
- Admin check is always `publicMetadata.role === "admin"` read from the Clerk user.
- No new router library — `/` and `/dashboard` are switched via `window.location.pathname`.
- Full migration from GitHub Pages to Vercel (single deployment, no `base` subpath, no CORS handling needed).
- Every new backend module is unit-tested with mocked Supabase/Clerk clients — no tests hit real external services.

---

### Task 1: Migrate hosting from GitHub Pages to Vercel

**Files:**
- Modify: `vite.config.ts`
- Delete: `.github/workflows/deploy.yml`
- Create: `vercel.json`

**Interfaces:**
- Produces: a root-served (`/`) static build in `dist/`, and a rewrite rule so any non-`/api` path serves `index.html` (needed later so `/dashboard` works on direct load/refresh).

- [ ] **Step 1: Remove the GitHub Pages subpath from the Vite config**

Edit `vite.config.ts`, remove the `base` line:

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  assetsInclude: ['**/*.wasm'],
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['opencascade.js'] },
})
```

- [ ] **Step 2: Add the Vercel rewrite so `/dashboard` serves the SPA**

Create `vercel.json`:

```json
{
  "rewrites": [
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

- [ ] **Step 3: Remove the old GitHub Pages deploy workflow**

```bash
git rm .github/workflows/deploy.yml
```

- [ ] **Step 4: Verify the build still works**

Run: `npm run build`
Expected: succeeds, `dist/index.html` references assets at `/...` (no `/LG-Konfigurator-stage/` prefix).

- [ ] **Step 5: Commit**

```bash
git add vite.config.ts vercel.json
git commit -m "$(cat <<'EOF'
Migrate hosting from GitHub Pages to Vercel

Drops the /LG-Konfigurator-stage/ base path and the Pages deploy
workflow now that frontend and the new backend both live on Vercel.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 2: Supabase-backed price settings module

**Files:**
- Create: `api/_lib/supabase.ts`
- Create: `api/_lib/priceSettings.ts`
- Test: `api/_lib/priceSettings.test.ts`
- Create: `supabase/migrations/0001_price_settings.sql`
- Create: `.env.example`
- Modify: `tsconfig.json`
- Create: `tsconfig.api.json`
- Modify: `package.json` (via npm install)

**Interfaces:**
- Consumes: `newPriceSettings`, `priceSettingsError`, `PriceSettings` from `src/pricing.ts` (existing, unchanged).
- Produces: `supabaseAdmin(): SupabaseClient` and `loadPriceSettings(): Promise<PriceSettings>` / `savePriceSettings(settings: PriceSettings): Promise<void>`, both from `api/_lib/priceSettings.ts`, used by Tasks 4 and 5.

- [ ] **Step 1: Install backend dependencies**

```bash
npm install @supabase/supabase-js @clerk/backend
npm install -D @vercel/node @types/node
```

- [ ] **Step 2: Add a TypeScript project for `api/` and wire it into the solution build**

Create `tsconfig.api.json`:

```json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.api.tsbuildinfo",
    "target": "ES2022",
    "lib": ["ES2022"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "skipLibCheck": true,
    "noEmit": true,
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "types": ["node"]
  },
  "include": ["api"]
}
```

Edit `tsconfig.json` to add the reference:

```json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" },
    { "path": "./tsconfig.api.json" }
  ]
}
```

- [ ] **Step 3: Write the Supabase admin client**

Create `api/_lib/supabase.ts`:

```ts
import { createClient } from '@supabase/supabase-js'

export function supabaseAdmin() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase ist nicht konfiguriert (SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY fehlen).')
  return createClient(url, key, { auth: { persistSession: false } })
}
```

- [ ] **Step 4: Write the failing tests for the price settings module**

Create `api/_lib/priceSettings.test.ts`:

```ts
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
```

- [ ] **Step 5: Run the tests to verify they fail**

Run: `npx vitest run api/_lib/priceSettings.test.ts`
Expected: FAIL — `./priceSettings` has no exports yet.

- [ ] **Step 6: Implement the price settings module**

Create `api/_lib/priceSettings.ts`:

```ts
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
```

- [ ] **Step 7: Run the tests to verify they pass**

Run: `npx vitest run api/_lib/priceSettings.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 7a: Verify the new `api/` TypeScript project builds**

Run: `npx tsc -b`
Expected: no errors. This is the first time `tsconfig.api.json` has files in it (`api/_lib/supabase.ts`, `api/_lib/priceSettings.ts`), so this is the first real check that the project-reference setup from Step 2 is correct. If it fails with a composite-project error, add `"composite": true` to `tsconfig.api.json`'s `compilerOptions` (the sibling `tsconfig.app.json`/`tsconfig.node.json` don't need it today only because nothing yet references *them* as a dependency the way `tsc -b` needs; `api` is the same kind of leaf project, so it should behave the same — but confirm with this run rather than assuming).

- [ ] **Step 8: Add the Supabase migration SQL (run manually once the project exists)**

Create `supabase/migrations/0001_price_settings.sql`:

```sql
create table if not exists public.price_settings (
  id integer primary key default 1,
  settings jsonb not null,
  updated_at timestamptz not null default now(),
  constraint price_settings_single_row check (id = 1)
);
```

Note for whoever deploys this: paste this SQL into the new Supabase project's SQL editor once, after the project is created. It is not run automatically by any task in this plan.

- [ ] **Step 9: Document the required environment variables**

Create `.env.example`:

```
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
```

- [ ] **Step 10: Commit**

```bash
git add api/_lib/supabase.ts api/_lib/priceSettings.ts api/_lib/priceSettings.test.ts \
  supabase/migrations/0001_price_settings.sql .env.example tsconfig.json tsconfig.api.json \
  package.json package-lock.json
git commit -m "$(cat <<'EOF'
Add Supabase-backed price settings module

Price values now live in a single JSONB row in Supabase, read/written
only from serverless functions via the service-role key.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 3: Clerk admin-auth helper

**Files:**
- Create: `api/_lib/auth.ts`
- Test: `api/_lib/auth.test.ts`

**Interfaces:**
- Consumes: `verifyToken`, `createClerkClient` from `@clerk/backend` (installed in Task 2).
- Produces: `requireAdmin(request: VercelRequest, clerkClient: ClerkClient): Promise<AdminCheck>` and `type ClerkClient`, used by Task 5.

- [ ] **Step 1: Write the failing tests**

Create `api/_lib/auth.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run api/_lib/auth.test.ts`
Expected: FAIL — `./auth` has no exports yet.

- [ ] **Step 3: Implement the auth helper**

Create `api/_lib/auth.ts`:

```ts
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run api/_lib/auth.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add api/_lib/auth.ts api/_lib/auth.test.ts
git commit -m "$(cat <<'EOF'
Add Clerk admin-auth helper for API routes

requireAdmin() verifies the bearer token and checks
publicMetadata.role === "admin" before any protected endpoint
touches Supabase.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 4: Public `/api/calculate-price` endpoint

**Files:**
- Create: `api/calculate-price.ts`
- Test: `api/calculate-price.test.ts`

**Interfaces:**
- Consumes: `calculatePrice` from `src/pricing.ts` (existing), `loadPriceSettings` from `api/_lib/priceSettings.ts` (Task 2).
- Produces: `POST /api/calculate-price` → `200 { calculation: PriceCalculation, settings: PriceSettings }` | `400 { error }` | `500 { error }`. Consumed by Task 7's `calculation.ts`.

- [ ] **Step 1: Write the failing tests**

Create `api/calculate-price.test.ts`:

```ts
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run api/calculate-price.test.ts`
Expected: FAIL — `./calculate-price` does not exist yet.

- [ ] **Step 3: Implement the endpoint**

Create `api/calculate-price.ts`:

```ts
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run api/calculate-price.test.ts`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add api/calculate-price.ts api/calculate-price.test.ts
git commit -m "$(cat <<'EOF'
Add public /api/calculate-price endpoint

Runs calculatePrice() server-side against Supabase-stored prices so
formulas and price values no longer ship in the client bundle.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 5: Protected `/api/admin/prices` endpoint

**Files:**
- Create: `api/admin/prices.ts`
- Test: `api/admin/prices.test.ts`

**Interfaces:**
- Consumes: `requireAdmin` from `api/_lib/auth.ts` (Task 3), `loadPriceSettings`/`savePriceSettings` from `api/_lib/priceSettings.ts` (Task 2).
- Produces: `GET /api/admin/prices` → `200 { settings }` | `401/403 { error }` | `500 { error }`; `PUT /api/admin/prices` with `{ settings }` body → `200 { ok: true }` | `400/401/403 { error }`. Consumed by Task 9's `AdminDashboard.tsx`.

- [ ] **Step 1: Write the failing tests**

Create `api/admin/prices.test.ts`:

```ts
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
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run api/admin/prices.test.ts`
Expected: FAIL — `./prices` does not exist yet.

- [ ] **Step 3: Implement the endpoint**

Create `api/admin/prices.ts`:

```ts
import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createClerkClient } from '@clerk/backend'
import { requireAdmin } from '../_lib/auth'
import { loadPriceSettings, savePriceSettings } from '../_lib/priceSettings'
import type { PriceSettings } from '../../src/pricing'

const clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY })

export default async function handler(request: VercelRequest, response: VercelResponse) {
  const admin = await requireAdmin(request, clerkClient)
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run api/admin/prices.test.ts`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add api/admin/prices.ts api/admin/prices.test.ts
git commit -m "$(cat <<'EOF'
Add protected /api/admin/prices endpoint

Admin-only read/write of the Supabase price row, gated by
requireAdmin() so only publicMetadata.role === "admin" can change
prices.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 6: Clerk frontend wiring and the bottom-left auth corner

**Files:**
- Modify: `src/main.tsx`
- Create: `src/AuthCorner.tsx`
- Modify: `src/index.css`
- Modify: `.env.example`

**Interfaces:**
- Produces: `<AuthCorner />` component (shows sign-in when signed out, `<UserButton>` when signed in), rendered in `App.tsx` in Task 8 and in `AdminDashboard.tsx` in Task 9.

- [ ] **Step 1: Install the Clerk React SDK**

```bash
npm install @clerk/react
```

- [ ] **Step 2: Add the Clerk env vars**

Edit `.env.example`, append:

```
VITE_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
```

- [ ] **Step 3: Wrap the app with ClerkProvider**

Edit `src/main.tsx`:

```tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import { ClerkProvider } from '@clerk/react'
import App from './App'
import './index.css'

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
if (!PUBLISHABLE_KEY) throw new Error('VITE_CLERK_PUBLISHABLE_KEY fehlt in der .env-Datei.')

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} afterSignOutUrl="/">
      <App />
    </ClerkProvider>
  </React.StrictMode>,
)
```

- [ ] **Step 4: Create the auth corner component**

Create `src/AuthCorner.tsx`:

```tsx
import { Show, SignInButton, UserButton } from '@clerk/react'

export function AuthCorner() {
  return (
    <div className="auth-corner">
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button type="button" className="export-button">Anmelden</button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
      </Show>
    </div>
  )
}
```

(The admin-only Dashboard link is added in Task 9, once `/dashboard` exists.)

- [ ] **Step 5: Add the corner's styling**

Edit `src/index.css`, insert after the `.panel-footer` rule (after line 85):

```css
.auth-corner { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
```

- [ ] **Step 6: Verify the app still builds, then check it in the browser**

Run: `npm run build`
Expected: succeeds (the missing-key check in `main.tsx` only throws at runtime in the browser, not during the Vite build).

Then add a development Clerk publishable key to a local (untracked) `.env` as `VITE_CLERK_PUBLISHABLE_KEY=...` and run `npm run dev`. Expected in the browser: the configurator loads as before, with an "Anmelden" button at the bottom left of the config panel; without a key in `.env`, the page instead shows the thrown "VITE_CLERK_PUBLISHABLE_KEY fehlt" error.

- [ ] **Step 7: Commit**

```bash
git add src/main.tsx src/AuthCorner.tsx src/index.css .env.example package.json package-lock.json
git commit -m "$(cat <<'EOF'
Wire up Clerk login and a bottom-left auth corner

Login is optional; the configurator keeps working signed out. The
corner currently only offers sign-in/sign-out — the admin Dashboard
link is added once /dashboard exists.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 7: Calculation request/response helpers + hook

**Files:**
- Create: `src/calculation.ts`
- Test: `src/calculation.test.ts`
- Create: `src/useCalculation.ts`

**Interfaces:**
- Consumes: `newPriceSettings`, `PriceCalculation`, `PriceSettings` (types) from `src/pricing.ts`; `Surface` from `src/surface.ts`; `WireGrid` from `src/wireGrid.ts`.
- Produces: `useCalculation(width, height, wireGrid, surface, quantity, accessories, dimensionError): CalculationState` where `CalculationState = { calculation: PriceCalculation | null; calculationError: string; settings: PriceSettings }`. Consumed by `App.tsx` in Task 8.

- [ ] **Step 1: Write the failing tests for the pure helpers**

Create `src/calculation.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { newPriceSettings } from './pricing'
import { POWDER_COLORS } from './surface'
import { calculationNetworkError, calculationRequestBody, parseCalculationResponse } from './calculation'

describe('calculationRequestBody', () => {
  it('baut den Request-Body aus den Eingaben', () => {
    const surface = { kind: 'powder' as const, anodized: 'E2/C34' as const, powder: POWDER_COLORS[0], custom: '' }
    const body = calculationRequestBody(1000, 2000, 'vsg', surface, '3', 'Griff')
    expect(body).toEqual({ width: 1000, height: 2000, wireGrid: 'vsg', surface, count: 3, accessories: 'Griff' })
  })
})

describe('parseCalculationResponse', () => {
  it('liefert Kalkulation und Preise bei Erfolg', async () => {
    const settings = newPriceSettings()
    const response = new Response(JSON.stringify({ calculation: { net: 100 }, settings }), { status: 200 })
    const result = await parseCalculationResponse(response)
    expect(result.calculation).toEqual({ net: 100 })
    expect(result.calculationError).toBe('')
    expect(result.settings).toEqual(settings)
  })

  it('liefert Fehlermeldung bei 400er-Antwort', async () => {
    const response = new Response(JSON.stringify({ error: 'Bitte einen Wert eingeben.' }), { status: 400 })
    const result = await parseCalculationResponse(response)
    expect(result.calculation).toBeNull()
    expect(result.calculationError).toBe('Bitte einen Wert eingeben.')
  })
})

describe('calculationNetworkError', () => {
  it('formatiert Netzwerkfehler', () => {
    const result = calculationNetworkError(new Error('offline'))
    expect(result.calculationError).toBe('Kalkulation nicht erreichbar: offline')
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/calculation.test.ts`
Expected: FAIL — `./calculation` does not exist yet.

- [ ] **Step 3: Implement the pure helpers**

Create `src/calculation.ts`:

```ts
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/calculation.test.ts`
Expected: PASS (4 tests)

- [ ] **Step 5: Add the thin React hook (no separate test — it's plain wiring around the tested helpers above)**

Create `src/useCalculation.ts`:

```ts
import { useEffect, useState } from 'react'
import type { Surface } from './surface'
import type { WireGrid } from './wireGrid'
import { calculationIdle, calculationNetworkError, calculationRequestBody, parseCalculationResponse } from './calculation'
import type { CalculationState } from './calculation'

export function useCalculation(
  width: number | null,
  height: number | null,
  wireGrid: WireGrid,
  surface: Surface,
  quantity: string,
  accessories: string,
  dimensionError: string | null,
): CalculationState {
  const [state, setState] = useState<CalculationState>(() => calculationIdle('Bitte gültige Maße eingeben.'))

  useEffect(() => {
    if (width === null || height === null || dimensionError) {
      setState(calculationIdle(dimensionError || 'Bitte gültige Maße eingeben.'))
      return
    }
    // Keep showing the last good result/error while a new one is in flight,
    // instead of flashing "Bitte gültige Maße eingeben." on every keystroke.
    setState((previous) => (previous.calculation ? previous : calculationIdle('Kalkulation wird geladen …')))
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch('/api/calculate-price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(calculationRequestBody(width, height, wireGrid, surface, quantity, accessories)),
        signal: controller.signal,
      })
        .then(parseCalculationResponse)
        .then(setState)
        .catch((reason) => {
          if (controller.signal.aborted) return
          setState(calculationNetworkError(reason))
        })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [width, height, wireGrid, surface, quantity, accessories, dimensionError])

  return state
}
```

- [ ] **Step 6: Commit**

```bash
git add src/calculation.ts src/calculation.test.ts src/useCalculation.ts
git commit -m "$(cat <<'EOF'
Add calculation request/response helpers and useCalculation hook

Pure request-building and response-parsing logic is unit tested
directly; useCalculation is thin React wiring (debounced fetch to
/api/calculate-price) around it.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 8: Wire the calculation hook into App.tsx, drop client-side price editing

**Files:**
- Modify: `src/App.tsx`
- Delete: `src/PriceDialog.tsx`

**Interfaces:**
- Consumes: `useCalculation` (Task 7), `AuthCorner` (Task 6).
- Produces: `App.tsx` no longer imports `calculatePrice` — this is what keeps the pricing formulas out of the client bundle.

- [ ] **Step 1: Remove the price-dialog import and the now-unused pricing imports**

In `src/App.tsx`, replace:

```tsx
import { PriceDialog } from './PriceDialog'
import { calculatePrice, newPriceSettings } from './pricing'
import type { PriceCalculation } from './pricing'
```

with:

```tsx
import { AuthCorner } from './AuthCorner'
import { useCalculation } from './useCalculation'
```

- [ ] **Step 2: Replace the local price state and synchronous calculation**

Replace:

```tsx
  const [prices, setPrices] = useState(newPriceSettings)
  const [priceDialog, setPriceDialog] = useState(false)
```

with nothing (delete both lines — prices now come from `useCalculation`, and there is no more in-app price dialog).

Replace:

```tsx
  let calculation: PriceCalculation | null = null
  let calculationError = ''
  if (parsedWidth === null || parsedHeight === null || dimensionError) calculationError = dimensionError || 'Bitte gültige Maße eingeben.'
  else {
    try { calculation = calculatePrice(parsedWidth, parsedHeight, wireGrid, surface, Number(workOrderDetails.quantity), prices, workOrderDetails.accessories) }
    catch (reason) { calculationError = reason instanceof Error ? reason.message : String(reason) }
  }
```

with:

```tsx
  const { calculation, calculationError, settings: prices } = useCalculation(
    parsedWidth, parsedHeight, wireGrid, surface, workOrderDetails.quantity, workOrderDetails.accessories, dimensionError,
  )
```

(`prices` keeps its name via destructuring, so `project.prices` and the `downloadPricingPdf(...)` call below need no further changes.)

- [ ] **Step 3: Exclude prices from the unsaved-changes tracking**

`prices` now updates automatically whenever the backend responds (e.g. right after the page loads), which would otherwise mark the project "ungespeichert" even though the user changed nothing. Replace:

```tsx
  const project: ProjectData = { model, width, height, wireGrid, surface, workOrderDetails, prices }
  const snapshot = JSON.stringify(project)
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot)
  const dirty = snapshot !== savedSnapshot
```

with:

```tsx
  const project: ProjectData = { model, width, height, wireGrid, surface, workOrderDetails, prices }
  const editableFields = { model, width, height, wireGrid, surface, workOrderDetails }
  const snapshot = JSON.stringify(editableFields)
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot)
  const dirty = snapshot !== savedSnapshot
```

Then in `loadProject`, replace:

```tsx
    setSavedSnapshot(JSON.stringify(loaded))
```

with:

```tsx
    setSavedSnapshot(JSON.stringify({
      model: loaded.model, width: loaded.width, height: loaded.height,
      wireGrid: loaded.wireGrid, surface: loaded.surface, workOrderDetails: loaded.workOrderDetails,
    }))
```

`saveProject`'s `setSavedSnapshot(snapshot)` call needs no change — `snapshot` now already refers to the prices-excluding value.

- [ ] **Step 4: Stop restoring prices from opened project files**

In `loadProject`, remove the line `setPrices(loaded.prices)` and replace it with a short note, since prices are no longer client-held state:

```tsx
    // loaded.prices is kept only for file-format compatibility; calculations
    // always use the current prices from the backend, not a historical snapshot.
```

- [ ] **Step 5: Remove the "Preise konfigurieren" button and the PriceDialog render**

Delete the button:

```tsx
            <button type="button" className="export-button" onClick={() => setPriceDialog(true)}>Preise konfigurieren</button>
```

Delete the dialog render at the bottom of the component:

```tsx
      {priceDialog && <PriceDialog initial={prices} onClose={(next) => { if (next) setPrices(next); setPriceDialog(false) }} />}
```

- [ ] **Step 6: Render the auth corner in the panel footer**

Replace:

```tsx
        <div className="panel-footer"><span>LÜFTUNGSGITTERKONFIGURATOR</span><span>V 0.1</span></div>
```

with:

```tsx
        <div className="panel-footer"><span>LÜFTUNGSGITTERKONFIGURATOR</span><span>V 0.1</span></div>
        <AuthCorner />
```

- [ ] **Step 7: Delete the now-unused PriceDialog component**

```bash
git rm src/PriceDialog.tsx
```

- [ ] **Step 8: Run the full test suite and the build**

Run: `npm test && npm run build`
Expected: all tests pass; build succeeds with no unused-import errors (`noUnusedLocals`/`noUnusedParameters` would otherwise fail the build).

- [ ] **Step 9: Commit**

```bash
git add src/App.tsx
git commit -m "$(cat <<'EOF'
Move price calculation to the backend, drop client-side price editing

App.tsx no longer imports calculatePrice — the pricing formulas only
run in /api/calculate-price now. Price editing moves entirely to the
admin dashboard (next task).

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

### Task 9: Admin dashboard, routing, and the Dashboard link

**Files:**
- Create: `src/AdminDashboard.tsx`
- Modify: `src/main.tsx`
- Modify: `src/AuthCorner.tsx`
- Modify: `src/index.css`
- Modify: `README.md`

**Interfaces:**
- Consumes: `/api/admin/prices` (Task 5), `AuthCorner` (Task 6), `PRICE_GROUPS`/`newPriceSettings`/`priceSettingsError`/`PriceSettings` from `src/pricing.ts`.
- Produces: `/dashboard` page reachable from the bottom-left Dashboard link, visible only when `publicMetadata.role === "admin"`.

- [ ] **Step 1: Build the admin dashboard page**

Create `src/AdminDashboard.tsx`:

```tsx
import { useEffect, useState } from 'react'
import { Show, useAuth, useUser } from '@clerk/react'
import { AuthCorner } from './AuthCorner'
import { PRICE_GROUPS, newPriceSettings, priceSettingsError } from './pricing'
import type { PriceSettings } from './pricing'

type LoadState = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready' }

export function AdminDashboard() {
  const { user, isLoaded: userLoaded } = useUser()
  const { getToken } = useAuth()
  const [draft, setDraft] = useState<PriceSettings>(newPriceSettings)
  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [saveMessage, setSaveMessage] = useState('')
  const role = (user?.publicMetadata as Record<string, unknown> | undefined)?.role
  const isAdmin = role === 'admin'

  useEffect(() => {
    if (!userLoaded || !isAdmin) return
    let cancelled = false
    void (async () => {
      try {
        const token = await getToken()
        const response = await fetch('/api/admin/prices', { headers: { Authorization: `Bearer ${token}` } })
        const body = await response.json()
        if (cancelled) return
        if (!response.ok) { setLoad({ status: 'error', message: body.error || 'Preise konnten nicht geladen werden.' }); return }
        setDraft(body.settings)
        setLoad({ status: 'ready' })
      } catch (reason) {
        if (cancelled) return
        setLoad({ status: 'error', message: reason instanceof Error ? reason.message : String(reason) })
      }
    })()
    return () => { cancelled = true }
  }, [userLoaded, isAdmin, getToken])

  async function save() {
    const error = priceSettingsError(draft)
    if (error) { setSaveMessage(error); return }
    setSaveMessage('Speichert …')
    try {
      const token = await getToken()
      const response = await fetch('/api/admin/prices', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ settings: draft }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Speichern fehlgeschlagen.')
      setSaveMessage('Gespeichert.')
    } catch (reason) {
      setSaveMessage(reason instanceof Error ? reason.message : String(reason))
    }
  }

  return (
    <main className="app-shell admin-dashboard">
      <div className="admin-header">
        <h1>Preisverwaltung</h1>
        <a href="/">Zurück zum Konfigurator</a>
        <AuthCorner />
      </div>
      <Show when="signed-out">
        <p className="field-note">Bitte anmelden, um die Preisverwaltung zu sehen.</p>
      </Show>
      <Show when="signed-in">
        {!isAdmin && <p className="dimension-error" role="alert">Kein Zugriff: Diese Ansicht ist nur für Admins verfügbar.</p>}
        {isAdmin && load.status === 'loading' && <p role="status">Preise werden geladen …</p>}
        {isAdmin && load.status === 'error' && <p className="dimension-error" role="alert">{load.message}</p>}
        {isAdmin && load.status === 'ready' && (
          <div className="admin-form">
            {PRICE_GROUPS.map((group) => (
              <fieldset className="price-group" key={group.title}>
                <legend>{group.title}</legend>
                <div className="price-grid">
                  {group.fields.map((field) => (
                    <label className="price-field" key={field.key}>
                      <span>{field.label}</span>
                      <span className="input-with-unit">
                        <input inputMode="decimal" maxLength={40} value={draft[field.key]} onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })} />
                        <span>{field.unit}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
            ))}
            {saveMessage && <p className="price-message" role="status">{saveMessage}</p>}
            <button type="button" className="export-button primary-action" onClick={() => void save()}>Speichern</button>
          </div>
        )}
      </Show>
    </main>
  )
}
```

- [ ] **Step 2: Add the path-based switch in main.tsx**

Edit `src/main.tsx`:

```tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import { ClerkProvider } from '@clerk/react'
import App from './App'
import { AdminDashboard } from './AdminDashboard'
import './index.css'

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
if (!PUBLISHABLE_KEY) throw new Error('VITE_CLERK_PUBLISHABLE_KEY fehlt in der .env-Datei.')

const page = window.location.pathname === '/dashboard' ? <AdminDashboard /> : <App />

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ClerkProvider publishableKey={PUBLISHABLE_KEY} afterSignOutUrl="/">
      {page}
    </ClerkProvider>
  </React.StrictMode>,
)
```

- [ ] **Step 3: Add the admin-only Dashboard link to the auth corner**

Edit `src/AuthCorner.tsx`:

```tsx
import { Show, SignInButton, UserButton, useUser } from '@clerk/react'

export function AuthCorner() {
  const { user } = useUser()
  const role = (user?.publicMetadata as Record<string, unknown> | undefined)?.role
  const isAdmin = role === 'admin'
  return (
    <div className="auth-corner">
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button type="button" className="export-button">Anmelden</button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <UserButton />
        {isAdmin && <a className="export-button" href="/dashboard">Dashboard</a>}
      </Show>
    </div>
  )
}
```

- [ ] **Step 4: Style the dashboard**

Edit `src/index.css`, append at the end of the file:

```css
.admin-dashboard { display: block; height: 100vh; height: 100dvh; overflow-y: auto; padding: 26px 32px; background: var(--white); }
.admin-header { display: flex; align-items: center; gap: 18px; margin-bottom: 20px; }
.admin-header h1 { margin: 0; font-size: 18px; color: var(--blue-dark); }
.admin-header a { color: var(--blue-dark); font-size: 11px; }
.admin-form { display: grid; gap: 14px; max-width: 760px; }
.admin-form .primary-action { border-color: var(--blue); background: var(--blue); color: var(--white); width: auto; padding: 8px 18px; }
```

- [ ] **Step 5: Document the new setup in README.md**

Edit `README.md`'s "## Entwicklung" section, replacing:

```md
## Entwicklung

Node.js und npm werden benötigt:

```sh
npm install
npm run dev
```

Mit `npm test` werden die Tests ausgeführt; `npm run build` erstellt den Produktions-Build. Die Gestaltung orientiert sich an [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).
```

with:

```md
## Entwicklung

Node.js und npm werden benötigt:

```sh
npm install
cp .env.example .env   # Clerk- und Supabase-Werte eintragen
npm run dev
```

`npm run dev` startet nur das Vite-Frontend; `/api/*` ist dabei nicht erreichbar. Für die vollständige App inklusive Backend lokal `vercel dev` verwenden (benötigt die Vercel CLI und die Werte aus `.env`).

Mit `npm test` werden die Tests ausgeführt; `npm run build` erstellt den Produktions-Build. Die Gestaltung orientiert sich an [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md).

Preise werden in Supabase gespeichert und nur von Nutzern mit `publicMetadata.role === "admin"` (Clerk) über `/dashboard` gepflegt; die Migration dafür liegt in `supabase/migrations/0001_price_settings.sql`.
```

- [ ] **Step 6: Run the full test suite and the build**

Run: `npm test && npm run build`
Expected: all tests pass; build succeeds.

- [ ] **Step 7: Commit**

```bash
git add src/AdminDashboard.tsx src/main.tsx src/AuthCorner.tsx src/index.css README.md
git commit -m "$(cat <<'EOF'
Add admin dashboard at /dashboard with bottom-left Dashboard link

Visible only to Clerk users with publicMetadata.role === "admin";
lets admins edit the Supabase-stored prices that
/api/calculate-price and /api/admin/prices use.

Co-Authored-By: Claude Sonnet 5 <noreply@anthropic.com>
EOF
)"
```

---

## Manual steps outside this plan (not automatable by an engineer running these tasks alone)

- Create the new Supabase project, run `supabase/migrations/0001_price_settings.sql` in its SQL editor, and set `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` in Vercel's project environment variables.
- Set `VITE_CLERK_PUBLISHABLE_KEY`/`CLERK_SECRET_KEY` in Vercel's project environment variables, reusing the existing production Clerk instance.
- In the Clerk Dashboard, set `publicMetadata: { "role": "admin" }` on whichever users should see the Dashboard button.
- Connect the Vercel project to this GitHub repo and remove/disable GitHub Pages for it in the repo settings.

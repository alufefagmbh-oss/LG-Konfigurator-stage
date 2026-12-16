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

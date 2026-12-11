import { useEffect, useRef, useState } from 'react'
import { canPickOpen, isCancelled, openJson, readJsonFile, saveJson } from './fileActions'
import { PRICE_GROUPS, priceSettingsError } from './pricing'
import type { PriceSettings } from './pricing'
import { parsePriceFile, priceFile } from './projectFile'

export function PriceDialog({ initial, onClose }: { initial: PriceSettings; onClose: (value: PriceSettings | null) => void }) {
  const [draft, setDraft] = useState(initial)
  const [message, setMessage] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const changed = JSON.stringify(draft) !== JSON.stringify(initial)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (changed) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])
  const load = (text: string) => {
    setDraft(parsePriceFile(text))
    setMessage('Preiskonfiguration geladen. Mit „Übernehmen“ wird sie im Projekt verwendet.')
  }
  const fail = (reason: unknown) => {
    if (!isCancelled(reason)) setMessage(`Datei konnte nicht verarbeitet werden: ${reason instanceof Error ? reason.message : String(reason)}`)
  }
  const mayReplace = () => !changed || window.confirm('Die nicht übernommenen Preise ersetzen?')
  const dismiss = () => { if (!changed || window.confirm('Die nicht übernommenen Preise verwerfen?')) onClose(null) }
  return <dialog ref={dialog} className="price-dialog" aria-labelledby="price-dialog-title" onCancel={(event) => { event.preventDefault(); dismiss() }}>
    <div className="price-dialog-header">
      <div><h2 id="price-dialog-title">Preiskonfiguration</h2><p>Preise und Zuschläge für die Kalkulation</p></div>
      <button type="button" className="dialog-close" aria-label="Schließen" onClick={dismiss}>×</button>
    </div>
    <div className="price-dialog-body">
      <p className="field-note">Preise netto und ohne Tausendertrennzeichen eingeben; Komma oder Punkt als Dezimaltrennzeichen. Für kostenlose Positionen ausdrücklich 0 eintragen; leere Felder gelten als nicht kalkuliert.</p>
      {PRICE_GROUPS.map((group) => <fieldset className="price-group" key={group.title}>
        <legend>{group.title}</legend>
        <div className="price-grid">
          {group.fields.map((field) => <label className="price-field" key={field.key}>
            <span>{field.label}</span>
            <span className="input-with-unit"><input inputMode="decimal" maxLength={40} value={draft[field.key]} onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })} /><span>{field.unit}</span></span>
          </label>)}
        </div>
      </fieldset>)}
      <p className="field-note">Pulverbeschichtung: Oberfläche des umschließenden Quaders des montierten Gitters. Eloxal und freie Oberflächen sind nicht als Beschichtungskosten enthalten.</p>
      {message && <p className="price-message" role="status">{message}</p>}
    </div>
    <div className="price-dialog-actions">
      <button type="button" onClick={async () => {
        if (!mayReplace()) return
        if (!canPickOpen()) { input.current?.click(); return }
        try { load((await openJson()).text) } catch (reason) { fail(reason) }
      }}>Preise öffnen</button>
      <input ref={input} hidden type="file" accept=".json,application/json" onChange={async (event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (!file) return
        try { load(await readJsonFile(file)) } catch (reason) { fail(reason) }
      }} />
      <button type="button" onClick={async () => {
        try { await saveJson(priceFile(draft), 'lueftungsgitter-preise.json', null); setMessage('Preiskonfiguration gespeichert bzw. heruntergeladen.') } catch (reason) { fail(reason) }
      }}>Preise speichern unter</button>
      <button type="button" onClick={dismiss}>Abbrechen</button>
      <button type="button" className="primary-action" onClick={() => {
        const error = priceSettingsError(draft)
        if (error) setMessage(error)
        else onClose(draft)
      }}>Übernehmen</button>
    </div>
  </dialog>
}

import { useState } from 'react'
import { ANODIZED_OPTIONS, POWDER_COLORS, SURFACE_KINDS } from './surface'
import type { AnodizedCode, Surface, SurfaceKind } from './surface'

export function SurfaceSelector({ surface, onChange }: { surface: Surface; onChange: (surface: Surface) => void }) {
  const [query, setQuery] = useState('')
  const colors = POWDER_COLORS.filter((color) => `${color.name} - ${color.gloss}`.toLocaleLowerCase('de-DE').includes(query.trim().toLocaleLowerCase('de-DE')))
  return <>
    <fieldset className="wire-grid-field">
      <legend>Oberfläche</legend>
      <div className="segmented-control surface-control">
        {(Object.keys(SURFACE_KINDS) as SurfaceKind[]).map((kind) => (
          <label key={kind}>
            <input type="radio" name="oberflaeche" value={kind} checked={surface.kind === kind} onChange={() => onChange({ ...surface, kind })} />
            <span>{SURFACE_KINDS[kind]}</span>
          </label>
        ))}
      </div>
    </fieldset>
    {surface.kind === 'anodized' && <>
      <label className="surface-label">Eloxal
        <select value={surface.anodized} onChange={(event) => onChange({ ...surface, anodized: event.target.value as AnodizedCode })}>
          {(Object.keys(ANODIZED_OPTIONS) as AnodizedCode[]).map((code) => <option key={code} value={code}>{code} – {ANODIZED_OPTIONS[code]}</option>)}
        </select>
      </label>
      <p className="field-note">Die Farbdarstellung von Eloxal ist eine Näherung.</p>
    </>}
    {surface.kind === 'powder' && <>
      <label className="surface-label">Farbe suchen
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Farbbezeichnung oder Glanzgrad" />
      </label>
      <fieldset className="powder-field">
        <legend>Pulverfarbe</legend>
        <div className="powder-list">
          {colors.map((color) => <label key={`${color.name}-${color.gloss}`}>
            <input type="radio" name="pulverfarbe" checked={surface.powder === color} onChange={() => onChange({ ...surface, powder: color })} />
            <span className="powder-label">{color.name} - {color.gloss}</span>
            <span className="powder-swatch" style={{ backgroundColor: color.color }} aria-hidden="true" />
          </label>)}
          {colors.length === 0 && <p className="field-note">Keine Farben gefunden.</p>}
        </div>
      </fieldset>
      <p className="field-note">Ausgewählt: {surface.powder.name} - {surface.powder.gloss}. Die Vorschaufarbe ist eine Näherung.</p>
    </>}
    {surface.kind === 'custom' && <>
      <label className="surface-label">Oberflächenangabe
        <input type="text" value={surface.custom} onChange={(event) => onChange({ ...surface, custom: event.target.value })} />
      </label>
      <p className="field-note">Die Vorschau bleibt bei einer freien Eingabe silber.</p>
    </>}
  </>
}

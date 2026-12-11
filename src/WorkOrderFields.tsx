import { COATER_OPTIONS, SHIPPING_OPTIONS } from './workOrderData'
import type { Coater, Shipping, WorkOrderDetails } from './workOrderData'

export function WorkOrderFields({ details, onChange, error }: {
  details: WorkOrderDetails
  onChange: (details: WorkOrderDetails) => void
  error: string | null
}) {
  const textFields = [
    ['project', 'Projekt'], ['offer', 'Angebotsnummer'], ['editor', 'Bearbeiter'],
    ['accessories', 'Zubehör'], ['position', 'Position'],
    ['productionTime', 'Fertigungszeit gesamt'],
  ] as const
  const textField = ([key, label]: typeof textFields[number]) => <label className="surface-label" key={key}>{label}
    <input type="text" maxLength={80} value={details[key]} onChange={(event) => onChange({ ...details, [key]: event.target.value })} />
  </label>
  return <div className="work-order-fields">
    <label className="surface-label">Datum und Uhrzeit
      <input type="datetime-local" value={details.dateTime} onChange={(event) => onChange({ ...details, dateTime: event.target.value })} />
    </label>
    {textFields.slice(0, 3).map(textField)}
    <label className="surface-label">Beschichter
      <select value={details.coater} onChange={(event) => {
        const value = event.target.value
        if (Object.hasOwn(COATER_OPTIONS, value)) onChange({ ...details, coater: value as Coater })
      }}>
        {(Object.keys(COATER_OPTIONS) as Coater[]).map((value) => <option key={value} value={value}>{COATER_OPTIONS[value]}</option>)}
      </select>
    </label>
    {details.coater === 'other' && <label className="surface-label">Beschichter – freie Eingabe
      <input type="text" maxLength={80} value={details.otherCoater} onChange={(event) => onChange({ ...details, otherCoater: event.target.value })} />
    </label>}
    {textFields.slice(3).map(textField)}
    <label className="surface-label">Stückzahl
      <input type="number" min="1" step="1" value={details.quantity} onChange={(event) => onChange({ ...details, quantity: event.target.value })} aria-invalid={!!error && (error.includes('Stückzahl'))} />
    </label>
    <label className="surface-label">Versandart
      <select value={details.shipping} onChange={(event) => {
        const value = event.target.value
        if (Object.hasOwn(SHIPPING_OPTIONS, value)) onChange({ ...details, shipping: value as Shipping })
      }}>
        {(Object.keys(SHIPPING_OPTIONS) as Shipping[]).map((value) => <option key={value} value={value}>{SHIPPING_OPTIONS[value]}</option>)}
      </select>
    </label>
    {details.shipping === 'other' && <label className="surface-label">Andere Versandart
      <input type="text" maxLength={80} value={details.otherShipping} onChange={(event) => onChange({ ...details, otherShipping: event.target.value })} />
    </label>}
    {error && <p className="dimension-error" role="alert">{error}</p>}
  </div>
}

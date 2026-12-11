import { useEffect, useId, useRef, useState } from 'react'
import { FrameViewer } from './FrameViewer'
import type { FrameViewerHandle } from './FrameViewer'
import type { ViewRequest } from './cameraView'
import { formatDimension, parseDimension } from './dimensions'
import { downloadFilename } from './downloadFilename'
import { dimensionWarning, frameError, MAX_GRID_DIMENSION, MIN_FRAME_DIMENSION } from './frame'
import { downloadWorkOrder } from './workOrder'
import { WIRE_GRIDS } from './wireGrid'
import type { WireGrid } from './wireGrid'
import { SurfaceSelector } from './SurfaceSelector'
import { POWDER_COLORS, surfaceColor } from './surface'
import type { Surface } from './surface'
import { WorkOrderFields } from './WorkOrderFields'
import { newWorkOrderDetails, workOrderDetailsError } from './workOrderData'
import { canPickOpen, isCancelled, openJson, readJsonFile, saveJson } from './fileActions'
import { PriceDialog } from './PriceDialog'
import { calculatePrice, newPriceSettings } from './pricing'
import type { PriceCalculation } from './pricing'
import { downloadPricingPdf } from './pricingPdf'
import { parseProjectFile, projectFile } from './projectFile'
import type { ProjectData } from './projectFile'

type WorkerMessage =
  | { type: 'status'; message: string }
  | { type: 'error'; message: string }
  | { type: 'step'; bytes: Uint8Array<ArrayBuffer>; splitHolders: boolean }
  | { type: 'dxf'; bytes: Uint8Array<ArrayBuffer> }

function DimensionField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const errorId = useId()
  const warningId = useId()
  const dimension = parseDimension(value)
  const invalid = dimension === null || dimension < MIN_FRAME_DIMENSION || dimension > MAX_GRID_DIMENSION
  const warning = dimension === null ? '' : dimensionWarning(dimension)
  const description = [invalid ? errorId : '', warning ? warningId : ''].filter(Boolean).join(' ') || undefined
  return (
    <div>
      <label className="field-label">
        <span>{label}</span>
        <span className="input-with-unit">
          <input type="number" min={MIN_FRAME_DIMENSION} max={MAX_GRID_DIMENSION} step="any" value={value} onChange={(event) => onChange(event.target.value)} aria-invalid={invalid} aria-describedby={description} />
          <span>mm</span>
        </span>
      </label>
      {invalid && <p className="dimension-error" id={errorId}>{dimension !== null && dimension > MAX_GRID_DIMENSION ? 'Das Maß überschreitet die maximale Profillänge.' : `Bitte mindestens ${MIN_FRAME_DIMENSION} mm eingeben.`}</p>}
      {warning && <p className="dimension-warning" id={warningId}>{warning}</p>}
    </div>
  )
}

export default function App() {
  const [height, setHeight] = useState('1000')
  const [width, setWidth] = useState('1000')
  const [previewDimensions, setPreviewDimensions] = useState({ width: 1000, height: 1000 })
  const [viewRequest, setViewRequest] = useState<ViewRequest | null>(null)
  const [model, setModel] = useState('Renson LG 411')
  const [wireGrid, setWireGrid] = useState<WireGrid>('none')
  const [surface, setSurface] = useState<Surface>({ kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' })
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [exporting, setExporting] = useState<'step' | 'dxf' | null>(null)
  const [creatingWorkOrder, setCreatingWorkOrder] = useState(false)
  const [workOrderDetails, setWorkOrderDetails] = useState(newWorkOrderDetails)
  const [prices, setPrices] = useState(newPriceSettings)
  const [priceDialog, setPriceDialog] = useState(false)
  const [projectMessage, setProjectMessage] = useState('')
  const projectHandle = useRef<FileSystemFileHandle | null>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const [download, setDownload] = useState<string | null>(null)
  const [dxfDownload, setDxfDownload] = useState<string | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const viewerRef = useRef<FrameViewerHandle | null>(null)
  const parsedHeight = parseDimension(height)
  const parsedWidth = parseDimension(width)
  const dimensionError = parsedWidth !== null && parsedHeight !== null ? frameError(parsedWidth, parsedHeight) : null
  const workOrderError = parsedHeight !== null && parsedWidth !== null && !dimensionError ? workOrderDetailsError(workOrderDetails, parsedHeight, parsedWidth, wireGrid) : null
  const project: ProjectData = { model, width, height, wireGrid, surface, workOrderDetails, prices }
  const snapshot = JSON.stringify(project)
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot)
  const dirty = snapshot !== savedSnapshot
  let calculation: PriceCalculation | null = null
  let calculationError = ''
  if (parsedWidth === null || parsedHeight === null || dimensionError) calculationError = dimensionError || 'Bitte gültige Maße eingeben.'
  else {
    try { calculation = calculatePrice(parsedWidth, parsedHeight, wireGrid, surface, Number(workOrderDetails.quantity), prices, workOrderDetails.accessories) }
    catch (reason) { calculationError = reason instanceof Error ? reason.message : String(reason) }
  }

  useEffect(() => () => { workerRef.current?.terminate() }, [])
  useEffect(() => () => { if (download) URL.revokeObjectURL(download) }, [download])
  useEffect(() => () => { if (dxfDownload) URL.revokeObjectURL(dxfDownload) }, [dxfDownload])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function projectFailure(reason: unknown) {
    if (!isCancelled(reason)) setProjectMessage(`Projektdatei: ${reason instanceof Error ? reason.message : String(reason)}`)
  }

  function loadProject(content: string, handle: FileSystemFileHandle | null) {
    const loaded = parseProjectFile(content)
    invalidateExport('Projektwechsel')
    setModel(loaded.model)
    setWidth(loaded.width)
    setHeight(loaded.height)
    setWireGrid(loaded.wireGrid)
    setSurface(loaded.surface)
    setWorkOrderDetails(loaded.workOrderDetails)
    setPrices(loaded.prices)
    const nextWidth = parseDimension(loaded.width)
    const nextHeight = parseDimension(loaded.height)
    if (nextWidth !== null && nextHeight !== null && !frameError(nextWidth, nextHeight)) setPreviewDimensions({ width: nextWidth, height: nextHeight })
    projectHandle.current = handle
    setSavedSnapshot(JSON.stringify(loaded))
    setProjectMessage('Projekt geöffnet.')
  }

  async function saveProject(asNew: boolean) {
    try {
      const content = projectFile(project)
      const name = `${workOrderDetails.project.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'lueftungsgitter-projekt'}.json`
      projectHandle.current = await saveJson(content, name, asNew ? null : projectHandle.current)
      setSavedSnapshot(snapshot)
      setProjectMessage(projectHandle.current ? 'Projekt gespeichert.' : 'Projektdatei heruntergeladen. Erneutes Speichern erstellt einen neuen Download.')
    } catch (reason) { projectFailure(reason) }
  }

  async function openProject() {
    if (dirty && !window.confirm('Ungespeicherte Änderungen verwerfen und ein anderes Projekt öffnen?')) return
    if (!canPickOpen()) { projectInput.current?.click(); return }
    try {
      const file = await openJson()
      loadProject(file.text, file.handle)
    } catch (reason) { projectFailure(reason) }
  }

  function invalidateExport(reason: string) {
    const wasExporting = workerRef.current !== null
    workerRef.current?.terminate()
    workerRef.current = null
    setExporting(null)
    setDownload(null)
    setDxfDownload(null)
    setError('')
    setStatus(wasExporting ? `CAD-Export wegen ${reason} abgebrochen.` : '')
  }

  function changeDimension(field: 'width' | 'height', value: string) {
    invalidateExport('Maßänderung')
    if (field === 'width') setWidth(value)
    else setHeight(value)
    const nextWidth = parseDimension(field === 'width' ? value : width)
    const nextHeight = parseDimension(field === 'height' ? value : height)
    if (nextWidth !== null && nextHeight !== null && !frameError(nextWidth, nextHeight)) {
      setPreviewDimensions({ width: nextWidth, height: nextHeight })
    }
  }

  function startExport(format: 'step' | 'dxf') {
    if (parsedWidth === null || parsedHeight === null || dimensionError || workerRef.current) return
    if (format === 'step') setDownload(null)
    else setDxfDownload(null)
    setError('')
    setStatus('CAD-Export wird vorbereitet …')
    setExporting(format)
    let worker: Worker
    try {
      worker = new Worker(new URL('./frameWorker.ts', import.meta.url), { type: 'module' })
    } catch (reason) {
      setError(`Der CAD-Export konnte nicht gestartet werden: ${reason instanceof Error ? reason.message : String(reason)}`)
      setStatus('')
      setExporting(null)
      return
    }
    workerRef.current = worker
    const finish = () => {
      worker.terminate()
      if (workerRef.current === worker) workerRef.current = null
      setExporting(null)
    }
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data
      if (message.type === 'status') setStatus(message.message)
      else if (message.type === 'error') {
        setError(message.message)
        setStatus('')
        finish()
      } else if (message.type === 'step') {
        setDownload(URL.createObjectURL(new Blob([message.bytes], { type: 'application/step' })))
        setStatus(message.splitHolders ? 'Achtung: Durch den Zuschnitt entstehen am untersten Halter mehrere getrennte Teilstücke.' : '')
        finish()
      } else {
        setDxfDownload(URL.createObjectURL(new Blob([message.bytes], { type: 'application/dxf' })))
        setStatus('')
        finish()
      }
    }
    worker.onerror = (event) => {
      setError(`Die Rahmenberechnung ist fehlgeschlagen: ${event.message}`)
      setStatus('')
      finish()
    }
    worker.onmessageerror = () => {
      setError('Die Antwort des CAD-Exports konnte nicht gelesen werden.')
      setStatus('')
      finish()
    }
    worker.postMessage({ width: parsedWidth, height: parsedHeight, wireGrid, color: surfaceColor(surface), format })
  }

  return (
    <main className="app-shell">
      <aside className="config-panel" aria-label="Konfiguration">
        <div className="panel-brand"><img src={`${import.meta.env.BASE_URL}lueftungsgitter-logo.jpg`} alt="ALUFEFA Lüftungsgitter" /></div>
        <details className="config-section" name="konfiguration">
          <summary className="section-heading"><span className="section-index">01</span><h2>Modell</h2></summary>
          <label className="field-label"><span>Modell</span>
            <select value={model} onChange={(event) => setModel(event.target.value)}><option value="Renson LG 411">Renson LG 411</option></select>
          </label>
        </details>
        <details className="config-section" name="konfiguration" open>
          <summary className="section-heading"><span className="section-index">02</span><h2>Maße</h2></summary>
          <div className="field-stack">
            <DimensionField label="Breite" value={width} onChange={(value) => changeDimension('width', value)} />
            <DimensionField label="Höhe" value={height} onChange={(value) => changeDimension('height', value)} />
          </div>
          {dimensionError && <p className="dimension-error" role="alert">{dimensionError}</p>}
          <p className="field-note">Gittermaß in mm. Maximal 6.000 mm Profillänge inklusive Gehrung; die voreingestellten Maße sind Beispielwerte.</p>
        </details>
        <details className="config-section" name="konfiguration">
          <summary className="section-heading"><span className="section-index">03</span><h2>Drahtgitter</h2></summary>
          <fieldset className="wire-grid-field">
            <legend>Drahtgitter</legend>
            <div className="segmented-control">
              {(['none', 'isg', 'vsg'] as const).map((value) => (
                <label key={value}>
                  <input type="radio" name="drahtgitter" value={value} checked={wireGrid === value} onChange={() => {
                    if (value !== wireGrid) {
                      invalidateExport('Änderung des Drahtgitters')
                      setWireGrid(value)
                    }
                  }} />
                  <span>{WIRE_GRIDS[value].label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="field-note">ISG: Insektenschutz, 1,2 × 1,2 mm. VSG: Vogelschutz, 6 × 6 mm. Lichte Maschenweite; Draht 0,5 mm.</p>
        </details>
        <details className="config-section" name="konfiguration">
          <summary className="section-heading"><span className="section-index">04</span><h2>Oberfläche</h2></summary>
          <SurfaceSelector surface={surface} onChange={(next) => {
            if (surfaceColor(surface) !== surfaceColor(next)) invalidateExport('Änderung der Oberflächenfarbe')
            setSurface(next)
          }} />
        </details>
        <details className="config-section" name="konfiguration">
          <summary className="section-heading"><span className="section-index">05</span><h2>Werkauftrag</h2></summary>
          <WorkOrderFields details={workOrderDetails} onChange={setWorkOrderDetails} error={workOrderError} />
          <p className="field-note">Die Fertigungszeit wird als Gesamtzeit eingegeben; die Stückzahl berechnet die Gesamtmengen.</p>
        </details>
        <details className="config-section" name="konfiguration">
          <summary className="section-heading"><span className="section-index">06</span><h2>Kalkulation</h2></summary>
          <div className="field-stack calculation-fields">
            <button type="button" className="export-button" onClick={() => setPriceDialog(true)}>Preise konfigurieren</button>
            {calculation ? <div className="calculation-summary">
              <span>Selbstkosten <strong>{calculation.subtotal.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}</strong></span>
              <span>Verkauf netto <strong>{calculation.net.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}</strong></span>
              <span>Verkauf brutto <strong>{calculation.gross.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}</strong></span>
            </div> : <p className="dimension-error" role="status">{calculationError}</p>}
            <button type="button" className="export-button" disabled={!calculation} onClick={() => {
              if (!calculation || parsedWidth === null || parsedHeight === null) return
              try {
                if (!viewerRef.current) throw new Error('Die 3D-Vorschau ist noch nicht bereit.')
                downloadPricingPdf(parsedWidth, parsedHeight, wireGrid, surface, workOrderDetails, viewerRef.current.captureFrontView(), calculation, prices)
                setError('')
              } catch (reason) { setError(`Die Kalkulation konnte nicht erstellt werden: ${reason instanceof Error ? reason.message : String(reason)}`) }
            }}>Kalkulation als PDF</button>
          </div>
          <p className="field-note">Stückzahl aus dem Werkauftrag. Beschichtung nur bei Pulverbeschichtung; Eloxal und freie Oberflächen sind nicht enthalten.</p>
        </details>
        <details className="config-section" name="konfiguration">
          <summary className="section-heading"><span className="section-index">07</span><h2>Export</h2></summary>
          <div className="field-stack">
            <button type="button" className="export-button" disabled={parsedWidth === null || parsedHeight === null || !!dimensionError || !!exporting} onClick={() => startExport('step')}>{exporting === 'step' ? 'STEP wird generiert …' : 'STEP generieren'}</button>
            {download && <a className="export-link" href={download} download={downloadFilename('lueftungsgitter-lg411', 'step')} onClick={(event) => {
              event.currentTarget.download = downloadFilename('lueftungsgitter-lg411', 'step')
            }}>STEP-Datei herunterladen</a>}
            <button type="button" className="export-button" disabled={parsedWidth === null || parsedHeight === null || !!dimensionError || !!exporting} onClick={() => startExport('dxf')}>{exporting === 'dxf' ? 'DXF wird generiert …' : 'DXF-Ansicht und Schnitte generieren'}</button>
            {dxfDownload && <a className="export-link" href={dxfDownload} download={downloadFilename('lueftungsgitter-ansicht-schnitte', 'dxf')} onClick={(event) => {
              event.currentTarget.download = downloadFilename('lueftungsgitter-ansicht-schnitte', 'dxf')
            }}>DXF-Datei herunterladen</a>}
            <button type="button" className="export-button" disabled={parsedWidth === null || parsedHeight === null || !!dimensionError || !!workOrderError || creatingWorkOrder} onClick={async () => {
              if (parsedWidth !== null && parsedHeight !== null) {
                setCreatingWorkOrder(true)
                try {
                  if (!viewerRef.current) throw new Error('Die 3D-Vorschau ist noch nicht bereit.')
                  const image = viewerRef.current.captureFrontView()
                  await downloadWorkOrder(parsedWidth, parsedHeight, wireGrid, surface, image, workOrderDetails)
                  setError('')
                } catch (reason) {
                  setError(`Der Werkauftrag konnte nicht erstellt werden: ${reason instanceof Error ? reason.message : String(reason)}`)
                } finally {
                  setCreatingWorkOrder(false)
                }
              }
            }}>{creatingWorkOrder ? 'Werkauftrag wird erstellt …' : 'Vorläufigen Werkauftrag herunterladen'}</button>
          </div>
          {workOrderError && <p className="dimension-error" role="alert">{workOrderError}</p>}
          <p className="field-note">Der Werkauftrag ist noch nicht zur Fertigung freigegeben. Bei großen Höhen kann die CAD-Berechnung mehrere Minuten dauern.</p>
        </details>
        <div className="panel-footer"><span>LÜFTUNGSGITTERKONFIGURATOR</span><span>V 0.1</span></div>
      </aside>
      <section className="workspace">
        <header className="workspace-header">
          <label className="project-name"><span>Projekt</span><input aria-label="Projektname" maxLength={80} value={workOrderDetails.project} placeholder="Unbenanntes Projekt" onChange={(event) => setWorkOrderDetails({ ...workOrderDetails, project: event.target.value })} /></label>
          {dirty && <span className="project-dirty">Ungespeichert</span>}
          <div className="project-actions">
            <button type="button" onClick={() => void openProject()}>Öffnen</button>
            <button type="button" onClick={() => void saveProject(false)}>Speichern</button>
            <button type="button" onClick={() => void saveProject(true)}>Speichern unter</button>
          </div>
          <input ref={projectInput} type="file" hidden accept=".json,application/json" onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            try { loadProject(await readJsonFile(file), null) } catch (reason) { projectFailure(reason) }
          }} />
        </header>
        <div className="workspace-content">
          <div className="view-title-row">
            <h1>Lüftungsgitter</h1>
            <div className="view-size" aria-live="polite">
              {parsedWidth === null || parsedHeight === null ? '–' : `${formatDimension(parsedWidth)} × ${formatDimension(parsedHeight)} mm`}
              <small> &nbsp; B × H</small>
            </div>
          </div>
          <div className="viewer-shell" aria-label="Vorschau">
            <div className={`canvas-frame${parsedWidth === null || parsedHeight === null || dimensionError ? ' canvas-hidden' : ''}`} aria-hidden={parsedWidth === null || parsedHeight === null || !!dimensionError}>
              <FrameViewer width={previewDimensions.width} height={previewDimensions.height} viewRequest={viewRequest} wireGrid={wireGrid} color={surfaceColor(surface)} captureRef={viewerRef} />
            </div>
            {(parsedWidth === null || parsedHeight === null || dimensionError) && <div className="viewer-placeholder"><strong>{model}</strong><span>{dimensionError || 'Bitte gültige Maße eingeben.'}</span></div>}
            <div className="viewer-controls" aria-label="Ansicht auswählen">
              <button type="button" disabled={parsedWidth === null || parsedHeight === null || !!dimensionError} onClick={() => setViewRequest({ side: 'front' })}>Vorne</button>
              <button type="button" disabled={parsedWidth === null || parsedHeight === null || !!dimensionError} onClick={() => setViewRequest({ side: 'back' })}>Hinten</button>
            </div>
            {(status || error) && <div className="viewer-message" role={error ? 'alert' : 'status'}>{error || status}</div>}
            {projectMessage && <div className="project-message" role="status">{projectMessage}<button type="button" aria-label="Meldung schließen" onClick={() => setProjectMessage('')}>×</button></div>}
            <div className="viewer-caption"><span>RAHMENVORSCHAU · DREHEN UND ZOOMEN</span><span>{model}</span></div>
          </div>
        </div>
      </section>
      {priceDialog && <PriceDialog initial={prices} onClose={(next) => { if (next) setPrices(next); setPriceDialog(false) }} />}
    </main>
  )
}

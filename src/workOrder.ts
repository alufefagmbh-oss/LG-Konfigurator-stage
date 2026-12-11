import { jsPDF } from 'jspdf'
import regularFontUrl from './assets/fonts/RobotoCondensed-Regular.ttf?url'
import boldFontUrl from './assets/fonts/RobotoCondensed-Bold.ttf?url'
import weissLogoUrl from './assets/shipping/gebrueder-weiss.png?url'
import auerLogoUrl from './assets/shipping/auer.png?url'
import parcelLogoUrl from './assets/shipping/paketdienst.png?url'
import mkwLogoUrl from './assets/coating/mkw.png?url'
import agruLogoUrl from './assets/coating/agru.png?url'
import { downloadFilename } from './downloadFilename'
import { FRAME_INNER_INSET, GRID_LINE, MITER_ALLOWANCE, PROFILE_MAX_Y } from './frame'
import { slatLength } from './slat'
import { FRONT_VIEW_MARGIN } from './frontViewCapture'
import { SURFACE_KINDS, surfaceColor, surfaceLabel } from './surface'
import type { Surface, SurfaceKind } from './surface'
import { WIRE_GRIDS, WIRE_INSET, wireLayout } from './wireGrid'
import type { WireGrid } from './wireGrid'
import { COATER_OPTIONS, SHIPPING_OPTIONS, workOrderCuts, workOrderDetailsError } from './workOrderData'
import type { Coater, Shipping, WorkOrderDetails } from './workOrderData'

const number = (value: number) => value.toLocaleString('de-DE', { useGrouping: false, minimumFractionDigits: 1, maximumFractionDigits: 1 })
const selectedFill = '#d9e7f7'
const choiceBorder = '#d5d5d5'
const overviewShiftY = 8

async function loadAsset(url: string, label: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${label} konnte nicht geladen werden (HTTP ${response.status}).`)
  return new Uint8Array(await response.arrayBuffer())
}

function fontBinary(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  }
  return binary
}

function drawFrontView(pdf: jsPDF, width: number, height: number, image: string) {
  const outsideWidth = width + MITER_ALLOWANCE
  const outsideHeight = height + MITER_ALLOWANCE
  const scale = Math.min(87 / outsideWidth, 88 / outsideHeight)
  const w = outsideWidth * scale
  const h = outsideHeight * scale
  const x = 15 + (87 - w) / 2
  const y = 55 - overviewShiftY + (88 - h) / 2
  const outerInset = PROFILE_MAX_Y - GRID_LINE
  const inner = (outerInset + FRAME_INNER_INSET) * scale
  const gridInset = outerInset * scale
  const right = x + w
  const bottom = y + h

  pdf.addImage(image, 'PNG', x - w * FRONT_VIEW_MARGIN, y - h * FRONT_VIEW_MARGIN, w * (1 + 2 * FRONT_VIEW_MARGIN), h * (1 + 2 * FRONT_VIEW_MARGIN), undefined, 'FAST')

  pdf.setDrawColor(80)
  pdf.setFillColor(80, 80, 80)
  pdf.setLineWidth(0.2)
  pdf.setTextColor(38)
  pdf.setFontSize(7)
  const horizontal = (left: number, end: number, lineY: number, label: string) => {
    pdf.line(left, bottom + 1, left, lineY + 1)
    pdf.line(end, bottom + 1, end, lineY + 1)
    pdf.line(left, lineY, end, lineY)
    if (end - left > 4) {
      pdf.triangle(left, lineY, left + 2, lineY - 0.6, left + 2, lineY + 0.6, 'F')
      pdf.triangle(end, lineY, end - 2, lineY - 0.6, end - 2, lineY + 0.6, 'F')
    }
    pdf.text(label, (left + end) / 2, lineY - 0.8, { align: 'center' })
  }
  horizontal(x + inner, right - inner, 151 - overviewShiftY, `Lamellenlänge ${number(slatLength(width))}`)
  horizontal(x + gridInset, right - gridInset, 158 - overviewShiftY, `Gittermaß ${number(width)}`)
  horizontal(x, right, 165 - overviewShiftY, `Rahmenmaß ${number(outsideWidth)}`)
  const vertical = (top: number, end: number, lineX: number, label: string) => {
    pdf.line(right + 1, top, lineX + 1, top)
    pdf.line(right + 1, end, lineX + 1, end)
    pdf.line(lineX, top, lineX, end)
    if (end - top > 4) {
      pdf.triangle(lineX, top, lineX - 0.6, top + 2, lineX + 0.6, top + 2, 'F')
      pdf.triangle(lineX, end, lineX - 0.6, end - 2, lineX + 0.6, end - 2, 'F')
    }
    pdf.text(label, lineX - 1, (top + end + pdf.getTextWidth(label)) / 2, { angle: 90 })
  }
  vertical(y + gridInset, bottom - gridInset, 108, `Gittermaß ${number(height)}`)
  vertical(y, bottom, 117, `Rahmenmaß ${number(outsideHeight)}`)
}

export async function downloadWorkOrder(width: number, height: number, wireGrid: WireGrid, surface: Surface, image: string, details: WorkOrderDetails): Promise<void> {
  const validation = workOrderDetailsError(details, height, width, wireGrid)
  if (validation) throw new Error(validation)
  const now = new Date()
  const [regular, bold, weissLogo, auerLogo, parcelLogo, mkwLogo, agruLogo] = await Promise.all([
    loadAsset(regularFontUrl, 'Die Schriftdatei'),
    loadAsset(boldFontUrl, 'Die Schriftdatei'),
    loadAsset(weissLogoUrl, 'Das Versandlogo'),
    loadAsset(auerLogoUrl, 'Das Versandlogo'),
    loadAsset(parcelLogoUrl, 'Das Versandlogo'),
    loadAsset(mkwLogoUrl, 'Das Beschichterlogo'),
    loadAsset(agruLogoUrl, 'Das Beschichterlogo'),
  ])
  const pdf = new jsPDF()
  pdf.addFileToVFS('RobotoCondensed-Regular.ttf', fontBinary(regular))
  pdf.addFont('RobotoCondensed-Regular.ttf', 'RobotoCondensed', 'normal')
  pdf.addFileToVFS('RobotoCondensed-Bold.ttf', fontBinary(bold))
  pdf.addFont('RobotoCondensed-Bold.ttf', 'RobotoCondensed', 'bold')
  const fitText = (text: string, x: number, y: number, width: number, size = 9) => {
    pdf.setFontSize(size)
    while (pdf.getTextWidth(text) > width && size > 5.5) {
      size -= 0.5
      pdf.setFontSize(size)
    }
    if (pdf.getTextWidth(text) > width) throw new Error('Eine Werkauftragsangabe ist zu lang für die erste Seite. Bitte kürzen.')
    pdf.text(text, x, y)
  }
  const value = (text: string) => text.trim() || '–'
  pdf.setTextColor(38)
  pdf.setFont('RobotoCondensed', 'bold')
  pdf.setFontSize(23)
  pdf.text('Werkauftrag', 15, 17)
  pdf.setFont('RobotoCondensed', 'normal')
  pdf.setFontSize(9)
  const date = new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(details.dateTime))
  for (const [index, [label, value]] of [
    ['Datum:', date], ['Projekt:', details.project.trim() || '–'], ['Angebotsnr.:', details.offer.trim() || '–'], ['Bearbeiter:', details.editor.trim() || '–'],
  ].entries()) {
    pdf.setFontSize(9)
    pdf.text(label, 98, 14 + index * 5)
    fitText(value, 130, 14 + index * 5, 65)
  }
  pdf.setFontSize(9.5)
  pdf.text('Modell: Renson LG 411', 15, 23)
  pdf.setFontSize(7.5)
  pdf.text(`Breite: ${number(width)} mm`, 15, 27)
  pdf.text(`Höhe: ${number(height)} mm`, 15, 31)
  pdf.setDrawColor(38)
  pdf.line(15, 44 - overviewShiftY, 195, 44 - overviewShiftY)
  drawFrontView(pdf, width, height, image)

  pdf.setTextColor(38)
  pdf.setFontSize(7.5)
  const positionTop = 171 - overviewShiftY
  let detailY = 55 - overviewShiftY
  const sectionX = 122.5
  const sectionWidth = 74
  const contentX = sectionX + 3
  const contentWidth = sectionWidth - 6
  const detail = (text: string, maxWidth = contentWidth, size = 7.5, redValuePrefix?: string) => {
    pdf.setFontSize(size)
    if (redValuePrefix) pdf.setFont('RobotoCondensed', 'bold')
    const lines: string[] = pdf.splitTextToSize(text, maxWidth)
    if (redValuePrefix) pdf.setFont('RobotoCondensed', 'normal')
    if (detailY + (lines.length - 1) * 3.6 > positionTop - 8) throw new Error('Die Angaben passen nicht auf die erste Seite. Bitte die Texte kürzen.')
    for (const [index, line] of lines.entries()) {
      if (redValuePrefix && index === 0) {
        pdf.text(redValuePrefix.trimEnd(), contentX, detailY)
        const content = line.slice(redValuePrefix.length)
        if (content) {
          const valueX = contentX + pdf.getTextWidth(redValuePrefix)
          pdf.setTextColor('#b42318')
          pdf.setFont('RobotoCondensed', 'bold')
          pdf.text(content, valueX, detailY)
        }
      } else {
        if (redValuePrefix) {
          pdf.setTextColor('#b42318')
          pdf.setFont('RobotoCondensed', 'bold')
        }
        pdf.text(line, contentX, detailY)
      }
      detailY += 3.6
    }
    if (redValuePrefix) {
      pdf.setTextColor(38)
      pdf.setFont('RobotoCondensed', 'normal')
    }
    detailY += 2
  }
  const finishSection = (top: number, bottom: number) => {
    if (bottom > positionTop - 3) throw new Error('Die Angaben passen nicht auf die erste Seite. Bitte die Texte kürzen.')
    pdf.setDrawColor('#000000')
    pdf.setLineWidth(0.2)
    pdf.rect(sectionX, top, sectionWidth, bottom - top)
    pdf.setDrawColor(38)
    detailY = bottom + 5
  }
  const drawLogoChoices = (choices: { kind: string; label: string; logo: Uint8Array | null }[], selectedKind: string, top: number) => {
    const segmentWidth = contentWidth / choices.length
    for (const [index, { kind, label, logo }] of choices.entries()) {
      const x = contentX + index * segmentWidth
      const selected = selectedKind === kind
      pdf.setFillColor(selected ? selectedFill : '#ffffff')
      pdf.setDrawColor(choiceBorder)
      pdf.rect(x, top, segmentWidth, 10, 'FD')
      if (logo) {
        const properties = pdf.getImageProperties(logo)
        const scale = Math.min((segmentWidth - 3) / properties.width, 4 / properties.height)
        const logoWidth = properties.width * scale
        pdf.addImage(logo, 'PNG', x + (segmentWidth - logoWidth) / 2, top + 0.5, logoWidth, properties.height * scale, undefined, 'FAST')
      }
      pdf.setTextColor(selected ? '#173259' : '#555555')
      pdf.setFontSize(5.5)
      pdf.text(label, x + segmentWidth / 2, top + 8.5, { align: 'center' })
    }
    pdf.setTextColor(38)
    pdf.setDrawColor(38)
  }
  const colorTop = detailY - 3.5
  detailY = colorTop + 5
  const colorY = detailY
  detail(`Farbe: ${surfaceLabel(surface)}`, contentWidth - 7)
  if (surface.kind !== 'custom') {
    pdf.setFillColor(surfaceColor(surface))
    pdf.rect(contentX + contentWidth - 4, colorY - 2, 4, 4, 'F')
  }
  let segmentX = contentX
  for (const [kind, relativeWidth] of [['blank', 12], ['anodized', 15], ['powder', 29], ['custom', 15]] as [SurfaceKind, number][]) {
    const segmentWidth = contentWidth * relativeWidth / 71
    const selected = surface.kind === kind
    pdf.setFillColor(selected ? selectedFill : '#ffffff')
    pdf.setDrawColor(choiceBorder)
    pdf.rect(segmentX, detailY - 3, segmentWidth, 5.5, 'FD')
    pdf.setTextColor(selected ? '#173259' : '#555555')
    pdf.setFontSize(5.5)
    pdf.text(SURFACE_KINDS[kind], segmentX + segmentWidth / 2, detailY + 0.6, { align: 'center' })
    segmentX += segmentWidth
  }
  pdf.setTextColor(38)
  pdf.setDrawColor(38)
  finishSection(colorTop, detailY + 5)
  const gridTop = detailY - 5
  detail(`Drahtgitter: ${WIRE_GRIDS[wireGrid].label}`)
  const gridY = detailY - 3
  for (const [index, kind] of (['none', 'isg', 'vsg'] as const).entries()) {
    const segmentWidth = contentWidth / 3
    const x = contentX + index * segmentWidth
    const selected = wireGrid === kind
    pdf.setFillColor(selected ? selectedFill : '#ffffff')
    pdf.setDrawColor(choiceBorder)
    pdf.rect(x, gridY, segmentWidth, 8, 'FD')
    pdf.setTextColor(selected ? '#173259' : '#555555')
    pdf.setFontSize(5.5)
    pdf.text(kind === 'none' ? 'Kein Gitter' : WIRE_GRIDS[kind].label, x + 1, gridY + 4.8)
    if (kind !== 'none') {
      pdf.setDrawColor(selected ? '#173259' : '#555555')
      pdf.setLineWidth(0.1)
      const step = kind === 'isg' ? 0.8 : 2
      for (let offset = 0; offset <= 4.01; offset += step) {
        pdf.line(x + segmentWidth - 5.5 + offset, gridY + 2, x + segmentWidth - 5.5 + offset, gridY + 6)
        pdf.line(x + segmentWidth - 5.5, gridY + 2 + offset, x + segmentWidth - 1.5, gridY + 2 + offset)
      }
    }
  }
  pdf.setTextColor(38)
  pdf.setDrawColor(38)
  pdf.setLineWidth(0.2)
  finishSection(gridTop, gridY + 10.5)
  const shippingTop = detailY - 5
  detail(`Versandart: ${details.shipping === 'other' ? value(details.otherShipping) : SHIPPING_OPTIONS[details.shipping]}`)
  const shippingY = detailY - 3
  const shippingChoices: { kind: Exclude<Shipping, ''>; label: string; logo: Uint8Array | null }[] = [
    { kind: 'weiss', label: 'Gebr. Weiss', logo: weissLogo },
    { kind: 'auer', label: 'Auer', logo: auerLogo },
    { kind: 'parcel', label: 'Paketdienst', logo: parcelLogo },
    { kind: 'other', label: 'Andere', logo: null },
  ]
  drawLogoChoices(shippingChoices, details.shipping, shippingY)
  finishSection(shippingTop, shippingY + 12.5)
  const coaterTop = detailY - 5
  detail(`Beschichter: ${details.coater === 'other' ? value(details.otherCoater) : COATER_OPTIONS[details.coater]}`)
  const coaterY = detailY - 3
  const coaterChoices: { kind: Exclude<Coater, ''>; label: string; logo: Uint8Array | null }[] = [
    { kind: 'mkw', label: 'MKW', logo: mkwLogo },
    { kind: 'agru', label: 'agru', logo: agruLogo },
    { kind: 'other', label: 'Freie Eingabe', logo: null },
  ]
  drawLogoChoices(coaterChoices, details.coater, coaterY)
  finishSection(coaterTop, coaterY + 12.5)
  const accessoriesTop = detailY - 5
  detail(`Zubehör: ${value(details.accessories)}`, contentWidth, 7.5, details.accessories.trim() ? 'Zubehör: ' : undefined)
  finishSection(accessoriesTop, detailY + 0.5)

  let y = positionTop
  const ensureSpace = (height: number) => {
    if (y + height > 275) { pdf.addPage(); y = 20 }
  }
  pdf.setDrawColor('#000000')
  pdf.setLineWidth(0.2)
  pdf.rect(15, y, 180, 16)
  for (const x of [75, 135]) pdf.line(x, y, x, y + 16)
  y += 5.5
  for (const [index, [label, content]] of [
    ['Position', value(details.position)], ['Stückzahl', `${Number(details.quantity)} Stk.`], ['Fertigungszeit gesamt', value(details.productionTime)],
  ].entries()) {
    const x = 18 + index * 60
    pdf.setFont('RobotoCondensed', 'normal')
    pdf.setFontSize(8)
    pdf.text(label, x, y)
    pdf.setFont('RobotoCondensed', 'bold')
    fitText(content, x, y + 6, 53, 12)
  }
  y = 190
  pdf.setFont('RobotoCondensed', 'bold')
  pdf.setFontSize(10)
  pdf.text('Produktkontrolle LG', 15, y)
  pdf.setFont('RobotoCondensed', 'normal')
  pdf.setFontSize(6)
  pdf.setTextColor(170, 35, 25)
  pdf.text('Bei jedem LG-Werkauftrag ausfüllen. Nicht ausgeführte Schritte streichen.', 15, y + 4)
  pdf.setTextColor(38)

  const steps = [
    ['Rahmen', 'Zuschnitt'], ['Rahmen', 'Zusammenbau'], ['Halter', 'genietet'], ['Lamellen', 'eingebaut'],
    ['Kontrolle 1:', 'Vor Beschichten'], ['Verpacken für', 'Beschichtung'], ['Versand zur', 'Beschichtung'],
    ['Abladen von', 'Beschichtung'], ['Kontrolle 2:', 'Nach Beschichten'], ['Gitter einziehen'],
    ['Endkontrolle/', 'Qualitätskontrolle'], ['Verpackung'], ['Aufladen/Versand'],
  ]
  const tableTop = 197
  const rowHeight = 8.3
  const columns = [0, 6, 28, 47, 61, 87]
  for (let group = 0; group < 2; group++) {
    const x = 15 + group * 93
    const rows = steps.slice(group * 7, group === 0 ? 7 : 13)
    const tableHeight = 5 + rows.length * rowHeight
    pdf.setDrawColor(90)
    pdf.setLineWidth(0.15)
    pdf.rect(x, tableTop, 87, tableHeight)
    for (const column of columns.slice(1, -1)) pdf.line(x + column, tableTop, x + column, tableTop + tableHeight)
    for (let row = 0; row <= rows.length; row++) pdf.line(x, tableTop + 5 + row * rowHeight, x + 87, tableTop + 5 + row * rowHeight)
    pdf.setFont('RobotoCondensed', 'bold')
    pdf.setFontSize(6)
    for (const [index, heading] of ['Nr.', 'Bezeichnung', 'Datum', 'Uhrzeit', 'Name'].entries()) {
      pdf.text(heading, x + columns[index] + 0.7, tableTop + 3.4)
    }
    pdf.setFont('RobotoCondensed', 'normal')
    pdf.setFontSize(7)
    for (const [index, lines] of rows.entries()) {
      const rowY = tableTop + 5 + index * rowHeight
      pdf.text(String(group * 7 + index + 1), x + 3, rowY + 4, { align: 'center' })
      for (const [line, text] of lines.entries()) pdf.text(text, x + 7, rowY + 2.8 + line * 3)
    }
  }
  pdf.setDrawColor(38)
  pdf.rect(15, 263, 180, 17)
  pdf.setFont('RobotoCondensed', 'bold')
  pdf.setFontSize(7)
  pdf.text('Anmerkungen / Notizen zum Auftrag:', 17, 267)
  pdf.addPage()
  y = 20

  const sectionHeading = (title: string) => {
    ensureSpace(23)
    pdf.setFont('RobotoCondensed', 'bold')
    pdf.setFontSize(11)
    pdf.text(title, 15, y)
    pdf.line(15, y + 2, 195, y + 2)
    y += 6
  }
  const tableHeader = (headers: { label: string; x: number; align?: 'right' }[]) => {
    pdf.setFillColor(245, 245, 245)
    pdf.rect(15, y - 4, 180, 6, 'F')
    pdf.setFont('RobotoCondensed', 'bold')
    pdf.setFontSize(8)
    for (const header of headers) pdf.text(header.label, header.x, y, { align: header.align ?? 'left' })
    pdf.line(15, y + 2, 195, y + 2)
    y += 7
    pdf.setFont('RobotoCondensed', 'normal')
  }
  const cutHeaders = [
    { label: 'Art.-Nr.', x: 16 }, { label: 'Bezeichnung', x: 32 },
    { label: 'Länge [mm]', x: 105, align: 'right' as const }, { label: 'Schnitt', x: 109 },
    { label: 'Lage', x: 133 }, { label: 'Stk./LG', x: 164, align: 'right' as const },
    { label: 'Gesamt', x: 194, align: 'right' as const },
  ]
  const cuts = workOrderCuts(width, height, wireGrid)
  const cutSection = (title: string, section: 'frame' | 'slat' | 'holder') => {
    sectionHeading(title)
    tableHeader(cutHeaders)
    for (const cut of cuts.filter((item) => item.section === section)) {
      if (y + 6 > 275) { pdf.addPage(); y = 20; tableHeader(cutHeaders) }
      pdf.setFontSize(9)
      pdf.text(cut.articleNumber ?? '–', 16, y)
      pdf.text(cut.part, 32, y)
      pdf.text(cut.length === null ? '–' : number(cut.length), 105, y, { align: 'right' })
      pdf.text(cut.cut, 109, y)
      pdf.text(cut.position, 133, y)
      pdf.text(cut.totalOnly ? '–' : String(cut.quantity), 164, y, { align: 'right' })
      pdf.text(String(cut.quantity * Number(details.quantity)), 194, y, { align: 'right' })
      pdf.setDrawColor(187)
      pdf.line(15, y + 2, 195, y + 2)
      pdf.setDrawColor(38)
      y += 6
    }
    y += 4
  }
  cutSection('01 | Zuschnitt Rahmenprofile', 'frame')
  cutSection('02 | Zuschnitt Lamellen', 'slat')

  sectionHeading('03 | Drahtgitter (Modellmaß)')
  if (wireGrid === 'none') {
    pdf.setFont('RobotoCondensed', 'normal')
    pdf.setFontSize(9)
    pdf.text('Kein Drahtgitter ausgewählt.', 15, y)
    y += 10
  } else {
    const gridHeaders = [
      { label: 'Art.-Nr.', x: 16 }, { label: 'Bezeichnung', x: 32 },
      { label: 'B [mm]', x: 115, align: 'right' as const }, { label: 'H [mm]', x: 138, align: 'right' as const },
      { label: 'Stk./LG', x: 164, align: 'right' as const }, { label: 'Gesamt', x: 194, align: 'right' as const },
    ]
    tableHeader(gridHeaders)
    pdf.setFontSize(9)
    pdf.text('–', 16, y)
    pdf.text(WIRE_GRIDS[wireGrid].label, 32, y)
    const fields = wireLayout(width, wireGrid).fields
    pdf.text(number(fields[0].end - fields[0].start), 115, y, { align: 'right' })
    pdf.text(number(height - 2 * WIRE_INSET), 138, y, { align: 'right' })
    pdf.text(String(fields.length), 164, y, { align: 'right' })
    pdf.text(String(fields.length * Number(details.quantity)), 194, y, { align: 'right' })
    pdf.line(15, y + 2, 195, y + 2)
    y += 10
  }
  cutSection('04 | Halter und Zubehör', 'holder')

  const pages = pdf.getNumberOfPages()
  for (let page = 1; page <= pages; page++) {
    pdf.setPage(page)
    pdf.setDrawColor(38)
    pdf.line(15, 285, 195, 285)
    pdf.setFont('RobotoCondensed', 'normal')
    pdf.setFontSize(8)
    pdf.text('ALUFEFA GmbH | Vorläufig – nicht freigegeben', 15, 290)
    pdf.text(`Seite ${page} / ${pages}`, 195, 290, { align: 'right' })
  }
  pdf.save(downloadFilename('werkauftrag-lg411-vorlaeufig', 'pdf', now))
}

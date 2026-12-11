import { jsPDF } from 'jspdf'
import { downloadFilename } from './downloadFilename'
import { MITER_ALLOWANCE } from './frame'
import type { PriceCalculation, PriceSettings } from './pricing'
import { surfaceLabel } from './surface'
import type { Surface } from './surface'
import { WIRE_GRIDS } from './wireGrid'
import type { WireGrid } from './wireGrid'
import type { WorkOrderDetails } from './workOrderData'

const money = (value: number) => value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const number = (value: number, digits = 3) => value.toLocaleString('de-DE', { maximumFractionDigits: digits })

export function downloadPricingPdf(width: number, height: number, grid: WireGrid, surface: Surface, details: WorkOrderDetails, image: string, calculation: PriceCalculation, prices: PriceSettings): void {
  const pdf = new jsPDF()
  let y = 16
  const ensure = (height: number) => {
    if (y + height > 282) { pdf.addPage(); y = 16 }
  }
  const paragraph = (text: string, size = 9) => {
    pdf.setFontSize(size)
    const lines: string[] = pdf.splitTextToSize(text, 180)
    ensure(lines.length * 4 + 2)
    pdf.text(lines, 15, y)
    y += lines.length * 4 + 2
  }
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(19)
  pdf.text('Kalkulation Lüftungsgitter', 15, y)
  y += 9
  pdf.setFont('helvetica', 'normal')
  paragraph(`Projekt: ${details.project.trim() || '–'}    Position: ${details.position.trim() || '–'}    Stückzahl: ${details.quantity}`)
  paragraph(`Modell: Renson LG 411    Gittermaß: ${number(width, 1)} × ${number(height, 1)} mm`)
  paragraph(`Drahtgitter: ${WIRE_GRIDS[grid].label}    Oberfläche: ${surfaceLabel(surface)}`)
  const boxWidth = width + MITER_ALLOWANCE
  const boxHeight = height + MITER_ALLOWANCE
  const scale = Math.min(75 / boxWidth, 52 / boxHeight)
  const imageWidth = boxWidth * scale
  const imageHeight = boxHeight * scale
  pdf.addImage(image, 'PNG', 15 + (75 - imageWidth) / 2, y, imageWidth, imageHeight, undefined, 'FAST')
  y += 56
  paragraph(`Arbeitszeit: (${prices.baseMinutes} min Grundzeit + ${prices.minutesPerArea} min/m² × ${number(calculation.gridArea, 4)} m²) × ${details.quantity} Stück = ${number(calculation.laborHours, 4)} h.`)
  paragraph(`Quaderoberfläche gesamt: ${number(calculation.coatingArea, 4)} m² (${number(boxWidth, 2)} × ${number(boxHeight, 2)} × 33,5 mm). Nur bei Pulverbeschichtung berechnet.`)
  paragraph(`Eingangspreise netto. Profile anteilig je 6 m einschließlich ${prices.wastePercent} % Verschnitt; Positionen jeweils auf Cent gerundet. Eloxal und freie Oberflächen sind nicht enthalten.`, 8)
  y += 2
  const header = () => {
    ensure(10)
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(8)
    pdf.text('Position', 15, y)
    pdf.text('Menge / Einheit', 112, y, { align: 'right' })
    pdf.text('Preis (€)', 155, y, { align: 'right' })
    pdf.text('Gesamt (€)', 195, y, { align: 'right' })
    y += 3
    pdf.line(15, y, 195, y)
    y += 5
    pdf.setFont('helvetica', 'normal')
  }
  header()
  for (const line of calculation.lines) {
    const labels: string[] = pdf.splitTextToSize(line.label, 70)
    const quantity: string[] = pdf.splitTextToSize(`${number(line.quantity, 4)} ${line.unit}`, 26)
    const price = money(line.unitPrice)
    const amount = money(line.total)
    if (pdf.getTextWidth(price) > 37 || pdf.getTextWidth(amount) > 37) throw new Error('Ein Kalkulationsbetrag ist für die PDF-Tabelle zu groß.')
    const rowHeight = Math.max(6, Math.max(labels.length, quantity.length) * 4 + 2)
    if (y + rowHeight > 276) { pdf.addPage(); y = 16; header() }
    pdf.text(labels, 15, y)
    pdf.text(quantity, 112, y, { align: 'right' })
    pdf.text(price, 155, y, { align: 'right' })
    pdf.text(amount, 195, y, { align: 'right' })
    y += rowHeight
  }
  ensure(34)
  pdf.line(15, y, 195, y); y += 6
  pdf.setFontSize(10)
  const total = (label: string, amount: number) => { pdf.text(label, 115, y); pdf.text(`${money(amount)} €`, 195, y, { align: 'right' }); y += 6 }
  total('Selbstkosten', calculation.subtotal)
  total(`Verkauf netto (+ ${number(calculation.markupPercent)} %)`, calculation.net)
  total(`MwSt. (${number(calculation.vatPercent)} %)`, calculation.vat)
  pdf.setFont('helvetica', 'bold')
  total('Verkauf brutto', calculation.gross)
  pdf.save(downloadFilename('lueftungsgitter-kalkulation', 'pdf'))
}

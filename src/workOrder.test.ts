import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MITER_ALLOWANCE } from './frame'
import { holderPlacements } from './holder'
import { slatLength } from './slat'
import { POWDER_COLORS } from './surface'
import { downloadWorkOrder } from './workOrder'
import { newWorkOrderDetails, workOrderCuts, workOrderDetailsError } from './workOrderData'

const pdf = vi.hoisted(() => ({
  page: 1, pages: 1, pageTexts: [] as { page: number; text: string }[],
  text: vi.fn((text: string, x?: number, y?: number, _options?: unknown) => {
    pdf.pageTexts.push({ page: pdf.page, text })
    pdf.textDetails.push({ page: pdf.page, text, x, y, color: pdf.textColor, size: pdf.fontSize, style: pdf.fontStyle })
  }),
  save: vi.fn(), addFont: vi.fn(), setFont: vi.fn((_name: string, style: string) => { pdf.fontStyle = style }), addImage: vi.fn(),
  fillColor: '' as string | number,
  drawColor: '' as string | number,
  textColor: '' as string | number,
  fontSize: 0,
  fontStyle: '',
  textDetails: [] as { page: number; text: string; x?: number; y?: number; color: string | number; size: number; style: string }[],
  rectangles: [] as { x: number; y: number; width: number; height: number; color: string | number; border: string | number; style?: string }[],
  lines: [] as { x1: number; y1: number; x2: number; y2: number; color: string | number }[],
  splitText: vi.fn((value: string) => value.split('\n')),
  addPage: vi.fn(() => { pdf.pages++; pdf.page = pdf.pages }),
}))
vi.mock('jspdf', () => ({
  jsPDF: class {
    addFileToVFS() {}
    addFont = pdf.addFont
    addImage = pdf.addImage
    getImageProperties() { return { width: 200, height: 100 } }
    setFont = pdf.setFont
    setFontSize(size: number) { pdf.fontSize = size }
    setTextColor(color: string | number) { pdf.textColor = color }
    setDrawColor(color: string | number) { pdf.drawColor = color }
    setFillColor(color: string | number) { pdf.fillColor = color }
    setLineWidth() {}
    line(x1: number, y1: number, x2: number, y2: number) { pdf.lines.push({ x1, y1, x2, y2, color: pdf.drawColor }) }
    rect(x: number, y: number, width: number, height: number, style?: string) { pdf.rectangles.push({ x, y, width, height, style, color: pdf.fillColor, border: pdf.drawColor }) }
    triangle() {}
    getTextWidth(value: string) { return value.length }
    getNumberOfPages() { return pdf.pages }
    setPage(page: number) { pdf.page = page }
    text = pdf.text
    save = pdf.save
    splitTextToSize = pdf.splitText
    addPage = pdf.addPage
  },
}))

beforeEach(() => {
  vi.clearAllMocks()
  pdf.pages = 1
  pdf.page = 1
  pdf.pageTexts = []
  pdf.textDetails = []
  pdf.rectangles = []
  pdf.lines = []
  pdf.splitText.mockImplementation((value: string) => value.split('\n'))
  vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([0, 1, 0, 0]))))
})
afterEach(() => vi.unstubAllGlobals())

describe('Werkauftrag', () => {
  const image = 'data:image/png;base64,test'
  const details = () => newWorkOrderDetails(new Date(2026, 11, 9, 10, 30))

  it('übernimmt Oberflächenangabe und Drahtgitter und kennzeichnet fehlende Angaben', async () => {
    await downloadWorkOrder(200, 200, 'isg', { kind: 'custom', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: 'RAL Sonderfarbe' }, image, details())
    const texts = pdf.text.mock.calls.map(([text]) => text)
    expect(texts).toContain('Farbe: Eingabe: RAL Sonderfarbe')
    expect(texts).toContain('ISG 1,2')
    expect(texts).toContain('Versandart: Nicht angegeben')
    expect(texts).not.toContain('VORLÄUFIG – NICHT ZUR FERTIGUNG FREIGEGEBEN')
    expect(texts).not.toContain('Vorderansicht des 3D-Modells · Maße in mm')
    expect(texts).toContain('Lamellenlänge 188,9')
    expect(texts).toContain('Gittermaß 200,0')
    expect(texts).toContain('Drahtgitter: ISG 1,2')
    expect(texts).toContain('241,8')
    expect(texts).toContain('411 Rahmen gelocht Ø4 Raster 5')
    expect(texts).toContain('01 | Zuschnitt Rahmenprofile')
    expect(texts).toContain('03 | Drahtgitter (Modellmaß)')
    expect(texts).toContain('Produktkontrolle LG')
    expect(texts).toContain('Aufladen/Versand')
    expect(texts).toContain('Art.-Nr.')
    expect(texts).not.toContain('IG-1')
    expect(pdf.addFont).toHaveBeenCalledWith('RobotoCondensed-Regular.ttf', 'RobotoCondensed', 'normal')
    expect(pdf.addFont).toHaveBeenCalledWith('RobotoCondensed-Bold.ttf', 'RobotoCondensed', 'bold')
    expect(pdf.setFont).toHaveBeenCalledWith('RobotoCondensed', 'normal')
    expect(pdf.setFont).toHaveBeenCalledWith('RobotoCondensed', 'bold')
    expect(pdf.addImage).toHaveBeenCalledWith(image, 'PNG', expect.any(Number), expect.any(Number), expect.any(Number), expect.any(Number), undefined, 'FAST')
    expect(pdf.save).toHaveBeenCalledOnce()
  })

  it('zentriert die gedrehten Höhenbeschriftungen entlang ihrer Maßlinien', async () => {
    await downloadWorkOrder(1000, 1000, 'none', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, details())
    for (const [label, x] of [['Gittermaß 1000,0', 107], ['Rahmenmaß 1041,8', 116]] as const) {
      expect(pdf.text).toHaveBeenCalledWith(label, x, 91 + label.length / 2, { angle: 90 })
    }
    expect(pdf.text.mock.calls.some(([text]) => String(text).includes('Drahtgittermaß:'))).toBe(false)
  })

  it('platziert das Vorderansichtsbild passend zu den Maßlinien bei ungleicher Breite und Höhe', async () => {
    await downloadWorkOrder(200, 1000, 'none', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, details())
    const [, , x, y, imageWidth, imageHeight] = pdf.addImage.mock.calls[0]
    const frameHeight = 88
    const frameWidth = frameHeight * (200 + MITER_ALLOWANCE) / (1000 + MITER_ALLOWANCE)
    expect(x).toBeCloseTo(15 + (87 - frameWidth) / 2 - frameWidth * 0.01)
    expect(y).toBeCloseTo(47 - frameHeight * 0.01)
    expect(imageWidth).toBeCloseTo(frameWidth * 1.02)
    expect(imageHeight).toBeCloseTo(frameHeight * 1.02)
  })

  it('zeigt oben nur die Drahtgitterart und unten das Modellmaß', async () => {
    await downloadWorkOrder(1000, 200, 'vsg', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, details())
    const first = pdf.pageTexts.filter((entry) => entry.page === 1).map((entry) => entry.text)
    expect(first).toContain('Drahtgitter: VSG 6,0')
    expect(first.some((text) => text.includes('Drahtgittermaß'))).toBe(false)
    expect(pdf.text).toHaveBeenCalledWith('981,9', 115, expect.any(Number), { align: 'right' })
    expect(pdf.text).toHaveBeenCalledWith('181,9', 138, expect.any(Number), { align: 'right' })
  })

  it('führt geteilte Drahtgitter und Zwischenleisten mit Gesamtmengen auf', async () => {
    await downloadWorkOrder(2000, 200, 'vsg', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, { ...details(), quantity: '3' })
    const texts = pdf.text.mock.calls.map(([text]) => text)
    expect(texts).toContain('Drahtgitter: VSG 6,0')
    expect(pdf.text).toHaveBeenCalledWith('978,0', 115, expect.any(Number), { align: 'right' })
    expect(texts).toContain('Zwischenprofil')
    expect(texts).toContain('T-Verbinder Aluminium')
    expect(pdf.text).toHaveBeenCalledWith('6', 194, expect.any(Number), { align: 'right' })
    expect(workOrderCuts(2000, 200, 'vsg')).toEqual(expect.arrayContaining([
      expect.objectContaining({ part: 'Zwischenprofil', articleNumber: 'LD.0065', quantity: 1, length: 161.9 }),
      expect.objectContaining({ part: 'T-Verbinder Aluminium', quantity: 2, length: null, cut: '–' }),
    ]))
    expect(workOrderCuts(2000, 200, 'none').some((cut) => cut.articleNumber === 'LD.0065')).toBe(false)
    const connector = pdf.textDetails.find((entry) => entry.page === 2 && entry.text === 'T-Verbinder Aluminium')!
    for (const [x, text] of [[105, '–'], [109, '–'], [164, '2'], [194, '6']] as const) {
      expect(pdf.textDetails).toContainEqual(expect.objectContaining({ page: 2, x, y: connector.y, text }))
    }
  })

  it('druckt Artikelnummern und vier Eckverbinder je Gitter ohne erfundenes Zuschnittmaß', async () => {
    await downloadWorkOrder(2000, 200, 'vsg', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, { ...details(), quantity: '3' })
    for (const [part, articleNumber] of [
      ['411 Rahmen gelocht Ø4 Raster 5', '10B'],
      ['411 Rahmen ungelocht', '10A'],
      ['411 Anfangslamelle oben', 'L.033.02'],
      ['411 Lamelle', 'L.033.01'],
      ['411 Endlamelle lang', 'L.033.04'],
      ['Halter eloxiert', 'Halter 1/5'],
      ['Zwischenprofil', 'LD.0065'],
      ['Eckverbinder 11B', '11B'],
    ]) {
      const row = pdf.textDetails.find((entry) => entry.page === 2 && entry.x === 32 && entry.text === part)
      expect(row).toBeDefined()
      expect(pdf.textDetails).toContainEqual(expect.objectContaining({ page: 2, x: 16, y: row!.y, text: articleNumber }))
    }
    const corner = pdf.textDetails.find((entry) => entry.page === 2 && entry.text === 'Eckverbinder 11B')!
    for (const [x, text] of [[105, '–'], [109, '–'], [164, '4'], [194, '12']] as const) {
      expect(pdf.textDetails).toContainEqual(expect.objectContaining({ page: 2, x, y: corner.y, text }))
    }
    expect(workOrderCuts(1000, 200, 'none')).toContainEqual(expect.objectContaining({ articleNumber: '11B', quantity: 4, length: null }))
  })

  it('fasst gekürzte und ungekürzte Halter inklusive Zwischenleisten für den Lagerbestand zusammen', async () => {
    const height = 1000
    const placements = holderPlacements(height)
    expect(placements.some((placement) => placement.cut > 0)).toBe(true)
    expect(placements.some((placement) => placement.cut === 0)).toBe(true)
    const sideCuts = workOrderCuts(3000, height, 'none').filter((cut) => cut.part === 'Halter eloxiert')
    const gridCuts = workOrderCuts(3000, height, 'isg').filter((cut) => cut.part === 'Halter eloxiert')
    expect(sideCuts).toHaveLength(1)
    expect(gridCuts).toHaveLength(1)
    expect(sideCuts[0].quantity).toBe(placements.length * 2)
    expect(gridCuts[0].quantity).toBe(placements.length * 4)
    expect(gridCuts[0]).toEqual(expect.objectContaining({ length: null, cut: '–', totalOnly: true }))

    await downloadWorkOrder(3000, height, 'isg', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, { ...details(), quantity: '3' })
    const rows = pdf.textDetails.filter((entry) => entry.page === 2 && entry.text === 'Halter eloxiert')
    expect(rows).toHaveLength(1)
    for (const x of [105, 109, 133, 164]) {
      expect(pdf.textDetails).toContainEqual(expect.objectContaining({ page: 2, x, y: rows[0].y, text: '–' }))
    }
    expect(pdf.textDetails).toContainEqual(expect.objectContaining({ page: 2, x: 194, y: rows[0].y, text: String(placements.length * 4 * 3) }))
  })

  it('meldet einen fehlgeschlagenen Schriftabruf statt ein PDF mit Ersatzschrift zu erzeugen', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    await expect(downloadWorkOrder(200, 200, 'none', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, details()))
      .rejects.toThrow('Die Schriftdatei konnte nicht geladen werden (HTTP 404).')
    expect(pdf.save).not.toHaveBeenCalled()
  })

  it('druckt die Werkauftragsdaten und alle QM-Schritte auf Seite eins und berechnet die Mengen auf Seite zwei', async () => {
    const data = { ...details(), project: 'Projekt A', offer: 'AN-15', editor: 'Muster', quantity: '6', position: '001', productionTime: '3 h 34 min', shipping: 'auer' as const }
    await downloadWorkOrder(1000, 1000, 'isg', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, data)
    const first = pdf.pageTexts.filter((entry) => entry.page === 1).map((entry) => entry.text)
    const second = pdf.pageTexts.filter((entry) => entry.page === 2).map((entry) => entry.text)
    expect(first).toEqual(expect.arrayContaining(['Projekt A', 'AN-15', 'Muster', '001', '6 Stk.', '3 h 34 min', 'Versandart: Auer', 'Auer', 'Anmerkungen / Notizen zum Auftrag:', 'Aufladen/Versand']))
    expect(first).toContain('Produktkontrolle LG')
    expect(first).not.toContain('Unterschrift')
    expect(first.filter((text) => text === 'Name')).toHaveLength(2)
    for (const x of [21, 43, 62, 76, 114, 136, 155, 169]) {
      expect(pdf.lines.some((line) => line.x1 === x && line.x2 === x && line.y1 === 197 && line.y2 > 250)).toBe(true)
    }
    for (let step = 1; step <= 13; step++) {
      expect(pdf.text).toHaveBeenCalledWith(String(step), step <= 7 ? 18 : 111, expect.any(Number), { align: 'center' })
    }
    expect(first).not.toContain('01 | Zuschnitt Rahmenprofile')
    expect(second).toContain('01 | Zuschnitt Rahmenprofile')
    expect(pdf.text).toHaveBeenCalledWith('162', 194, expect.any(Number), { align: 'right' })
    expect(pdf.text).toHaveBeenCalledWith('6', 194, expect.any(Number), { align: 'right' })
    expect(pdf.textDetails.find((entry) => entry.page === 2 && entry.text === '411 Rahmen ungelocht')?.size).toBeGreaterThan(7)
    expect(pdf.textDetails.find((entry) => entry.page === 2 && entry.text === 'Art.-Nr.')?.size).toBeGreaterThan(7)
    expect(pdf.addImage).toHaveBeenCalledTimes(6)
  })

  it('lehnt ungültige Stückzahlen und eine leere andere Versandart ab', () => {
    expect(workOrderDetailsError({ ...details(), quantity: '0' }, 1000)).toContain('Stückzahl')
    expect(workOrderDetailsError({ ...details(), quantity: '1.5' }, 1000)).toContain('Stückzahl')
    expect(workOrderDetailsError({ ...details(), quantity: String(Math.floor(Number.MAX_SAFE_INTEGER / 5)) }, 200, 5000, 'vsg')).toContain('Stückzahl')
    expect(workOrderDetailsError({ ...details(), shipping: 'other', otherShipping: '' }, 1000)).toContain('Versandart')
    expect(workOrderDetailsError({ ...details(), shipping: 'other', otherShipping: 'Abholung' }, 1000)).toBeNull()
    expect(workOrderDetailsError({ ...details(), coater: 'other', otherCoater: ' ' }, 1000)).toContain('Beschichter')
    expect(workOrderDetailsError({ ...details(), coater: 'other', otherCoater: 'Beispiel' }, 1000)).toBeNull()
  })

  it.each([
    ['mkw', '', 'Beschichter: MKW'],
    ['agru', '', 'Beschichter: agru'],
    ['other', 'Mein Beschichter', 'Beschichter: Mein Beschichter'],
  ] as const)('zeigt Beschichter %s und seine Auswahl im Werkauftrag', async (coater, otherCoater, expected) => {
    await downloadWorkOrder(200, 200, 'none', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, { ...details(), coater, otherCoater })
    const calls = pdf.text.mock.calls
    const y = (text: string) => calls.find((call) => call[0] === text)?.[2]
    expect(y(expected)).toBeDefined()
    expect(y('Farbe: Blank')).toBeLessThan(y('Blank')!)
    expect(y('Blank')).toBeLessThan(y('Drahtgitter: Kein Gitter')!)
    expect(y(expected)).toBeLessThan(y('Freie Eingabe')!)
    expect(y('Freie Eingabe')).toBeLessThan(y('Zubehör: –')!)
    const choiceY = y(expected)! + 2.6
    const segments = pdf.rectangles.filter((rect) => Math.abs(rect.y - choiceY) < 1e-6)
    expect(segments).toHaveLength(3)
    expect(segments.map((rect) => rect.color)).toEqual(['mkw', 'agru', 'other'].map((choice) => choice === coater ? '#d9e7f7' : '#ffffff'))
  })

  it('umrahmt die Angaben schwarz mit Innenabstand und hebt eingetragenes Zubehör rot hervor', async () => {
    await downloadWorkOrder(200, 200, 'vsg', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, { ...details(), accessories: 'Schrauben' })
    const frames = pdf.rectangles.filter((rect) => rect.x === 122.5 && rect.width === 74)
    expect(frames).toHaveLength(5)
    const labels = ['Farbe: Blank', 'Drahtgitter: VSG 6,0', 'Versandart: Nicht angegeben', 'Beschichter: Nicht angegeben', 'Zubehör:']
    for (const [index, label] of labels.entries()) {
      const text = pdf.textDetails.find((entry) => entry.text === label)
      expect(text).toBeDefined()
      expect(text!.x! - frames[index].x).toBeGreaterThanOrEqual(3)
      expect(text!.y! - frames[index].y).toBeCloseTo(5)
      expect(text!.y).toBeLessThan(frames[index].y + frames[index].height)
      expect(frames[index].border).toBe('#000000')
      if (index) expect(frames[index].y).toBeCloseTo(frames[index - 1].y + frames[index - 1].height)
    }
    for (const rect of pdf.rectangles.filter((entry) => entry.style === 'FD' && entry.y < 178)) {
      const frame = frames.find((entry) => rect.y > entry.y && rect.y + rect.height < entry.y + entry.height)
      expect(frame).toBeDefined()
      expect(rect.x - frame!.x).toBeGreaterThanOrEqual(3 - 1e-8)
      expect(frame!.x + frame!.width - rect.x - rect.width).toBeGreaterThanOrEqual(3 - 1e-8)
      expect(frame!.y + frame!.height - rect.y - rect.height).toBeGreaterThanOrEqual(2.5 - 1e-8)
    }
    expect(pdf.textDetails.find((entry) => entry.text === 'Modell: Renson LG 411')?.size).toBeGreaterThan(7.5)
    expect(pdf.textDetails.find((entry) => entry.text === 'Zubehör:')?.color).toBe(38)
    expect(pdf.textDetails.find((entry) => entry.text === 'Schrauben')?.color).toBe('#b42318')
    expect(pdf.textDetails.find((entry) => entry.text === 'Zubehör:')?.style).toBe('normal')
    expect(pdf.textDetails.find((entry) => entry.text === 'Schrauben')?.style).toBe('bold')
    expect(pdf.textDetails.find((entry) => entry.text === 'Position')?.color).toBe(38)
  })

  it('umrahmt Position, Stückzahl und Fertigungszeit mit Abstand vor dem QM-Bereich', async () => {
    await downloadWorkOrder(200, 200, 'none', { kind: 'blank', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' }, image, { ...details(), position: 'A', productionTime: '2 h' })
    const frame = pdf.rectangles.find((rect) => rect.x === 15 && rect.y === 163 && rect.width === 180 && rect.height === 16)
    expect(frame?.border).toBe('#000000')
    expect(pdf.lines).toContainEqual({ x1: 15, y1: 36, x2: 195, y2: 36, color: 38 })
    expect(pdf.textDetails.find((entry) => entry.text === 'Bearbeiter:')?.y).toBe(29)
    expect(pdf.textDetails.find((entry) => entry.text === 'Modell: Renson LG 411')).toEqual(expect.objectContaining({ x: 15, y: 23 }))
    expect(pdf.textDetails.find((entry) => entry.text === 'Breite: 200,0 mm')).toEqual(expect.objectContaining({ x: 15, y: 27 }))
    expect(pdf.textDetails.find((entry) => entry.text === 'Höhe: 200,0 mm')).toEqual(expect.objectContaining({ x: 15, y: 31 }))
    for (const x of [75, 135]) expect(pdf.lines).toContainEqual({ x1: x, y1: 163, x2: x, y2: 179, color: '#000000' })
    for (const [index, label] of ['Position', 'Stückzahl', 'Fertigungszeit gesamt'].entries()) {
      const text = pdf.textDetails.find((entry) => entry.text === label)!
      expect(text.x).toBe(18 + index * 60)
      expect(text.y).toBeGreaterThanOrEqual(168)
      expect(text.y).toBeLessThan(179)
    }
    expect(pdf.textDetails.find((entry) => entry.text === 'Produktkontrolle LG')!.y! - (frame!.y + frame!.height)).toBeGreaterThanOrEqual(11)
  })

  it('stellt mehrzeiliges Zubehör rot dar und meldet Platzmangel', async () => {
    pdf.splitText.mockImplementation((text) => text === 'Zubehör: Schrauben und Muttern' ? ['Zubehör: Schrauben', 'und Muttern'] : text.split('\n'))
    const surface = { kind: 'blank' as const, anodized: 'E2/C34' as const, powder: POWDER_COLORS[0], custom: '' }
    await downloadWorkOrder(200, 200, 'none', surface, image, { ...details(), accessories: 'Schrauben und Muttern' })
    expect(pdf.textDetails.find((entry) => entry.text === 'Schrauben')?.color).toBe('#b42318')
    expect(pdf.textDetails.find((entry) => entry.text === 'und Muttern')?.color).toBe('#b42318')
    expect(pdf.textDetails.find((entry) => entry.text === 'und Muttern')?.style).toBe('bold')
    pdf.splitText.mockImplementation((text) => text.startsWith('Zubehör:') ? ['Zubehör: Eins', ...Array(6).fill('Weiter')] : text.split('\n'))
    await downloadWorkOrder(200, 200, 'none', surface, image, { ...details(), accessories: 'Eins' })
    const accessoryFrames = pdf.rectangles.filter((rect) => rect.x === 122.5 && rect.width === 74)
    const lastFrame = accessoryFrames[accessoryFrames.length - 1]
    expect(lastFrame.y + lastFrame.height).toBeLessThanOrEqual(160)
    pdf.splitText.mockImplementation((text) => text.startsWith('Zubehör:') ? ['Zubehör: Eins', ...Array(12).fill('Weiter')] : text.split('\n'))
    await expect(downloadWorkOrder(200, 200, 'none', surface, image, { ...details(), accessories: 'Eins' }))
      .rejects.toThrow('Die Angaben passen nicht auf die erste Seite')
    pdf.splitText.mockImplementation((text) => text.startsWith('Zubehör:') ? Array(40).fill('Zu lang') : text.split('\n'))
    await expect(downloadWorkOrder(200, 200, 'none', surface, image, { ...details(), accessories: 'Zu lang' }))
      .rejects.toThrow('Die Angaben passen nicht auf die erste Seite')
  })

  it('führt die modellierten Rahmen, Lamellen und beidseitigen Halter korrekt auf', () => {
    const cuts = workOrderCuts(1000, 1000)
    const frame = cuts.filter((cut) => cut.section === 'frame')
    expect(frame.map((cut) => cut.position)).toEqual(['links', 'rechts', 'unten', 'oben'])
    expect(frame.every((cut) => cut.quantity === 1 && cut.length !== null && Math.abs(cut.length - 1000 - MITER_ALLOWANCE) < 1e-8)).toBe(true)
    expect(cuts).toEqual(expect.arrayContaining([
      expect.objectContaining({ part: '411 Anfangslamelle oben', articleNumber: 'L.033.02', quantity: 1, length: slatLength(1000) }),
      expect.objectContaining({ part: '411 Lamelle', articleNumber: 'L.033.01', quantity: 27, length: slatLength(1000) }),
      expect.objectContaining({ part: '411 Endlamelle lang', articleNumber: 'L.033.04', quantity: 1, length: slatLength(1000) }),
    ]))
    const holders = holderPlacements(1000)
    const holderCuts = cuts.filter((cut) => cut.part === 'Halter eloxiert')
    expect(holderCuts).toEqual([expect.objectContaining({ length: null, quantity: holders.length * 2 })])
  })

  it('ordnet bei unterschiedlichen Maßen die richtigen Rahmenlängen den Seiten zu', () => {
    const frame = workOrderCuts(1000, 200).filter((cut) => cut.section === 'frame')
    for (const cut of frame) {
      expect(cut.length).not.toBeNull()
      if (cut.length === null) throw new Error('Rahmenlänge fehlt')
      expect(cut.length).toBeCloseTo((cut.position === 'links' || cut.position === 'rechts' ? 200 : 1000) + MITER_ALLOWANCE)
      expect(cut.quantity).toBe(1)
      expect(cut.articleNumber).toBe(cut.position === 'links' || cut.position === 'rechts' ? '10B' : '10A')
    }
  })

  it.each([
    [200, '411 Endlamelle lang', 'L.033.04'],
    [214, '411 Endlamelle kurz', 'L.033.03'],
    [221, null, null],
  ])('führt bei Höhe %s mm nur die gewählte Endlamelle auf', (height, expected, articleNumber) => {
    const cuts = workOrderCuts(300, height)
    const endSlats = cuts.filter((cut) => cut.part.startsWith('411 Endlamelle'))
    expect(endSlats.map((cut) => cut.part)).toEqual(expected ? [expected] : [])
    expect(endSlats.map((cut) => cut.articleNumber)).toEqual(articleNumber ? [articleNumber] : [])
  })
})

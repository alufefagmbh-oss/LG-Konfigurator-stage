import { describe, expect, it } from 'vitest'
import { newPriceSettings } from './pricing'
import { parsePriceFile, parseProjectFile, priceFile, projectFile } from './projectFile'
import type { ProjectData } from './projectFile'
import { POWDER_COLORS } from './surface'
import { newWorkOrderDetails } from './workOrderData'

const project: ProjectData = {
  model: 'Renson LG 411', width: '2000', height: '1000', wireGrid: 'vsg',
  surface: { kind: 'powder', anodized: 'E2/C34', powder: POWDER_COLORS[0], custom: '' },
  workOrderDetails: { ...newWorkOrderDetails(new Date(2025, 0, 1)), project: 'Testprojekt', quantity: '3' },
  prices: { ...newPriceSettings(), frameDrilled: '50,25' },
}

describe('Projekt- und Preisdateien', () => {
  it('stellt alle Projektangaben einschließlich Preisstand wieder her', () => {
    expect(parseProjectFile(projectFile(project))).toEqual(project)
    expect(parsePriceFile(priceFile(project.prices))).toEqual(project.prices)
  })

  it('weist fremde Formate, unbekannte Auswahlen und beschädigte Preise zurück', () => {
    const content = JSON.parse(projectFile(project))
    content.version = 2
    expect(() => parseProjectFile(JSON.stringify(content))).toThrow('Projektdatei')
    content.version = 1
    content.project.wireGrid = 'unbekannt'
    expect(() => parseProjectFile(JSON.stringify(content))).toThrow('Auswahl')
    expect(() => parsePriceFile(projectFile(project))).toThrow('Preiskonfiguration')
    expect(() => priceFile({ ...project.prices, holder: '-5' })).toThrow('Halter')
  })
})

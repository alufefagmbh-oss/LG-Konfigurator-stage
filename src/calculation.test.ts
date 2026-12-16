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

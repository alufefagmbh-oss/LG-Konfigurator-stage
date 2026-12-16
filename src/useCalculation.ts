import { useEffect, useState } from 'react'
import type { Surface } from './surface'
import type { WireGrid } from './wireGrid'
import { calculationIdle, calculationNetworkError, calculationRequestBody, parseCalculationResponse } from './calculation'
import type { CalculationState } from './calculation'

export function useCalculation(
  width: number | null,
  height: number | null,
  wireGrid: WireGrid,
  surface: Surface,
  quantity: string,
  accessories: string,
  dimensionError: string | null,
): CalculationState {
  const [state, setState] = useState<CalculationState>(() => calculationIdle('Bitte gültige Maße eingeben.'))

  useEffect(() => {
    if (width === null || height === null || dimensionError) {
      setState(calculationIdle(dimensionError || 'Bitte gültige Maße eingeben.'))
      return
    }
    // Keep showing the last good result/error while a new one is in flight,
    // instead of flashing "Bitte gültige Maße eingeben." on every keystroke.
    setState((previous) => (previous.calculation ? previous : calculationIdle('Kalkulation wird geladen …')))
    const controller = new AbortController()
    const timer = setTimeout(() => {
      fetch('/api/calculate-price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(calculationRequestBody(width, height, wireGrid, surface, quantity, accessories)),
        signal: controller.signal,
      })
        .then(parseCalculationResponse)
        .then(setState)
        .catch((reason) => {
          if (controller.signal.aborted) return
          setState(calculationNetworkError(reason))
        })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [width, height, wireGrid, surface, quantity, accessories, dimensionError])

  return state
}

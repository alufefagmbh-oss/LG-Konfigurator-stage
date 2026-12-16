import { useEffect, useRef, useState } from 'react'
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
): CalculationState & { stale: boolean } {
  const [state, setState] = useState<CalculationState>(() => calculationIdle('Bitte gültige Maße eingeben.'))
  // Tracks the request key that the currently stored `state.calculation` was resolved from,
  // so a render with newer inputs can be flagged as stale before the new result lands.
  const resolvedKeyRef = useRef<string | null>(null)

  const currentKey = width === null || height === null
    ? null
    : JSON.stringify(calculationRequestBody(width, height, wireGrid, surface, quantity, accessories))

  useEffect(() => {
    if (width === null || height === null || dimensionError) {
      setState(calculationIdle(dimensionError || 'Bitte gültige Maße eingeben.'))
      return
    }
    // Keep showing the last good result/error while a new one is in flight,
    // instead of flashing "Bitte gültige Maße eingeben." on every keystroke.
    setState((previous) => (previous.calculation ? previous : calculationIdle('Kalkulation wird geladen …')))
    const controller = new AbortController()
    const key = JSON.stringify(calculationRequestBody(width, height, wireGrid, surface, quantity, accessories))
    const timer = setTimeout(() => {
      fetch('/api/calculate-price', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(calculationRequestBody(width, height, wireGrid, surface, quantity, accessories)),
        signal: controller.signal,
      })
        .then(parseCalculationResponse)
        .then((result) => {
          resolvedKeyRef.current = key
          setState(result)
        })
        .catch((reason) => {
          if (controller.signal.aborted) return
          setState(calculationNetworkError(reason))
        })
    }, 400)
    return () => { clearTimeout(timer); controller.abort() }
  }, [width, height, wireGrid, surface, quantity, accessories, dimensionError])

  return { ...state, stale: state.calculation !== null && resolvedKeyRef.current !== currentKey }
}

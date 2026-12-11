import { Color } from 'three'
import powderColors from './powderColors.json'

export type SurfaceKind = 'blank' | 'anodized' | 'powder' | 'custom'
export type AnodizedCode = 'E2/C34' | 'E2/EV1' | 'E6/C34' | 'E6/EV1'
export interface PowderColor { name: string; gloss: string; color: string }

export const SURFACE_KINDS: Record<SurfaceKind, string> = {
  blank: 'Blank',
  anodized: 'Eloxiert',
  powder: 'Pulverbeschichtet',
  custom: 'Eingabe',
}

export const ANODIZED_OPTIONS: Record<AnodizedCode, string> = {
  'E2/C34': 'Dunkelbronze, gebürstet',
  'E2/EV1': 'Natur, gebürstet',
  'E6/C34': 'Dunkelbronze, gebeizt',
  'E6/EV1': 'Natur, gebeizt',
}

export const POWDER_COLORS: PowderColor[] = powderColors
export const BLANK_COLOR = '#b4b8bc'

export interface Surface {
  kind: SurfaceKind
  anodized: AnodizedCode
  powder: PowderColor
  custom: string
}

export function surfaceLabel(surface: Surface): string {
  if (surface.kind === 'anodized') return `Eloxiert: ${surface.anodized} – ${ANODIZED_OPTIONS[surface.anodized]}`
  if (surface.kind === 'powder') return `Pulverbeschichtet: ${surface.powder.name} - ${surface.powder.gloss}`
  if (surface.kind === 'custom') return `Eingabe: ${surface.custom.trim() || 'nicht angegeben'}`
  return 'Blank'
}

export function surfaceColor(surface: Surface): string {
  if (surface.kind === 'powder') return surface.powder.color
  if (surface.kind === 'anodized' && surface.anodized.endsWith('/C34')) return '#766253'
  return BLANK_COLOR
}

export function previewMaterialColor(color: string): Color {
  return new Color(color).convertLinearToSRGB().lerp(new Color('white'), 0.16).convertSRGBToLinear()
}

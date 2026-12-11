export function parseDimension(value: string): number | null {
  if (!value.trim()) return null
  const dimension = Number(value)
  return Number.isFinite(dimension) && dimension > 0 ? dimension : null
}

export function formatDimension(value: number): string {
  return new Intl.NumberFormat('de-DE', { maximumFractionDigits: 20 }).format(value)
}

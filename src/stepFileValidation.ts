export function validateStepFile(bytes: Uint8Array, minimumComponents: number): void {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const dataMarker = '\nDATA;'
  const dataStart = text.indexOf(dataMarker)
  const dataEnd = text.lastIndexOf('ENDSEC;')
  if (!text.startsWith('ISO-10303-21;') || !text.includes('\nHEADER;') ||
      dataStart < 0 || dataEnd <= dataStart ||
      !/^ENDSEC;\s*END-ISO-10303-21;\s*$/.test(text.slice(dataEnd))) {
    throw new Error('Die STEP-Datei hat eine ungültige Dateistruktur.')
  }

  const data = text.slice(dataStart + dataMarker.length, dataEnd)
  const tokens = /'(?:[^']|'')*'|\/\*[\s\S]*?\*\/|#\d+|[A-Za-z_][A-Za-z_0-9]*|[();=]/g
  const definitions = new Set<number>()
  const references = new Set<number>()
  let state: 'id' | 'equals' | 'body' = 'id'
  let depth = 0
  let lastEnd = 0
  let components = 0
  let hasSolid = false
  let hasType = false
  let hasArguments = false
  let token: RegExpExecArray | null
  while ((token = tokens.exec(data)) !== null) {
    const gap = data.slice(lastEnd, token.index)
    if (!(state === 'body' ? /^[\s,.$*+\-0-9/]*$/ : /^\s*$/).test(gap)) {
      throw new Error('Die STEP-Datei enthält ungültige Zeichen.')
    }
    lastEnd = tokens.lastIndex
    const value = token[0]
    if (value.startsWith('/*')) continue
    if (state === 'id') {
      if (!/^#\d+$/.test(value)) throw new Error('Die STEP-Datei enthält eine ungültige Objektdefinition.')
      const id = Number(value.slice(1))
      if (!Number.isSafeInteger(id) || id < 1 || definitions.has(id)) throw new Error('Die STEP-Datei enthält ungültige Objektnummern.')
      definitions.add(id)
      state = 'equals'
    } else if (state === 'equals') {
      if (value !== '=') throw new Error('Die STEP-Datei enthält eine unvollständige Objektdefinition.')
      state = 'body'
      hasType = false
      hasArguments = false
    } else if (value === '(') {
      hasArguments = true
      depth++
    } else if (value === ')') {
      if (--depth < 0) throw new Error('Die STEP-Datei enthält unausgeglichene Klammern.')
    } else if (value === ';') {
      if (depth !== 0 || !hasType || !hasArguments) throw new Error('Die STEP-Datei enthält eine unvollständige Objektdefinition.')
      state = 'id'
    } else if (value.startsWith('#')) {
      references.add(Number(value.slice(1)))
    } else if (/^[A-Za-z_]/.test(value)) {
      hasType = true
      if (value === 'NEXT_ASSEMBLY_USAGE_OCCURRENCE') components++
      if (value === 'MANIFOLD_SOLID_BREP' || value === 'BREP_WITH_VOIDS') hasSolid = true
    }
  }
  if (state !== 'id' || depth !== 0 || !/^\s*$/.test(data.slice(lastEnd)) ||
      !hasSolid || components < minimumComponents) {
    throw new Error('Die STEP-Datei enthält nicht alle erwarteten Bauteile.')
  }
  for (const reference of references) {
    if (!definitions.has(reference)) throw new Error('Die STEP-Datei enthält einen ungültigen Objektverweis.')
  }
}

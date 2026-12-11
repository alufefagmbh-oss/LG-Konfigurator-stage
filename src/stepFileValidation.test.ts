import { describe, expect, it } from 'vitest'
import { validateStepFile } from './stepFileValidation'

const encode = (data: string) => new TextEncoder().encode(`ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\n${data}\nENDSEC;\nEND-ISO-10303-21;\n`)

describe('Schnelle STEP-Prüfung', () => {
  const data = "#1 = MANIFOLD_SOLID_BREP('quote '' #99;',#2);\n#2 = NEXT_ASSEMBLY_USAGE_OCCURRENCE('',#1);"

  it('akzeptiert vollständige Objektverweise, Zeichenketten und Kommentare', () => {
    expect(() => validateStepFile(encode(`/* #999 */\n${data}`), 1)).not.toThrow()
  })

  it('erkennt fehlende Bauteile, ungültige Verweise und abgeschnittene Dateien', () => {
    expect(() => validateStepFile(encode(data), 2)).toThrow()
    expect(() => validateStepFile(encode(data.replace('#2);', '#3);')), 1)).toThrow()
    expect(() => validateStepFile(encode(data.replace('#2);', '#2;')), 1)).toThrow()
    expect(() => validateStepFile(encode(data.replace('#2 =', '#1 =')), 1)).toThrow()
    expect(() => validateStepFile(encode(data.replace('#2 =', '#2 99 =')), 1)).toThrow()
    expect(() => validateStepFile(encode(data.replace('NEXT_ASSEMBLY_USAGE_OCCURRENCE', 'NEXT_ASSEMBLY_USAGE_OCCURRENCE@')), 1)).toThrow()
    expect(() => validateStepFile(new TextEncoder().encode('ISO-10303-21;'), 1)).toThrow()
  })
})

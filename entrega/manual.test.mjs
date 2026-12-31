// El manual de cada paquete no puede nombrar lo que ese paquete no trae (docs/PAQUETES.md).
import { describe, expect, it } from 'vitest'
import { aHtml, filtrar, leerManual } from './manual.mjs'

const SOLO_COMPLETO = /mercado pago|pago online|pagada|reportes|clientes y reportes|su ficha/i
const DESDE_MOSTRADOR = /stock|excel|planilla|movimientos|mostrador/i
const manual = (paquete) => filtrar(leerManual(), paquete)

describe('manual por paquete', () => {
  it('Vidriera no nombra stock, planilla ni lo del Completo', () => {
    expect(manual('vidriera')).not.toMatch(DESDE_MOSTRADOR)
    expect(manual('vidriera')).not.toMatch(SOLO_COMPLETO)
    expect(manual('vidriera')).toContain('## Cuando no hay más')
  })

  it('Mostrador tiene stock y planilla, y no lo del Completo', () => {
    expect(manual('mostrador')).not.toMatch(SOLO_COMPLETO)
    expect(manual('mostrador')).toContain('Conté el local')
    expect(manual('mostrador')).toContain('Subir planilla editada')
    expect(manual('mostrador')).not.toContain('## Cuando no hay más')
  })

  it('Completo tiene pago online, clientes y reportes', () => {
    expect(manual('completo')).toContain('## Pago online')
    expect(manual('completo')).toContain('## Clientes y reportes')
    expect(manual('completo')).toContain('Conté el local')
    expect(manual('completo')).not.toContain('Borrar los datos del cliente')
  })

  it.each(['vidriera', 'mostrador', 'completo'])(
    '%s: sin marcas ni markdown sueltos',
    (paquete) => {
      expect(manual(paquete)).not.toContain('<!--')
      expect(aHtml(manual(paquete))).not.toMatch(/\*\*|^#|\| /m)
    }
  )

  it('una marca mal escrita no pasa de largo', () => {
    expect(() => filtrar('Hola <!-- vidrera -->', 'completo')).toThrow(/vidrera/)
  })
})

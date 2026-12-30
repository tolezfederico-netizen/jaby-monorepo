import { describe, expect, it } from 'vitest'
import { BAR_SECTIONS, getSection, MENU, MORE_SECTIONS } from './sections'

describe('secciones del menú', () => {
  it.each([
    ['/', 'Inicio'],
    ['/orders', 'Reservas'],
    ['/orders/123', 'Reservas'],
    ['/orders/historial', 'Reservas'],
    ['/arrepentimientos', 'Reservas'],
    ['/products', 'Productos'],
    ['/products/nuevo', 'Productos'],
    ['/categories', 'Productos'],
    ['/stock/movimientos', 'Stock'],
    ['/settings', 'Configuración'],
    ['/settings/avisos', 'Configuración'],
  ])('%s es de %s', (path, label) => {
    expect(getSection(path)?.label).toBe(label)
  })

  it('una dirección parecida no es de la sección', () => {
    expect(getSection('/orders-viejas')).toBeUndefined()
  })

  it('en el celular se llega a todas, sin repetir', () => {
    const all = MENU.flatMap((group) => group.sections)
    expect([...BAR_SECTIONS, ...MORE_SECTIONS]).toHaveLength(all.length)
    expect(new Set([...BAR_SECTIONS, ...MORE_SECTIONS])).toEqual(new Set(all))
  })
})

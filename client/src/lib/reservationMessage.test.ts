import { describe, expect, it } from 'vitest'
import {
  buildQuestionMessage,
  buildReservationMessage,
  getStoreWhatsAppUrl,
} from './reservationMessage'

const LINEA = '─────────────────'

const retiro = {
  orderNumber: 86,
  modality: 'pickup' as const,
  items: [{ product_name: 'Papas', quantity: 2, subtotal: 1000 }],
  total: 1000,
  deliveryCost: 0,
  showPrices: true,
}
const envio = { ...retiro, modality: 'delivery' as const, total: 1700, deliveryCost: 700 }

// formatPrice usa un espacio duro después del signo
const texto = (mensaje: string) => mensaje.replace(/\u00a0/g, ' ').split('\n')

describe('mensaje de la reserva', () => {
  it('desde el checkout lleva los datos de quien reserva y suma el envío una sola vez', () => {
    const mensaje = buildReservationMessage({
      ...envio,
      customerName: 'Ana',
      address: 'Calle 123',
      notes: 'Sin timbre',
    })
    expect(texto(mensaje)).toEqual([
      'Reserva #0086',
      'Nombre: Ana',
      'Modalidad: Delivery',
      'Dirección: Calle 123',
      'Notas: Sin timbre',
      LINEA,
      expect.stringMatching(/^• 2x Papas — \$ ?1\.000/),
      LINEA,
      expect.stringMatching(/^Subtotal: \$ ?1\.000/),
      expect.stringMatching(/^Costo de envío: \$ ?700/),
      expect.stringMatching(/^Total estimado: \$ ?1\.700/),
      'Pago: al recibir',
    ])
  })

  it('desde el seguimiento no deja renglones vacíos por los datos que faltan', () => {
    expect(texto(buildReservationMessage(retiro))).toEqual([
      'Reserva #0086',
      'Modalidad: Retiro en local',
      LINEA,
      expect.stringMatching(/^• 2x Papas — \$ ?1\.000/),
      LINEA,
      expect.stringMatching(/^Total estimado: \$ ?1\.000/),
      'Pago: al retirar en el local',
    ])
  })

  it('con los precios ocultos no muestra ningún importe', () => {
    expect(buildReservationMessage({ ...envio, showPrices: false })).not.toContain('$')
  })

  it('la consulta solo lleva el número', () => {
    expect(buildQuestionMessage(86)).toBe('¡Hola! Te escribo por mi reserva #0086.')
  })

  it('el link va al número del local; sin número no hay link', () => {
    expect(getStoreWhatsAppUrl('11 2345-6789', 'a b')).toBe(
      'https://wa.me/5491123456789?text=a%20b'
    )
    expect(getStoreWhatsAppUrl('', 'a')).toBeNull()
    expect(getStoreWhatsAppUrl(undefined, 'a')).toBeNull()
  })
})

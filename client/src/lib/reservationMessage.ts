import { formatPrice, getOrderAmounts, toWhatsAppNumber } from '@jaby/shared'
import type { OrderModalityType } from '@jaby/shared'

/** Textos de WhatsApp que el cliente le manda al local. */

interface ReservationMessage {
  orderNumber: number
  modality: OrderModalityType
  /** Los datos personales solo están al terminar el checkout: el seguimiento no los tiene. */
  customerName?: string
  address?: string
  notes?: string
  items: Array<{ product_name: string; quantity: number; subtotal: number }>
  /** Incluye el envío. */
  total: number
  deliveryCost: number
  showPrices: boolean
}

export function padOrderNumber(n: number): string {
  return String(n).padStart(4, '0')
}

export function buildReservationMessage(reservation: ReservationMessage): string {
  const { modality, showPrices } = reservation
  const lines: string[] = [`Reserva #${padOrderNumber(reservation.orderNumber)}`]

  if (reservation.customerName) lines.push(`Nombre: ${reservation.customerName}`)
  lines.push(`Modalidad: ${modality === 'delivery' ? 'Delivery' : 'Retiro en local'}`)
  if (modality === 'delivery' && reservation.address) {
    lines.push(`Dirección: ${reservation.address}`)
  }
  if (reservation.notes) lines.push(`Notas: ${reservation.notes}`)

  lines.push('─────────────────')

  for (const item of reservation.items) {
    const line = `• ${item.quantity}x ${item.product_name}`
    lines.push(showPrices && item.subtotal > 0 ? `${line} — ${formatPrice(item.subtotal)}` : line)
  }

  lines.push('─────────────────')

  if (showPrices) {
    const { subtotal, deliveryCost, total } = getOrderAmounts({
      total: reservation.total,
      delivery_cost: reservation.deliveryCost,
    })
    if (modality === 'delivery' && deliveryCost > 0) {
      lines.push(`Subtotal: ${formatPrice(subtotal)}`)
      lines.push(`Costo de envío: ${formatPrice(deliveryCost)}`)
    }
    lines.push(`Total estimado: ${formatPrice(total)}`)
  }

  lines.push(`Pago: ${modality === 'delivery' ? 'al recibir' : 'al retirar en el local'}`)

  return lines.join('\n')
}

/** Consulta por una reserva que el local ya vio. */
export function buildQuestionMessage(orderNumber: number): string {
  return `¡Hola! Te escribo por mi reserva #${padOrderNumber(orderNumber)}.`
}

/** Link de WhatsApp al local, o null si no cargó su número. */
export function getStoreWhatsAppUrl(
  storeNumber: string | null | undefined,
  text: string
): string | null {
  const number = toWhatsAppNumber(storeNumber)
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : null
}

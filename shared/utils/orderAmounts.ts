/**
 * Importes de una reserva. `total` ya incluye el envío: el subtotal se despeja
 * restando y el envío nunca se vuelve a sumar.
 */
export function getOrderAmounts(order: { total: number; delivery_cost?: number | null }) {
  const deliveryCost = order.delivery_cost ?? 0
  return { subtotal: order.total - deliveryCost, deliveryCost, total: order.total }
}

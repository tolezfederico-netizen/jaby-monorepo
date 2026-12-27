/**
 * Pagar online o pedir un envío es comprar a distancia: aplica el derecho de arrepentimiento y
 * tiene que estar el botón. Los textos dependen de cuál de los dos ofrece la tienda.
 */
interface DistanceSaleConfig {
  delivery_enabled: boolean
  mercadopago_enabled: boolean
}

export function getDistanceSale(config: DistanceSaleConfig | null | undefined) {
  const online = config?.mercadopago_enabled === true
  const delivery = config?.delivery_enabled === true
  return {
    applies: online || delivery,
    /** Quién puede arrepentirse. */
    scope: !delivery
      ? 'Si pagaste online'
      : online
        ? 'Si pagaste online o pediste delivery'
        : 'Si pediste delivery',
    /** Desde cuándo corre el plazo: "desde que … los productos". */
    receives: !delivery ? 'retirás' : online ? 'retirás o recibís' : 'recibís',
  }
}

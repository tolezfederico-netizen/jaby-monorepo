import {
  getDeliveryCut,
  formatPrice,
  getDistanceSale,
  getStatusLabel,
  getTodayHours,
  isSoldOut,
  type CategoryType,
  type ProductType,
  type StoreConfigType,
} from '@jaby/shared'
import { getAlcoholHours } from '../lib/alcohol'
import { isOnlinePaymentAvailable } from '../lib/onlinePayment'

// Lo que cuenta la portada animada, según lo que ofrece cada comercio: lo que no tiene (delivery,
// pago online, productos para mayores) no se nombra. Las reglas de fondo están en docs/PAGO-ONLINE.md.

export interface StoreOffer {
  hasDelivery: boolean
  /** Se puede pagar online al menos el retiro. */
  paysOnline: boolean
  paysDeliveryOnline: boolean
}

export function getStoreOffer(config: StoreConfigType | null | undefined): StoreOffer {
  const hasDelivery = config?.delivery_enabled ?? false
  return {
    hasDelivery,
    paysOnline: isOnlinePaymentAvailable(config, 'pickup'),
    paysDeliveryOnline: hasDelivery && isOnlinePaymentAvailable(config, 'delivery'),
  }
}

const DAY = 24 * 60

/** El horario de delivery de hoy, o que ya no hay si el comercio lo cortó por lo que queda del día. */
export function getTodayDelivery(config: StoreConfigType, now: number): string {
  const cut = getDeliveryCut(config, now)
  const tomorrow = (Math.floor(now / DAY) + 1) * DAY
  return cut !== null && cut >= tomorrow
    ? 'por hoy no hay más'
    : getTodayHours(config.delivery_schedule, now)
}

/** "al retirar", "al retirar o al recibir", "al retirar, al recibir u online". */
export function getPayMoments({ hasDelivery, paysOnline }: StoreOffer): string {
  if (!paysOnline) return hasDelivery ? 'al retirar o al recibir' : 'al retirar'
  return hasDelivery ? 'al retirar, al recibir u online' : 'al retirar u online'
}

export interface StoreFact {
  title: string
  text: string
}

/** Entrega, pago y horario, para la ficha de un producto. */
export function getStoreFacts(config: StoreConfigType, now: number): StoreFact[] {
  const offer = getStoreOffer(config)
  const { delivery_cost: cost, delivery_minimum_order: minimum, show_prices } = config
  const delivery = [
    // Con los precios ocultos no se dice ningún importe
    offer.hasDelivery && show_prices && `envío ${cost > 0 ? formatPrice(cost) : 'sin cargo'}`,
    offer.hasDelivery && show_prices && minimum > 0 && `mínimo ${formatPrice(minimum)}`,
  ]
  return [
    {
      title: offer.hasDelivery ? 'Retiro o delivery' : 'Retiro en el local',
      text: [config.address, ...delivery].filter(Boolean).join(' · '),
    },
    { title: `Pagás ${getPayMoments(offer)}`, text: 'Reservar no te obliga a pagar' },
    ...(config.is_app_active
      ? [
          {
            title: 'Horario del local',
            text: `Hoy ${getTodayHours(config.business_schedule, now)}`,
          },
        ]
      : []),
  ].filter((fact) => fact.text)
}

export function getHeroText(offer: StoreOffer): string {
  return offer.paysOnline
    ? `Elegís acá, reservás y pagás como prefieras: ${offer.hasDelivery ? 'al retirar, al recibir' : 'al retirar'} u online con Mercado Pago.`
    : `Elegís acá, mandás la reserva por WhatsApp y pagás ${getPayMoments(offer)}.`
}

export type DayMoment = 'dia' | 'atardecer' | 'noche'

/** Para el cielo de la cuadra. `now` son los minutos de getArgentinaNow. */
export function getDayMoment(now: number): DayMoment {
  const hour = Math.floor((now % DAY) / 60)
  if (hour >= 7 && hour < 18) return 'dia'
  return hour >= 18 && hour < 20 ? 'atardecer' : 'noche'
}

interface StoreStatus {
  /** Toma reservas: puede estar cerrado por horario y seguir activa. */
  isAppActive: boolean
  isStoreOpen: boolean
  /** "a las 23 hs". Null = no cierra o no está abierto. */
  closesAt: string | null
  /** "mañana a las 9 hs". Null = no se sabe. */
  reopensAt: string | null
}

/** "Abierto · cierra a las 23 hs", "En pausa · vuelve el lunes a las 9 hs". */
export function getStatusText({ isAppActive, isStoreOpen, closesAt, reopensAt }: StoreStatus) {
  if (!isAppActive) return reopensAt ? `En pausa · vuelve ${reopensAt}` : 'En pausa por ahora'
  if (isStoreOpen) return closesAt ? `Abierto · cierra ${closesAt}` : 'Abierto'
  return reopensAt ? `Cerrado · abre ${reopensAt}` : 'Cerrado por ahora'
}

/** Corto: en el celular, abajo están la vidriera y el cartel de cómo se paga. */
export function getReturnText({ hasDelivery }: StoreOffer): string {
  return `Te avisan cuando está lista: la retirás en el local${hasDelivery ? ' o te la llevan' : ''}.`
}

/** Los pasos que se ven en el seguimiento, con los mismos nombres. */
export function getReturnSteps({ hasDelivery }: StoreOffer): string[] {
  return [
    getStatusLabel('confirmed', 'pickup'),
    getStatusLabel('in_progress', 'pickup'),
    ...(hasDelivery ? [getStatusLabel('in_progress', 'delivery')] : []),
  ]
}

/** Para el ejemplo del mensaje: con stock y, si se puede, sin nada para mayores de 18. */
export function getSampleProducts(
  products: ProductType[],
  categories: CategoryType[]
): ProductType[] {
  const available = products.filter((product) => product.is_active && !isSoldOut(product))
  const forEveryone = available.filter(
    ({ category_id }) => categories.find(({ id }) => id === category_id)?.age_restriction === 'none'
  )
  return (forEveryone.length ? forEveryone : available).slice(0, 2)
}

export interface Question {
  q: string
  a: string
  /** Página para seguir. */
  link?: { to: string; label: string }
}

function getPaymentQuestion({ hasDelivery, paysOnline, paysDeliveryOnline }: StoreOffer): Question {
  if (!paysOnline) {
    return {
      q: '¿Tengo que pagar online?',
      a: `No. Reservás sin pagar y pagás cuando la retirás${hasDelivery ? ' o cuando te la entregan' : ''}. La reserva no te obliga a pagar.`,
    }
  }
  return {
    q: '¿Cómo pago?',
    a: [
      `Como prefieras: ${hasDelivery ? 'al retirar, al recibir' : 'al retirar'} u online con Mercado Pago.`,
      hasDelivery && !paysDeliveryOnline ? 'El delivery se paga al recibirlo.' : '',
      'Si elegís pagar online tenés 15 minutos para hacerlo: si no, la reserva se cancela sola.',
    ]
      .filter(Boolean)
      .join(' '),
  }
}

function getAdultQuestion(
  config: StoreConfigType,
  categories: CategoryType[],
  { hasDelivery }: StoreOffer
): Question[] {
  const restrictions = categories.map(({ age_restriction }) => age_restriction)
  const hasAlcohol = restrictions.includes('alcohol')
  if (!hasAlcohol && !restrictions.includes('adults')) return []

  const hours = [
    { label: 'para retirar', range: getAlcoholHours(config, 'pickup') },
    { label: 'para delivery', range: hasDelivery ? getAlcoholHours(config, 'delivery') : null },
  ]
    .filter(({ range }) => range)
    .map(({ label, range }) => `${label}, de ${range?.open} a ${range?.close}`)
    .join('; ')

  return [
    {
      q: '¿Qué pasa con los productos para mayores de 18?',
      a: `Al reservarlos te pedimos que confirmes que sos mayor de edad.${
        hasAlcohol && hours ? ` Las bebidas alcohólicas tienen horario: ${hours}.` : ''
      }`,
    },
  ]
}

/** Las preguntas de la "charla de vereda". */
export function getQuestions(config: StoreConfigType, categories: CategoryType[]): Question[] {
  const offer = getStoreOffer(config)
  const { hasDelivery } = offer
  const sale = getDistanceSale(config)

  return [
    getPaymentQuestion(offer),
    {
      q: '¿Necesito crear una cuenta?',
      a: `No. Solo te pedimos tu nombre y tu teléfono${hasDelivery ? ', y la dirección si es con delivery' : ''}.`,
    },
    {
      q: '¿Cómo sé que mi reserva está lista?',
      a: `Te avisamos por WhatsApp. Además, cada reserva tiene su página, donde ves si está confirmada${hasDelivery ? ', lista o en camino' : ' o lista'}.`,
    },
    ...(hasDelivery
      ? [
          {
            q: '¿Hacen envíos?',
            a: 'Sí, dentro de las zonas de cobertura y en el horario de delivery. Los ves en “Horarios y ubicación”.',
          },
        ]
      : []),
    ...(config.show_prices
      ? [
          {
            q: '¿El precio puede cambiar?',
            a: `El que vale es el de tu reserva al confirmarla, y se mantiene hasta que la ${hasDelivery ? 'retirás o la recibís' : 'retirás'}.`,
          },
        ]
      : []),
    {
      q: '¿Qué pasa si algo se agotó?',
      a: 'Está marcado en el catálogo y no se puede reservar. Si quedan pocas unidades, también lo ves.',
    },
    ...getAdultQuestion(config, categories, offer),
    {
      q: '¿Puedo repetir una reserva anterior?',
      a: 'Sí. Si ya reservaste desde este dispositivo, en el catálogo vas a ver tu última reserva con un botón para repetirla.',
    },
    ...(sale.applies
      ? [
          {
            q: '¿Y si me arrepiento?',
            a: `${sale.scope}, tenés 10 días corridos desde que ${sale.receives} los productos.`,
            link: { to: '/arrepentimiento', label: 'Botón de arrepentimiento' },
          },
        ]
      : []),
  ]
}

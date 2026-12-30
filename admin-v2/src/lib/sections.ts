// El menú: tres grupos de tres (docs/HANDOFF-admin-v2.md, "Menú aprobado")

export interface Tab {
  to: string
  label: string
}

export interface Section extends Tab {
  /** Pantallas que viven adentro de la sección. La primera es la propia sección. */
  tabs?: readonly Tab[]
}

export const WITHDRAWALS_PATH = '/arrepentimientos'

const HOME: Section = { to: '/', label: 'Inicio' }
export const ORDERS: Section = {
  to: '/orders',
  label: 'Reservas',
  tabs: [
    { to: '/orders', label: 'Por atender' },
    { to: '/orders/listas', label: 'Listas y en camino' },
    { to: '/orders/historial', label: 'Historial' },
    { to: WITHDRAWALS_PATH, label: 'Arrepentimientos' },
  ],
}
export const STOCK: Section = {
  to: '/stock',
  label: 'Stock',
  tabs: [
    { to: '/stock', label: 'Qué hay' },
    { to: '/stock/movimientos', label: 'Últimos movimientos' },
  ],
}
export const PRODUCTS: Section = {
  to: '/products',
  label: 'Productos',
  tabs: [
    { to: '/products', label: 'Productos' },
    { to: '/categories', label: 'Categorías' },
  ],
}
export const PRICES: Section = {
  to: '/precios',
  label: 'Precios',
  tabs: [
    { to: '/precios', label: 'Cambiar' },
    { to: '/precios/historial', label: 'Historial' },
  ],
}
export const CUSTOMERS: Section = { to: '/customers', label: 'Clientes' }
export const REPORTS: Section = { to: '/reportes', label: 'Reportes' }
const SETTINGS: Section = {
  to: '/settings',
  label: 'Configuración',
  tabs: [
    { to: '/settings', label: 'Horarios' },
    { to: '/settings/delivery', label: 'Delivery' },
    { to: '/settings/avisos', label: 'Avisos' },
    { to: '/settings/datos', label: 'Datos' },
  ],
}

export const MENU: readonly { label: string; sections: readonly Section[] }[] = [
  { label: 'Hoy', sections: [HOME, ORDERS, STOCK] },
  {
    label: 'Catálogo',
    sections: [PRODUCTS, PRICES, { to: '/vidriera', label: 'Vidriera' }],
  },
  {
    label: 'Negocio',
    sections: [CUSTOMERS, REPORTS, SETTINGS],
  },
]

const SECTIONS = MENU.flatMap((group) => group.sections)

/** Las de la barra de abajo del celular; las demás van en "Más". */
export const BAR_SECTIONS: readonly Section[] = [HOME, ORDERS, STOCK, PRODUCTS]
export const MORE_SECTIONS = SECTIONS.filter((section) => !BAR_SECTIONS.includes(section))

const isWithin = (path: string, base: string) =>
  path === base || (base !== '/' && path.startsWith(`${base}/`))

/** La sección a la que pertenece una dirección, también si es una de sus pestañas. */
export function getSection(path: string): Section | undefined {
  return SECTIONS.find((section) =>
    (section.tabs ?? [section]).some((tab) => isWithin(path, tab.to))
  )
}

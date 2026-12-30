import type { OrderModalityType, OrderStatusType } from '@jaby/shared'

/** Un retiro listo entra en "Para hacer" recién a estas horas: antes solo le toca al cliente. */
export const PICKUP_LATE_HOURS = 2

/** Lo que espera hace más que esto va al final, para que no tape lo nuevo. */
const ABANDONED_DAYS = 30

const LABELS = {
  pending: 'Sin confirmar',
  confirmed: 'Por preparar',
  in_progress: 'Sin retirar',
} as const

type TodoStatus = keyof typeof LABELS

// Primero lo que el cliente todavía espera que le contesten
const PRIORITY: TodoStatus[] = ['pending', 'confirmed', 'in_progress']

interface TodoOrder {
  status: OrderStatusType
  modality: OrderModalityType
  is_archived?: boolean
  created_at?: string | null
  confirmed_at?: string | null
  in_progress_at?: string | null
}

export interface OrderTodo<T> {
  order: T
  status: TodoStatus
  label: string
  /** Desde cuándo espera. */
  since: string | null
}

function getTodo<T extends TodoOrder>(order: T, now: number): OrderTodo<T> | null {
  if (order.is_archived) return null
  const { status } = order
  if (status !== 'pending' && status !== 'confirmed' && status !== 'in_progress') return null

  // Las reservas viejas pueden no tener la fecha de su último paso
  const since =
    (status === 'in_progress' ? order.in_progress_at : null) ??
    (status !== 'pending' ? order.confirmed_at : null) ??
    order.created_at ??
    null

  if (status === 'in_progress') {
    if (order.modality !== 'pickup') return null
    const isLate = !since || now - new Date(since).getTime() >= PICKUP_LATE_HOURS * 60 * 60 * 1000
    if (!isLate) return null
  }

  return { order, status, label: LABELS[status], since }
}

/** Por qué hay que mirar un pago (vista payments_to_review). */
export const REVIEW_LABELS = {
  late: 'Pagó tarde',
  cancelled: 'Cancelada con pago',
  extra: 'Pagó dos veces',
  amount_mismatch: 'Pagó otro monto',
} as const

/**
 * Lo que espera una acción del local: por tipo y, dentro de cada uno, lo más
 * demorado primero. Lo abandonado, al final de todo.
 */
export function getOrderTodos<T extends TodoOrder>(
  orders: T[],
  now: number = Date.now()
): OrderTodo<T>[] {
  const abandonedBefore = now - ABANDONED_DAYS * 24 * 60 * 60 * 1000
  const waitingFrom = (todo: OrderTodo<T>) => new Date(todo.since ?? 0).getTime()
  const isAbandoned = (todo: OrderTodo<T>) => Number(waitingFrom(todo) < abandonedBefore)

  return orders
    .map((order) => getTodo(order, now))
    .filter((todo) => todo !== null)
    .sort(
      (a, b) =>
        isAbandoned(a) - isAbandoned(b) ||
        PRIORITY.indexOf(a.status) - PRIORITY.indexOf(b.status) ||
        waitingFrom(a) - waitingFrom(b)
    )
}

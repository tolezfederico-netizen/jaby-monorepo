import { z } from 'zod'
import { PHONE_HELP, PHONE_REGEX } from '../utils/phone'

// in_progress y completed se llaman distinto según la modalidad (shared/utils/orderStatus.ts).
// pending_payment: reserva online que todavía no se pagó. Pasa a pending cuando se acredita.
export const OrderStatusSchema = z.enum([
  'pending_payment',
  'pending',
  'confirmed',
  'in_progress',
  'completed',
  'cancelled',
])

export const OrderModalitySchema = z.enum(['pickup', 'delivery'])

export const PaymentMethodSchema = z.enum(['on_site', 'mercadopago'])

// Qué significa cada uno: docs/PAGO-ONLINE.md
export const PaymentStatusSchema = z.enum([
  'not_applicable',
  'pending',
  'rejected',
  'approved',
  'in_review',
  'refunded',
])

// Límites del pedido: mantener sincronizados con supabase/functions/create-order/index.ts
export const MAX_ITEM_QUANTITY = 99
export const MAX_ORDER_ITEMS = 50

const OrderItemCreateSchema = z.object({
  product_id: z.string().uuid(),
  product_name: z.string(),
  quantity: z.number().int().positive().max(MAX_ITEM_QUANTITY),
  unit_price: z.number(),
  subtotal: z.number(),
})

export const OrderSchema = z.object({
  id: z.string().uuid(),
  order_number: z.number(),
  modality: OrderModalitySchema,
  status: OrderStatusSchema,
  customer_name: z.string(),
  customer_phone: z.string().nullable().optional(),
  customer_address: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  total: z.number(),
  delivery_cost: z.number().nullable().optional(),
  is_archived: z.boolean().optional().default(false),
  created_at: z.string().nullable().optional(),
  confirmed_at: z.string().nullable().optional(),
  in_progress_at: z.string().nullable().optional(),
  completed_at: z.string().nullable().optional(),
  cancelled_at: z.string().nullable().optional(),
  // Con fecha, los datos personales se borraron al eliminar al cliente
  anonymized_at: z.string().nullable().optional(),
  payment_method: PaymentMethodSchema.default('on_site'),
  payment_status: PaymentStatusSchema.default('not_applicable'),
  payment_expires_at: z.string().nullable().optional(),
  paid_at: z.string().nullable().optional(),
  paid_amount: z.number().nullable().optional(),
  updated_at: z.string().nullable().optional(),
})

export const OrderCreateSchema = z.object({
  modality: OrderModalitySchema,
  customer_name: z.string().max(100, 'El nombre es demasiado largo'),
  // create-order además acepta otros formatos y los normaliza
  customer_phone: z.string().regex(PHONE_REGEX, PHONE_HELP),
  customer_address: z.string().max(200, 'La dirección es demasiado larga').optional(),
  notes: z.string().max(300, 'Las notas son demasiado largas').optional(),
  items: z.array(OrderItemCreateSchema).max(MAX_ORDER_ITEMS),
  total: z.number(),
  delivery_cost: z.number().optional(),
  marketing_consent: z.boolean().optional(),
  // Declara ser mayor de 18. Lo exige create_order si puede haber alcohol; no se guarda
  is_adult: z.boolean().optional(),
  // La misma en cada reintento: create-order devuelve la reserva ya creada (client/src/lib/attemptKey.ts)
  attempt_key: z.string().uuid().optional(),
  // Sin este campo, se paga al retirar o al recibir
  payment_method: PaymentMethodSchema.optional(),
})

// Lo que devuelve get_order_tracking: sin nombre, teléfono, domicilio ni notas
export const OrderTrackingSchema = z.object({
  order_number: z.number(),
  status: OrderStatusSchema,
  modality: OrderModalitySchema,
  total: z.number(),
  delivery_cost: z.number(),
  created_at: z.string(),
  confirmed_at: z.string().nullable(),
  in_progress_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  cancelled_at: z.string().nullable(),
  payment_method: PaymentMethodSchema,
  payment_status: PaymentStatusSchema,
  payment_expires_at: z.string().nullable(),
  items: z.array(
    z.object({ product_name: z.string(), quantity: z.number(), subtotal: z.number() })
  ),
})

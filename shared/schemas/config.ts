import { z } from 'zod'
import { WeeklyScheduleSchema } from './schedule'

export const StoreConfigSchema = z.object({
  id: z.string().uuid(),
  store_name: z.string(),
  address: z.string(),
  whatsapp_number: z.string(),
  business_schedule: WeeklyScheduleSchema,
  show_prices: z.boolean(),
  instagram_url: z.string().nullable().optional(),
  tiktok_username: z.string().nullable().optional(),
  logo_url: z.string().nullable().optional(),
  is_app_active: z.boolean(),
  // Día (AAAA-MM-DD) en que la tienda desactivada vuelve sola. Vacío = se activa a mano
  reopens_on: z.string().nullable(),
  delivery_enabled: z.boolean(),
  // Para reservar con delivery, el local también tiene que estar abierto
  delivery_schedule: WeeklyScheduleSchema,
  // El delivery está cortado hasta este momento (set_delivery_paused). Vacío o pasado = no está cortado
  delivery_paused_until: z.string().nullable().optional(),
  delivery_cost: z.number(),
  delivery_minimum_order: z.number(),
  delivery_coverage_zones: z.array(z.string()),
  // Horario para reservar alcohol. Vacío = sin límite
  alcohol_pickup_open: z.string().nullable().optional(),
  alcohol_pickup_close: z.string().nullable().optional(),
  alcohol_delivery_open: z.string().nullable().optional(),
  alcohol_delivery_close: z.string().nullable().optional(),
  // Con este stock o menos: "Últimas N unidades" en la tienda y aviso en el admin
  low_stock_threshold: z.number().int().default(3),
  // Los prende quien instala, por SQL: no van en la pantalla de Configuración
  mercadopago_enabled: z.boolean().default(false),
  mercadopago_delivery_enabled: z.boolean().default(false),
  // Datos del titular, que la tienda muestra
  legal_name: z.string().nullable().optional(),
  tax_id: z.string().nullable().optional(),
  legal_address: z.string().nullable().optional(),
  contact_email: z.string().nullable().optional(),
  neighborhood: z.string().nullable().optional(),
  municipality: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
})

import { z } from 'zod'

export const StoreConfigSchema = z.object({
  id: z.string().uuid(),
  store_name: z.string(),
  address: z.string(),
  whatsapp_number: z.string(),
  business_hours_open: z.string(),
  business_hours_close: z.string(),
  show_prices: z.boolean(),
  instagram_url: z.string().nullable().optional(),
  tiktok_username: z.string().nullable().optional(),
  logo_url: z.string().nullable().optional(),
  is_app_active: z.boolean(),
  delivery_enabled: z.boolean(),
  delivery_hours_open: z.string(),
  delivery_hours_close: z.string(),
  delivery_cost: z.number(),
  delivery_minimum_order: z.number(),
  delivery_coverage_zones: z.array(z.string()),
  // Horario para reservar alcohol. Vacío = sin límite
  alcohol_pickup_open: z.string().nullable().optional(),
  alcohol_pickup_close: z.string().nullable().optional(),
  alcohol_delivery_open: z.string().nullable().optional(),
  alcohol_delivery_close: z.string().nullable().optional(),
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

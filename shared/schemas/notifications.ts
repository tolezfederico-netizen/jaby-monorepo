import { z } from 'zod'

/** Dispositivo del administrador que recibe el aviso de reserva nueva. */
export const NotificationDeviceSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  endpoint: z.string(),
  created_at: z.string(),
})

export type NotificationDeviceType = z.infer<typeof NotificationDeviceSchema>

/** Respuesta de la acción `prepare` de la Edge Function notify-new-order. */
export const NotificationSetupSchema = z.object({
  public_key: z.string().min(1),
  email_available: z.boolean(),
})

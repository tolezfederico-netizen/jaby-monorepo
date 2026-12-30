import { useQuery } from '@tanstack/react-query'
import { NotificationDeviceSchema, NotificationSetupSchema } from '@jaby/shared'
import { areNotificationsBroken, forgetActivation, getCurrentEndpoint } from '../lib/notifications'
import { supabase } from '../lib/supabase'

/** Todo lo que muestra la tarjeta de avisos. Las acciones llaman a `refetch` al terminar. */
export function useNotificationSettings() {
  return useQuery({
    queryKey: ['admin', 'notifications', 'settings'],
    queryFn: async () => {
      const [setupRes, devicesRes, configRes, endpoint] = await Promise.all([
        supabase.functions.invoke('notify-new-order', { body: { action: 'prepare' } }),
        supabase
          .from('notification_devices')
          .select('id, name, endpoint, created_at')
          .order('created_at'),
        supabase.from('notification_config').select('email').single(),
        getCurrentEndpoint(),
      ])
      const error = setupRes.error ?? devicesRes.error ?? configRes.error
      if (error) throw new Error(error.message)

      const setup = NotificationSetupSchema.parse(setupRes.data)
      const devices = NotificationDeviceSchema.array().parse(devicesRes.data)
      const thisDevice = devices.find((device) => device.endpoint === endpoint) ?? null
      // Ya se ve en la tarjeta que acá no está activado: el inicio no tiene que seguir avisando
      if (!thisDevice) forgetActivation()

      return {
        publicKey: setup.public_key,
        emailAvailable: setup.email_available,
        email: (configRes.data?.email as string | null) ?? '',
        devices,
        thisDeviceId: thisDevice?.id ?? null,
      }
    },
    // Un permiso se puede quitar en cualquier momento, desde los ajustes del navegador
    staleTime: 0,
    // Reescribiría el email a medio cargar
    refetchOnWindowFocus: false,
  })
}

export function useNotificationsBroken() {
  return useQuery({
    queryKey: ['admin', 'notifications', 'broken'],
    queryFn: areNotificationsBroken,
    staleTime: 0,
  })
}

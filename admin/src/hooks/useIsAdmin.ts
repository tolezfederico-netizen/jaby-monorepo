import { useQuery } from '@tanstack/react-query'
import { z } from 'zod'
import { supabase } from '../lib/supabase'

/** Pregunta a la base si el usuario con sesión es administrador (tabla admins). */
export function useIsAdmin(userId: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'is-admin', userId],
    enabled: !!userId,
    // Una vez por ingreso al panel. No se guarda: si se le da acceso, entra en el próximo intento.
    staleTime: Infinity,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('is_admin')
      if (error) throw new Error(error.message)
      return z.boolean().parse(data)
    },
  })
}

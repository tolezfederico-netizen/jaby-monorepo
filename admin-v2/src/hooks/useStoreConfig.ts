import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { z } from 'zod'
import { supabase } from '../lib/supabase'
import { StoreConfigSchema } from '@jaby/shared'
import type { StoreConfigType } from '@jaby/shared'

async function fetchStoreConfig() {
  const { data, error } = await supabase.from('store_config').select('*').single()

  if (error) throw new Error(error.message)

  return StoreConfigSchema.parse(data)
}

export function useStoreConfig() {
  const queryClient = useQueryClient()

  useEffect(() => {
    const channelName = `db-store-config-${crypto.randomUUID()}`
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'store_config' }, () => {
        queryClient.invalidateQueries({ queryKey: ['admin', 'store_config'] })
      })
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [queryClient])

  return useQuery({
    queryKey: ['admin', 'store_config'],
    queryFn: fetchStoreConfig,
    staleTime: Infinity,
  })
}

export function useUpdateStoreConfig() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const { data: existing, error: fetchError } = await supabase
        .from('store_config')
        .select('id')
        .single()

      if (fetchError || !existing) throw new Error('No se encontró la configuración')

      const { data, error } = await supabase
        .from('store_config')
        .update(payload)
        .eq('id', existing.id)
        .select()
        .single()

      if (error) throw new Error(error.message)
      return StoreConfigSchema.parse(data)
    },
    // Con lo que devolvió la base: al cerrar el formulario ya se ve lo nuevo
    onSuccess: (config) => {
      queryClient.setQueryData(['admin', 'store_config'], config)
    },
  })
}

export interface StoreStatusChange {
  isActive: boolean
  /** Día (AAAA-MM-DD) en que vuelve sola. Solo si queda desactivada. */
  reopensOn: string | null
}

export function useSetStoreStatus() {
  const queryClient = useQueryClient()
  const { data: config } = useStoreConfig()

  return useMutation({
    mutationFn: async ({ isActive, reopensOn }: StoreStatusChange) => {
      if (!config) throw new Error('Configuración no disponible')

      const { data, error } = await supabase
        .from('store_config')
        .update({ is_app_active: isActive, reopens_on: isActive ? null : reopensOn })
        .eq('id', config.id)
        .select()
        .single()

      if (error) throw new Error(error.message)
      return StoreConfigSchema.parse(data)
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(['admin', 'store_config'], saved)
    },
  })
}

/** Corta el delivery por lo que queda del día, o lo repone. Hasta cuándo lo decide la base. */
export function useSetDeliveryPaused() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (isPaused: boolean) => {
      const { data, error } = await supabase.rpc('set_delivery_paused', { p_paused: isPaused })
      if (error) {
        throw new Error(
          error.code === 'P0001'
            ? error.message
            : 'No se pudo guardar. Revisá la conexión e intentá de nuevo.'
        )
      }
      return z.string().nullable().parse(data)
    },
    onSuccess: (delivery_paused_until) => {
      queryClient.setQueryData<StoreConfigType>(
        ['admin', 'store_config'],
        (config) => config && { ...config, delivery_paused_until }
      )
    },
  })
}

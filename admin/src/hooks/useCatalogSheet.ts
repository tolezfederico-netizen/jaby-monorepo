import { useMutation, useQueryClient } from '@tanstack/react-query'
import { groupChanges, type NewProduct, type SheetChange } from '../lib/catalogSheet'
import { supabase } from '../lib/supabase'

interface CatalogSheetRequest {
  changes: SheetChange[]
  created: NewProduct[]
}

/** Aplica juntos los cambios y los productos nuevos de la planilla: todo o nada. */
export function useApplyCatalogSheet() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async ({ changes, created }: CatalogSheetRequest) => {
      const { error } = await supabase.rpc('apply_catalog_sheet', {
        p_changes: groupChanges(changes),
        p_new: created.map((product) => product.sent),
      })
      // P0001: rechazo con un mensaje para mostrar
      if (error) {
        throw new Error(
          error.code === 'P0001'
            ? error.message
            : 'No se pudo guardar. Fijate si los cambios quedaron antes de intentar de nuevo.'
        )
      }
    },
    // También si falla: lo más probable es que algo ya fuera distinto
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin', 'products'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'categories'] }),
        queryClient.invalidateQueries({ queryKey: ['admin', 'price-changes'] }),
      ]),
  })
}

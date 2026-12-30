import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

const SEARCH_DELAY = 300

/**
 * Filtros y búsqueda de una lista, en la dirección: sobreviven a recargar y a volver de una ficha.
 * No usar para buscar personas: nombres y teléfonos no van en la dirección.
 */
export function useListParams() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const [text, setText] = useState(query)
  const lastSent = useRef(query)

  const set = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params)
      for (const [key, value] of Object.entries(changes)) {
        if (value) next.set(key, value)
        else next.delete(key)
      }
      setParams(next, { replace: true, preventScrollReset: true })
    },
    [params, setParams]
  )

  // Se llegó con otra búsqueda, o sin ella, al tocar la sección en el menú
  useEffect(() => {
    if (query === lastSent.current) return
    lastSent.current = query
    setText(query)
  }, [query])

  useEffect(() => {
    if (text === query) return
    const timer = window.setTimeout(() => {
      lastSent.current = text
      set({ q: text })
    }, SEARCH_DELAY)
    return () => window.clearTimeout(timer)
  }, [text, query, set])

  return { params, set, text, setText }
}

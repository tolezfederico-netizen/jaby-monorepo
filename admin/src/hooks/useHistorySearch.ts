import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

const SEARCH_DELAY = 300

/**
 * Para buscar personas: lo escrito queda en el historial del navegador, para volver de una ficha, y
 * nunca en la dirección, porque es un nombre o un teléfono. `query` es lo buscado; `text`, el campo.
 */
export function useHistorySearch() {
  const { pathname, search, state } = useLocation()
  const navigate = useNavigate()
  const query = (state as { q?: string } | null)?.q ?? ''
  const [text, setText] = useState(query)
  const lastSent = useRef(query)

  // Se llegó con otra búsqueda, o se la dejó al tocar una pestaña
  useEffect(() => {
    if (query === lastSent.current) return
    lastSent.current = query
    setText(query)
  }, [query])

  useEffect(() => {
    if (text === query) return
    const timer = window.setTimeout(() => {
      lastSent.current = text
      navigate(
        { pathname, search },
        { replace: true, preventScrollReset: true, state: text.trim() ? { q: text } : null }
      )
    }, SEARCH_DELAY)
    return () => window.clearTimeout(timer)
  }, [text, query, navigate, pathname, search])

  return { query, text, setText }
}

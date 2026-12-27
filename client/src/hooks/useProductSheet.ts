import { useCallback } from 'react'
import { useLocation, useMatch, useNavigate } from 'react-router-dom'
import { CATALOG_PATH, IS_CLASSIC } from '../lib/storefront'

/**
 * La ficha se abre sobre la página en la que se estaba, y el estado dice cuál era: StorePage deja
 * esa página atrás y, al cerrar, alcanza con volver.
 */
interface SheetState {
  sheetOver?: 'home' | 'catalog'
}

/** Si la dirección muestra la portada animada. Un enlace directo a un producto muestra el catálogo. */
export function useIsHome(): boolean {
  const { pathname, state } = useLocation()
  const isSheet = useMatch('/producto/:id') !== null
  if (IS_CLASSIC) return false
  return isSheet ? (state as SheetState | null)?.sheetOver === 'home' : pathname === '/'
}

/** Enlace a la ficha. Conserva la categoría elegida, para que el catálogo de atrás no cambie. */
export function useSheetLink(productId: string) {
  const { search } = useLocation()
  const state: SheetState = { sheetOver: useIsHome() ? 'home' : 'catalog' }
  return { to: { pathname: `/producto/${productId}`, search }, state }
}

export function useProductSheet() {
  const navigate = useNavigate()
  const { state, search } = useLocation()
  const sheetId = useMatch('/producto/:id')?.params.id
  const canGoBack = Boolean((state as SheetState | null)?.sheetOver)

  // Quien entró por el enlace no tiene a dónde volver: se queda en el catálogo
  const closeSheet = useCallback(() => {
    if (canGoBack) navigate(-1)
    else navigate({ pathname: CATALOG_PATH, search }, { replace: true })
  }, [canGoBack, navigate, search])

  return { sheetId, closeSheet }
}

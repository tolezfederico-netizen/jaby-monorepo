import { useIsHome } from '../hooks/useProductSheet'
import CatalogPage from './CatalogPage'
import HomePage from './HomePage'

/** La portada animada o el catálogo. La ficha de un producto se abre sobre la que estaba. */
function StorePage() {
  return useIsHome() ? <HomePage /> : <CatalogPage />
}

export default StorePage

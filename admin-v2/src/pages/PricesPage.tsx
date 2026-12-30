import { useLocation } from 'react-router-dom'
import ProductsPage from './ProductsPage'

/** Hasta que se rehaga (paso 5): los productos, con la ventana de precios abierta. */
function PricesPage() {
  // Con la ventana ya cerrada, tocar "Precios" en el menú la vuelve a abrir
  const { key } = useLocation()
  return <ProductsPage key={key} opensPrices />
}

export default PricesPage

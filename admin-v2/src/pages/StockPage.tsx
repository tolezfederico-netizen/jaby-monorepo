import ProductsPage from './ProductsPage'

/** Hasta que se rehaga (paso 4): los productos, empezando por los agotados. */
function StockPage() {
  return <ProductsPage initialFilter="out_of_stock" />
}

export default StockPage

import LoadError from '../components/LoadError'
import PriceHistory from '../components/PriceHistory'
import PricesHeader from '../components/PricesHeader'
import { useProducts } from '../hooks/useProducts'
import rows from '../styles/rows.module.css'

function PriceHistoryPage() {
  const { data: products, isError, refetch } = useProducts()

  return (
    <>
      <PricesHeader />
      {products ? (
        <PriceHistory products={products} />
      ) : isError ? (
        <LoadError message="No se pudieron cargar los productos." onRetry={() => void refetch()} />
      ) : (
        <p className={rows.message} role="status">
          Cargando...
        </p>
      )}
    </>
  )
}

export default PriceHistoryPage

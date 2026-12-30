import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import LoadError from '../components/LoadError'
import PriceHistory from '../components/PriceHistory'
import PriceModal from '../components/PriceModal'
import { useCategories } from '../hooks/useCategories'
import { useProducts } from '../hooks/useProducts'
import { useToast } from '../hooks/useToast'
import buttons from '../styles/buttons.module.css'
import rows from '../styles/rows.module.css'

/** Hasta que se rehaga (paso 5): la ventana de precios, con el historial atrás. */
function PricesPage() {
  // Con la ventana ya cerrada, tocar "Precios" en el menú la vuelve a abrir
  const { key, state } = useLocation()
  return <Prices key={key} ids={(state as { ids?: string[] } | null)?.ids} />
}

/** `ids`: los elegidos en Productos. */
function Prices({ ids }: { ids?: string[] }) {
  const { data: products, isError, refetch } = useProducts()
  const { data: categories } = useCategories()
  const showToast = useToast()
  const [isOpen, setIsOpen] = useState(true)
  const [selectedIds, setSelectedIds] = useState(() => (ids ? new Set(ids) : null))

  if (!products) {
    return isError ? (
      <LoadError message="No se pudieron cargar los productos." onRetry={() => void refetch()} />
    ) : (
      <p className={rows.message} role="status">
        Cargando productos...
      </p>
    )
  }

  return (
    <>
      <div className={rows.filters}>
        <div>
          <button
            type="button"
            className={`${buttons.button} ${buttons.primary}`}
            onClick={() => setIsOpen(true)}
          >
            Cambiar precios
          </button>
        </div>
      </div>
      <PriceHistory
        products={products}
        onUndone={(count) =>
          showToast(
            `${count === 1 ? 'Volvió 1 precio' : `Volvieron ${count} precios`} al valor de antes.`
          )
        }
      />
      {isOpen && (
        <PriceModal
          products={products}
          categories={categories ?? []}
          selectedIds={selectedIds}
          initialBrand=""
          initialCategoryId=""
          onApplied={() => setSelectedIds(null)}
          onClose={() => setIsOpen(false)}
        />
      )}
    </>
  )
}

export default PricesPage

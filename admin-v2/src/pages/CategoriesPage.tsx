import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { AgeRestrictionType, CategoryType } from '@jaby/shared'
import CategoryDialog from '../components/CategoryDialog'
import LoadError from '../components/LoadError'
import ProductsHeader from '../components/ProductsHeader'
import { useCategories, useSortCategories, useUpdateCategory } from '../hooks/useCategories'
import { useAllProducts } from '../hooks/useProducts'
import { useToast } from '../hooks/useToast'
import { AGE_RESTRICTIONS, moveItem } from '../lib/categories'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import notices from '../styles/notices.module.css'
import rows from '../styles/rows.module.css'
import styles from './CategoriesPage.module.css'

/** Las categorías, en el orden en que aparecen en la tienda. */
function CategoriesPage() {
  const { data: categories, isError, refetch } = useCategories()
  const { data: products } = useAllProducts()
  const sortCategories = useSortCategories()
  const updateCategory = useUpdateCategory()
  const showToast = useToast()
  const [open, setOpen] = useState<CategoryType | 'new' | null>(null)

  const countProducts = (id: string) =>
    products?.filter((product) => product.category_id === id && !product.deleted_at).length ?? 0

  /** Tampoco se puede si la usan productos eliminados: la base no la deja borrar. */
  const getDeleteBlock = ({ id, name }: CategoryType) => {
    if (!products) return 'Todavía no se cargaron los productos. Esperá un momento.'
    const count = countProducts(id)
    if (count > 0) {
      return `${name} tiene ${count === 1 ? '1 producto' : `${count} productos`}. Primero pasalos a otra categoría.`
    }
    return products.some((product) => product.category_id === id)
      ? `La usan productos eliminados. En Productos, Eliminados, borralos definitivamente.`
      : null
  }

  const move = (index: number, step: -1 | 1) =>
    categories &&
    sortCategories.mutate(moveItem(categories, index, step), {
      onError: (error) => showToast(error.message, { isLong: true }),
    })

  const changeAge = async (
    category: CategoryType,
    age: AgeRestrictionType,
    previous?: AgeRestrictionType | null
  ) => {
    try {
      await updateCategory.mutateAsync({ id: category.id, payload: { age_restriction: age } })
    } catch {
      showToast('No se pudo guardar. Revisá la conexión e intentá de nuevo.')
      return
    }
    const label = AGE_RESTRICTIONS.find(({ value }) => value === age)?.label
    showToast(
      `${category.name}: ${label}.`,
      previous
        ? { action: { label: 'Deshacer', onClick: () => void changeAge(category, previous) } }
        : undefined
    )
  }

  const undefinedCount = categories?.filter((category) => !category.age_restriction).length ?? 0

  return (
    <>
      <ProductsHeader
        summary="En este orden aparecen en la tienda"
        aside={
          <button
            type="button"
            className={`${buttons.button} ${buttons.primary}`}
            onClick={() => setOpen('new')}
            disabled={!categories}
          >
            Nueva categoría
          </button>
        }
      />
      {undefinedCount > 0 && (
        <p className={`${notices.notice} ${notices.warning} ${styles.notice}`} role="status">
          {undefinedCount === 1
            ? 'Falta decir si 1 categoría es para mayores de 18.'
            : `Falta decir si ${undefinedCount} categorías son para mayores de 18.`}{' '}
          Mientras tanto, la tienda pide la edad por las dudas.
        </p>
      )}
      {isError && (
        <LoadError
          message={categories ? 'No se pudo actualizar.' : 'No se pudieron cargar las categorías.'}
          onRetry={() => void refetch()}
        />
      )}
      {!categories ? (
        !isError && (
          <p className={rows.message} role="status">
            Cargando categorías...
          </p>
        )
      ) : categories.length === 0 ? (
        <p className={rows.message}>Todavía no hay categorías.</p>
      ) : (
        <ul className={`${rows.list} ${styles.list}`}>
          {categories.map((category, index) => {
            const count = countProducts(category.id)
            return (
              <li key={category.id} className={`${rows.row} ${styles.columns}`}>
                <div className={styles.order}>
                  <button
                    type="button"
                    className={buttons.button}
                    aria-label={`Subir ${category.name}`}
                    onClick={() => move(index, -1)}
                    disabled={index === 0}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className={buttons.button}
                    aria-label={`Bajar ${category.name}`}
                    onClick={() => move(index, 1)}
                    disabled={index === categories.length - 1}
                  >
                    ↓
                  </button>
                </div>
                <div className={rows.main}>
                  <strong>{category.name}</strong>
                </div>
                <select
                  className={`${fields.input} ${styles.age}`}
                  aria-label={`Edad para ${category.name}`}
                  value={category.age_restriction ?? ''}
                  onChange={(event) =>
                    void changeAge(
                      category,
                      event.target.value as AgeRestrictionType,
                      category.age_restriction
                    )
                  }
                  disabled={updateCategory.isPending}
                >
                  {!category.age_restriction && (
                    <option value="" disabled>
                      ¿Es para mayores de 18?
                    </option>
                  )}
                  {AGE_RESTRICTIONS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <Link to={`/products?cat=${category.id}`} className={styles.count}>
                  {products && (count === 1 ? '1 producto' : `${count} productos`)}
                </Link>
                <button
                  type="button"
                  className={`${buttons.button} ${styles.edit}`}
                  aria-label={`Editar ${category.name}`}
                  onClick={() => setOpen(category)}
                >
                  Editar
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {open && (
        <CategoryDialog
          category={open === 'new' ? undefined : open}
          categories={categories ?? []}
          deleteBlock={open === 'new' ? null : getDeleteBlock(open)}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}

export default CategoriesPage

import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { isSoldOut, searchProducts, type ProductType } from '@jaby/shared'
import BrandDialog from '../components/BrandDialog'
import Dialog from '../components/Dialog'
import { StarIcon } from '../components/icons'
import LoadError from '../components/LoadError'
import PriceCell from '../components/PriceCell'
import ProductsHeader from '../components/ProductsHeader'
import SheetModal from '../components/SheetModal'
import Switch from '../components/Switch'
import { useCategories } from '../hooks/useCategories'
import { useListParams } from '../hooks/useListParams'
import {
  useAllProducts,
  useDestroyProduct,
  useRestoreProduct,
  useSaveProduct,
  useSetProductsActive,
} from '../hooks/useProducts'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { useToast, type ToastOptions } from '../hooks/useToast'
import { getBrands, NO_BRAND } from '../lib/brands'
import { NO_PRICE, type ProductChanges } from '../lib/productForm'
import {
  getProductFilter,
  isRunningLow,
  matchesBrand,
  matchesFilter,
  MAX_FEATURED_PRODUCTS,
  PRODUCT_FILTERS,
  PRODUCT_ORDERS,
  sortProducts,
} from '../lib/productList'
import { formatPrice } from '../lib/prices'
import bar from '../styles/bottomBar.module.css'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import rows from '../styles/rows.module.css'
import tags from '../styles/tags.module.css'
import styles from './ProductsPage.module.css'

function ProductsPage() {
  const navigate = useNavigate()
  const { params, set, text, setText } = useListParams()
  const { data: products, isError, refetch } = useAllProducts()
  const { data: categories } = useCategories()
  const { data: config } = useStoreConfig()
  const threshold = config?.low_stock_threshold ?? 0
  const saveProduct = useSaveProduct()
  const setProductsActive = useSetProductsActive()
  const restoreProduct = useRestoreProduct()
  const destroyProduct = useDestroyProduct()
  const showToast = useToast()

  // Los elegidos se conservan al cambiar los filtros
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [isBrandOpen, setIsBrandOpen] = useState(false)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const [toDestroy, setToDestroy] = useState<ProductType | null>(null)

  const all = products ?? []
  const listed = all.filter((product) => !product.deleted_at)
  const filter = getProductFilter(params.get('filter'))
  const isDeletedView = filter === 'deleted'
  const brands = getBrands(listed)
  // Si era la última con esa marca, o la categoría se borró, el filtro ya no existe
  const brandParam = params.get('marca') ?? ''
  const brand = brandParam === 'sin' ? NO_BRAND : brands.includes(brandParam) ? brandParam : ''
  const categoryId = categories?.find(({ id }) => id === params.get('cat'))?.id ?? ''
  const order = params.get('orden')

  const visible = searchProducts(sortProducts(all, order), text).filter(
    (product) =>
      matchesFilter(product, filter, threshold) &&
      matchesBrand(product, brand) &&
      (categoryId === '' || product.category_id === categoryId)
  )

  // De la lista y no del Set: alguno se pudo haber eliminado
  const chosenProducts = listed.filter(({ id }) => chosen.has(id))
  const chosenIds = chosenProducts.map(({ id }) => id)
  const visibleIds = visible.map(({ id }) => id)
  const hidden = chosenIds.filter((id) => !visibleIds.includes(id)).length
  const visibleChosen = visibleIds.filter((id) => chosen.has(id)).length
  const chosenActive = chosenProducts.filter((product) => product.is_active).map(({ id }) => id)

  const selectAll = useRef<HTMLInputElement>(null)
  const isPartial = visibleChosen > 0 && visibleChosen < visibleIds.length
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = isPartial
  }, [isPartial])

  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
  }

  const toggleVisible = () => {
    const next = new Set(chosen)
    const isAll = visibleChosen === visibleIds.length
    for (const id of visibleIds) {
      if (isAll) next.delete(id)
      else next.add(id)
    }
    setChosen(next)
  }

  /** Guarda un cambio de un toque, con "Deshacer". */
  const change = async (
    product: ProductType,
    changes: ProductChanges,
    message: string,
    undo?: ProductChanges
  ) => {
    try {
      await saveProduct.mutateAsync({ id: product.id, changes })
    } catch (error) {
      showToast((error as Error).message, { isLong: true })
      return false
    }
    const options: ToastOptions | undefined = undo && {
      action: {
        label: 'Deshacer',
        onClick: () => void change(product, undo, `${product.name}: quedó como estaba.`),
      },
    }
    showToast(message, options)
    return true
  }

  const handleActive = (product: ProductType) => {
    const { name, is_active, price } = product
    if (!is_active && price == null) {
      showToast(`${name}: ${NO_PRICE}`, { isLong: true })
      return
    }
    void change(
      product,
      { is_active: !is_active },
      is_active ? `${name}: pausado, no se ve en la tienda.` : `${name}: ya se ve en la tienda.`,
      { is_active }
    )
  }

  const handleFeatured = (product: ProductType) => {
    const { name, is_featured } = product
    if (
      !is_featured &&
      listed.filter((other) => other.is_featured).length >= MAX_FEATURED_PRODUCTS
    ) {
      showToast(`Ya hay ${MAX_FEATURED_PRODUCTS} destacados: quitá uno para sumar otro.`)
      return
    }
    void change(
      product,
      { is_featured: !is_featured },
      is_featured ? `${name}: ya no está destacado.` : `${name}: destacado.`,
      { is_featured }
    )
  }

  const handlePrice = (product: ProductType, price: number) =>
    change(
      product,
      { price },
      `${product.name}: ${formatPrice(price)}.`,
      // Uno publicado no puede volver a quedar sin precio
      product.price == null ? undefined : { price: product.price }
    )

  const setActive = async (ids: string[], isActive: boolean) => {
    const count = ids.length === 1 ? '1 producto' : `${ids.length} productos`
    try {
      await setProductsActive.mutateAsync({ ids, isActive })
    } catch {
      showToast('No se pudieron cambiar todos. Revisá la lista e intentá de nuevo.', {
        isLong: true,
      })
      return
    }
    if (isActive) showToast(`${count} de nuevo en la tienda.`)
    else {
      showToast(`${count} en pausa.`, {
        action: { label: 'Deshacer', onClick: () => void setActive(ids, true) },
      })
    }
  }

  const handleRestore = async (product: ProductType) => {
    try {
      await restoreProduct.mutateAsync(product)
      showToast(`${product.name}: volvió, pausado.`)
    } catch {
      showToast('No se pudo recuperar. Revisá la conexión e intentá de nuevo.')
    }
  }

  const handleDestroy = (product: ProductType) =>
    destroyProduct.mutate(product, {
      onSuccess: () => {
        setToDestroy(null)
        showToast(`${product.name}: se borró definitivamente.`)
      },
    })

  const active = listed.filter((product) => product.is_active).length

  return (
    <>
      <ProductsHeader
        summary={products ? `${active} en la tienda, ${listed.length - active} en pausa` : ' '}
        aside={
          <div className={styles.aside}>
            <button type="button" className={buttons.button} onClick={() => setIsSheetOpen(true)}>
              Excel
            </button>
            <Link to="/products/nuevo" className={`${buttons.button} ${buttons.primary}`}>
              Nuevo producto
            </Link>
          </div>
        }
      />

      <div className={rows.filters}>
        <div className={styles.search}>
          <input
            type="search"
            className={fields.input}
            placeholder="Nombre, descripción o marca"
            aria-label="Buscar productos"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <select
            className={fields.input}
            aria-label="Categoría"
            value={categoryId}
            onChange={(event) => set({ cat: event.target.value })}
          >
            <option value="">Todas las categorías</option>
            {categories?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          {brands.length > 0 && (
            <select
              className={fields.input}
              aria-label="Marca"
              value={brand}
              onChange={(event) =>
                set({ marca: event.target.value === NO_BRAND ? 'sin' : event.target.value })
              }
            >
              <option value="">Todas las marcas</option>
              <option value={NO_BRAND}>Sin marca</option>
              {brands.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          )}
          <select
            className={fields.input}
            aria-label="Ordenar"
            value={PRODUCT_ORDERS.find(({ key }) => key === order)?.key ?? 'name'}
            onChange={(event) =>
              set({ orden: event.target.value === 'name' ? null : event.target.value })
            }
          >
            {PRODUCT_ORDERS.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className={chips.chips}>
          {PRODUCT_FILTERS.map(({ key, label, onlyIfAny }) => {
            const count = all.filter((product) => matchesFilter(product, key, threshold)).length
            if (onlyIfAny && count === 0 && key !== filter) return null
            return (
              <button
                key={key}
                type="button"
                className={chips.chip}
                aria-pressed={key === filter}
                onClick={() => {
                  // A los eliminados no se les cambia nada de a varios
                  if (key === 'deleted') setChosen(new Set())
                  set({ filter: key === 'all' ? null : key })
                }}
              >
                {label}
                {products && ` ${count}`}
              </button>
            )
          })}
        </div>
      </div>

      {isError && (
        <LoadError
          message={
            products ? 'No se pudo actualizar la lista.' : 'No se pudieron cargar los productos.'
          }
          onRetry={() => void refetch()}
        />
      )}
      {!products ? (
        !isError && (
          <p className={rows.message} role="status">
            Cargando productos...
          </p>
        )
      ) : visible.length === 0 ? (
        <p className={rows.message}>
          {listed.length === 0 && !isDeletedView
            ? 'Todavía no hay productos. Cargá el primero, o varios juntos con Excel.'
            : 'No hay productos con estos filtros.'}
        </p>
      ) : (
        <>
          {!isDeletedView && (
            <div className={`${rows.head} ${styles.columns}`}>
              <input
                ref={selectAll}
                type="checkbox"
                className={styles.check}
                aria-label="Elegir todos los que se ven"
                checked={visibleChosen === visibleIds.length}
                onChange={toggleVisible}
              />
              <span />
              <span>Producto</span>
              <span>Precio</span>
              <span>Stock</span>
              <span>En la tienda</span>
              <span>Dest.</span>
            </div>
          )}
          <ul className={rows.list}>
            {visible.map((product) => {
              const { id, name, description, is_active, is_featured } = product
              const category = categories?.find((option) => option.id === product.category_id)
              const about = (
                <div className={rows.soft}>
                  {[category?.name, product.brand].filter(Boolean).join(', ')}
                </div>
              )
              const photo = product.image_url ? (
                <img src={product.image_url} alt="" loading="lazy" className={rows.photo} />
              ) : (
                <span className={`${rows.photo} ${styles.noPhoto}`}>Sin foto</span>
              )

              if (isDeletedView) {
                return (
                  <li key={id} className={`${rows.row} ${styles.deleted}`}>
                    {photo}
                    <div className={rows.main}>
                      <strong>{name}</strong> <span className={rows.soft}>{description}</span>
                      {about}
                    </div>
                    <div className={styles.deletedActions}>
                      <button
                        type="button"
                        className={buttons.button}
                        onClick={() => void handleRestore(product)}
                        disabled={restoreProduct.isPending}
                      >
                        Recuperar
                      </button>
                      <button
                        type="button"
                        className={`${buttons.button} ${buttons.danger}`}
                        onClick={() => setToDestroy(product)}
                      >
                        Borrar definitivamente
                      </button>
                    </div>
                  </li>
                )
              }

              return (
                <li key={id} className={`${rows.row} ${styles.columns}`}>
                  <input
                    type="checkbox"
                    className={styles.check}
                    aria-label={`Elegir ${name}`}
                    checked={chosen.has(id)}
                    onChange={() => toggle(id)}
                  />
                  {photo}
                  <div className={rows.main}>
                    <Link to={`/products/${id}`} className={styles.name}>
                      {name}
                    </Link>{' '}
                    <span className={rows.soft}>{description}</span>
                    {about}
                  </div>
                  <div className={styles.price}>
                    <PriceCell product={product} onSave={(price) => handlePrice(product, price)} />
                  </div>
                  <div className={styles.stock}>
                    {isSoldOut(product) ? (
                      <span className={`${tags.tag} ${tags.danger}`}>No hay</span>
                    ) : product.stock == null ? (
                      <span className={rows.soft}>No se cuenta</span>
                    ) : (
                      <span className={rows.marks}>
                        {product.stock}
                        {isRunningLow(product, threshold) && (
                          <span className={`${tags.tag} ${tags.attention}`}>Queda poco</span>
                        )}
                      </span>
                    )}
                  </div>
                  <div className={styles.active}>
                    <Switch
                      isOn={is_active}
                      text={is_active ? 'Se ve' : 'Pausado'}
                      label={`${name} se ve en la tienda`}
                      disabled={saveProduct.isPending}
                      onChange={() => handleActive(product)}
                    />
                  </div>
                  <button
                    type="button"
                    className={`${styles.star} ${is_featured ? styles.starOn : ''}`}
                    aria-pressed={is_featured}
                    aria-label={`${name} destacado`}
                    title={is_featured ? 'Quitar de destacados' : 'Sumar a destacados'}
                    disabled={saveProduct.isPending}
                    onClick={() => handleFeatured(product)}
                  >
                    <StarIcon size={18} filled={is_featured} />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}

      {chosenIds.length > 0 && (
        <div className={bar.bar}>
          <div className={bar.text} role="status">
            <strong>{chosenIds.length === 1 ? '1 elegido' : `${chosenIds.length} elegidos`}</strong>
            {hidden > 0 && (
              <small>
                , {hidden === 1 ? '1 no se ve' : `${hidden} no se ven`} con estos filtros
              </small>
            )}
            {!isDeletedView && visibleChosen < visibleIds.length && (
              <button type="button" className={styles.chooseAll} onClick={toggleVisible}>
                Elegir los {visibleIds.length} que se ven
              </button>
            )}
          </div>
          <div className={bar.buttons}>
            <button type="button" className={buttons.button} onClick={() => setIsBrandOpen(true)}>
              Poner marca
            </button>
            <button
              type="button"
              className={buttons.button}
              onClick={() => navigate('/precios', { state: { ids: chosenIds } })}
            >
              Cambiar precios
            </button>
            <button
              type="button"
              className={buttons.button}
              onClick={() => void setActive(chosenActive, false)}
              disabled={chosenActive.length === 0 || setProductsActive.isPending}
            >
              {setProductsActive.isPending ? 'Guardando...' : 'Pausar'}
            </button>
            <button type="button" className={buttons.button} onClick={() => setChosen(new Set())}>
              Listo
            </button>
          </div>
        </div>
      )}

      {isBrandOpen && (
        <BrandDialog
          productIds={chosenIds}
          brands={brands}
          onClose={() => setIsBrandOpen(false)}
          onSaved={(saved) => {
            setIsBrandOpen(false)
            const count = chosenIds.length === 1 ? '1 producto' : `${chosenIds.length} productos`
            showToast(saved ? `${count} con la marca ${saved}.` : `${count} sin marca.`)
          }}
        />
      )}
      {isSheetOpen && <SheetModal onClose={() => setIsSheetOpen(false)} />}
      {toDestroy && (
        <Dialog
          title={`Borrar ${toDestroy.name} definitivamente`}
          onClose={() => !destroyProduct.isPending && setToDestroy(null)}
          actions={
            <>
              <button
                type="button"
                className={buttons.button}
                onClick={() => setToDestroy(null)}
                disabled={destroyProduct.isPending}
              >
                Volver
              </button>
              <button
                type="button"
                className={`${buttons.button} ${buttons.danger}`}
                onClick={() => handleDestroy(toDestroy)}
                disabled={destroyProduct.isPending}
              >
                {destroyProduct.isPending ? 'Borrando...' : 'Borrar'}
              </button>
            </>
          }
        >
          <p>
            No se puede recuperar. Se pierden también sus movimientos de stock y su historial de
            precios. Las reservas que lo llevan no cambian.
          </p>
          {destroyProduct.isError && (
            <p className={fields.error} role="alert">
              No se pudo borrar. Revisá la conexión.
            </p>
          )}
        </Dialog>
      )}
    </>
  )
}

export default ProductsPage

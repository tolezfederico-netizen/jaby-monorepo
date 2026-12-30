import { useState, useCallback, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router-dom'
import {
  useProducts,
  useCreateProduct,
  useUpdateProduct,
  useDeleteProduct,
  useDeletedProducts,
  useRestoreProduct,
  useDestroyProduct,
  useUploadProductImage,
} from '../hooks/useProducts'
import { useCategories } from '../hooks/useCategories'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { isLowStock, isSoldOut, searchProducts, type ProductType } from '@jaby/shared'
import ConfirmModal from '../components/ConfirmModal'
import StockModal from '../components/StockModal'
import BrandModal from '../components/BrandModal'
import CardPrice from '../components/CardPrice'
import PriceModal from '../components/PriceModal'
import SheetModal from '../components/SheetModal'
import { getBrands, MAX_BRAND_LENGTH, NO_BRAND } from '../lib/brands'
import {
  PauseIcon,
  PlayIcon,
  StarIcon,
  PlusIcon,
  CloseIcon,
  EditIcon,
  ImageIcon,
  TrashIcon,
  AlertIcon,
} from '../components/icons'
import styles from './ProductsPage.module.css'

interface ProductFormData {
  name: string
  description: string
  price: string
  category_id: string
  brand: string
  image_url: string
  imageFile: File | null
  is_active: boolean
  is_featured: boolean
  is_out_of_stock: boolean
}

const EMPTY_FORM: ProductFormData = {
  name: '',
  description: '',
  price: '',
  category_id: '',
  brand: '',
  image_url: '',
  imageFile: null,
  is_active: true,
  is_featured: false,
  is_out_of_stock: false,
}

function productToForm(p: ProductType): ProductFormData {
  return {
    name: p.name,
    description: p.description ?? '',
    price: p.price != null ? String(p.price) : '',
    category_id: p.category_id,
    brand: p.brand ?? '',
    image_url: p.image_url ?? '',
    imageFile: null,
    is_active: p.is_active,
    is_featured: p.is_featured,
    is_out_of_stock: p.is_out_of_stock,
  }
}

type StatusFilter =
  | 'all'
  | 'active'
  | 'paused'
  | 'out_of_stock'
  | 'low_stock'
  | 'no_image'
  | 'deleted'

function getInitialFilter(param: string | null, fallback: StatusFilter): StatusFilter {
  return param === 'out_of_stock' || param === 'low_stock' ? param : fallback
}

const formatPrice = (price: number | null | undefined): string =>
  price == null ? '' : `$${price.toLocaleString('es-AR', { maximumFractionDigits: 2 })}`

interface ProductsPageProps {
  /** El de la dirección (?filter=) le gana. */
  initialFilter?: StatusFilter
  opensPrices?: boolean
}

function ProductsPage({ initialFilter = 'all', opensPrices = false }: ProductsPageProps) {
  const MAX_FEATURED_PRODUCTS = 6

  const { data: products, isLoading } = useProducts()
  const { data: categories } = useCategories()
  const { data: config } = useStoreConfig()
  const createProduct = useCreateProduct()
  const updateProduct = useUpdateProduct()
  const deleteProduct = useDeleteProduct()
  const { data: deletedProducts } = useDeletedProducts()
  const restoreProduct = useRestoreProduct()
  const destroyProduct = useDestroyProduct()
  const uploadImage = useUploadProductImage()
  const [searchParams, setSearchParams] = useSearchParams()

  const [selected, setSelected] = useState<ProductType | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [form, setForm] = useState<ProductFormData>(EMPTY_FORM)
  const [formError, setFormError] = useState<string | null>(null)
  const [productToDelete, setProductToDelete] = useState<ProductType | null>(null)
  const [productToDestroy, setProductToDestroy] = useState<ProductType | null>(null)
  const [productToPause, setProductToPause] = useState<ProductType | null>(null)
  const [confirmPauseOnSave, setConfirmPauseOnSave] = useState(false)
  const [stockProductId, setStockProductId] = useState<string | null>(null)
  const [searchName, setSearchName] = useState('')
  const [searchCategoryId, setSearchCategoryId] = useState('')
  const [searchBrand, setSearchBrand] = useState('')
  // Null = no se está eligiendo. Los elegidos se conservan al cambiar los filtros
  const [selectedIds, setSelectedIds] = useState<Set<string> | null>(null)
  const [isBrandOpen, setIsBrandOpen] = useState(false)
  const [isPriceOpen, setIsPriceOpen] = useState(opensPrices)
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    getInitialFilter(searchParams.get('filter'), initialFilter)
  )
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<number | undefined>(undefined)

  const isDialogOpen = isCreating || selected !== null

  const showToast = (message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 3500)
  }

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  const closeStock = useCallback(() => setStockProductId(null), [])
  const closeBrand = useCallback(() => setIsBrandOpen(false), [])
  const closePrice = useCallback(() => setIsPriceOpen(false), [])
  const closeSheet = useCallback(() => setIsSheetOpen(false), [])

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (!next.delete(id)) next.add(id)
      return next
    })
  }

  const openCreate = () => {
    setSelected(null)
    setForm(EMPTY_FORM)
    setFormError(null)
    setIsCreating(true)
  }

  const openEdit = (product: ProductType) => {
    setIsCreating(false)
    setForm(productToForm(product))
    setFormError(null)
    setSelected(product)
  }

  const closeDialog = () => {
    setSelected(null)
    setIsCreating(false)
    setForm(EMPTY_FORM)
    setFormError(null)
    setConfirmPauseOnSave(false)
  }

  // Esc cierra la ventana (si no hay un modal de confirmación encima)
  useEffect(() => {
    if (!isDialogOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !productToDelete && !confirmPauseOnSave) closeDialog()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isDialogOpen, productToDelete, confirmPauseOnSave])

  const imagePreview = useMemo(
    () => (form.imageFile ? URL.createObjectURL(form.imageFile) : form.image_url),
    [form.imageFile, form.image_url]
  )
  useEffect(() => {
    return () => {
      if (form.imageFile && imagePreview) URL.revokeObjectURL(imagePreview)
    }
  }, [form.imageFile, imagePreview])

  const handleField = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value, type } = e.target
    const checked = (e.target as HTMLInputElement).checked
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setFormError('El archivo debe ser una imagen.')
      return
    }
    setForm((prev) => ({ ...prev, imageFile: file }))
    setFormError(null)
  }

  const featuredOthers = (products ?? []).filter(
    (p) => p.is_featured && p.id !== selected?.id
  ).length
  const featuredLimitReached = featuredOthers >= MAX_FEATURED_PRODUCTS

  const saveForm = async () => {
    setFormError(null)
    try {
      let finalImageUrl = form.image_url || undefined
      if (form.imageFile) {
        finalImageUrl = await uploadImage.mutateAsync(form.imageFile)
      }

      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        price: form.price !== '' ? Number(form.price) : null,
        category_id: form.category_id,
        brand: form.brand.trim() || null,
        image_url: finalImageUrl,
        is_active: form.is_active,
        is_featured: form.is_featured,
        is_out_of_stock: form.is_out_of_stock,
      }

      const saved = isCreating
        ? await createProduct.mutateAsync(payload)
        : selected && (await updateProduct.mutateAsync({ id: selected.id, payload }))
      closeDialog()
      // La base la escribe como en los otros productos de esa marca
      if (saved?.brand && saved.brand !== payload.brand?.replace(/\s+/g, ' ')) {
        showToast(`La marca quedó como "${saved.brand}", igual que en los otros productos.`)
      }
    } catch {
      setFormError('Ocurrió un error al guardar. Intentá de nuevo.')
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)

    if (!form.name.trim()) {
      setFormError('El nombre es obligatorio.')
      return
    }
    if (!form.category_id) {
      setFormError('Seleccioná una categoría.')
      return
    }

    if (form.is_featured && featuredLimitReached) {
      setFormError(
        `Solo podés tener hasta ${MAX_FEATURED_PRODUCTS} productos destacados en simultáneo.`
      )
      return
    }

    // Pausar un producto activo desde el formulario también pide confirmación
    if (!isCreating && selected?.is_active && !form.is_active) {
      setConfirmPauseOnSave(true)
      return
    }

    void saveForm()
  }

  const handleToggleActive = (product: ProductType, e: React.MouseEvent) => {
    e.stopPropagation()
    if (updateProduct.isPending) return
    if (product.is_active) {
      // Pausar pide confirmación para evitar pausas accidentales
      setProductToPause(product)
      return
    }
    void setActive(product, true)
  }

  const setActive = async (product: ProductType, isActive: boolean) => {
    try {
      await updateProduct.mutateAsync({
        id: product.id,
        payload: { is_active: isActive },
      })
      showToast(isActive ? `"${product.name}" ya está activo.` : `"${product.name}" quedó pausado.`)
    } catch {
      showToast('No se pudo cambiar el estado del producto. Intentá de nuevo.')
    }
  }

  const handlePauseConfirm = async () => {
    if (!productToPause) return
    const product = productToPause
    setProductToPause(null)
    await setActive(product, false)
  }

  const handleToggleFeatured = async (product: ProductType, e: React.MouseEvent) => {
    e.stopPropagation()
    if (updateProduct.isPending) return
    if (!product.is_featured) {
      const count = (products ?? []).filter((p) => p.is_featured).length
      if (count >= MAX_FEATURED_PRODUCTS) {
        showToast(
          `Solo podés tener hasta ${MAX_FEATURED_PRODUCTS} productos destacados en simultáneo.`
        )
        return
      }
    }
    try {
      await updateProduct.mutateAsync({
        id: product.id,
        payload: { is_featured: !product.is_featured },
      })
    } catch {
      showToast('No se pudo cambiar el destacado. Intentá de nuevo.')
    }
  }

  const handleDeleteRequest = (product: ProductType, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setProductToDelete(product)
  }

  const handleDeleteConfirm = async () => {
    if (!productToDelete) return
    const { id, name } = productToDelete
    setProductToDelete(null)
    try {
      await deleteProduct.mutateAsync(id)
      if (selected?.id === id) closeDialog()
      showToast(`"${name}" quedó en Eliminados.`)
    } catch {
      showToast('Error al eliminar el producto. Intentá de nuevo.')
    }
  }

  const handleRestore = async (product: ProductType) => {
    try {
      await restoreProduct.mutateAsync(product)
      showToast(`"${product.name}" volvió, pausado. Activalo cuando quieras publicarlo.`)
    } catch {
      showToast('No se pudo recuperar el producto. Intentá de nuevo.')
    }
  }

  const handleDestroyConfirm = async () => {
    if (!productToDestroy) return
    const { id, name } = productToDestroy
    setProductToDestroy(null)
    try {
      await destroyProduct.mutateAsync(id)
      showToast(`"${name}" se borró definitivamente.`)
    } catch {
      showToast('Error al borrar el producto. Intentá de nuevo.')
    }
  }

  const savePrice = async (product: ProductType, price: number) => {
    try {
      await updateProduct.mutateAsync({ id: product.id, payload: { price } })
      showToast(`"${product.name}" quedó en ${formatPrice(price)}.`)
      return true
    } catch {
      showToast('No se pudo guardar el precio. Intentá de nuevo.')
      return false
    }
  }

  // Abre el alta con los datos del formulario: el stock y el destacado no se copian
  const duplicate = () => {
    setForm((prev) => ({ ...prev, is_featured: false, is_out_of_stock: false }))
    setFormError(null)
    setSelected(null)
    setIsCreating(true)
  }

  const isSaving = createProduct.isPending || updateProduct.isPending || uploadImage.isPending

  const all = products ?? []
  const lowStockThreshold = config?.low_stock_threshold ?? 0
  // Misma regla que useLowStockCount, que arma el aviso del inicio
  const needsRestock = (p: ProductType) =>
    p.is_active && !p.is_out_of_stock && isLowStock(p, lowStockThreshold)
  const stockProduct = all.find((p) => p.id === stockProductId)
  const deleted = deletedProducts ?? []
  const withoutImage = (p: ProductType) => !p.image_url
  const counts = {
    no_image: all.filter(withoutImage).length,
    deleted: deleted.length,
    all: all.length,
    active: all.filter((p) => p.is_active).length,
    paused: all.filter((p) => !p.is_active).length,
    out_of_stock: all.filter(isSoldOut).length,
    low_stock: all.filter(needsRestock).length,
  }

  const statusOptions: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'Todos' },
    { key: 'active', label: 'Activos' },
    { key: 'paused', label: 'Pausados' },
    { key: 'out_of_stock', label: 'Agotados' },
    // Solo para quien controla el stock de algún producto
    ...(statusFilter === 'low_stock' || all.some((p) => p.stock != null)
      ? [{ key: 'low_stock' as const, label: 'Stock bajo' }]
      : []),
    // Solo cuando hay alguno
    ...(statusFilter === 'no_image' || counts.no_image > 0
      ? [{ key: 'no_image' as const, label: 'Sin foto' }]
      : []),
    ...(statusFilter === 'deleted' || counts.deleted > 0
      ? [{ key: 'deleted' as const, label: 'Eliminados' }]
      : []),
  ]
  const isDeletedView = statusFilter === 'deleted'

  const changeStatusFilter = (key: StatusFilter) => {
    setStatusFilter(key)
    // A los eliminados no se les cambia nada de a varios
    if (key === 'deleted') setSelectedIds(null)
    if (searchParams.get('filter')) setSearchParams({})
  }

  const brands = getBrands(all)
  // Si era la última con esa marca, el filtro ya no existe
  const brandFilter = searchBrand === NO_BRAND || brands.includes(searchBrand) ? searchBrand : ''

  const listed = isDeletedView ? deleted : all
  const filteredProducts = searchProducts(listed, searchName).filter((p) => {
    const matchesBrand =
      brandFilter === '' || (brandFilter === NO_BRAND ? !p.brand : p.brand === brandFilter)
    const matchesCategory = searchCategoryId === '' || p.category_id === searchCategoryId
    const matchesStatus =
      statusFilter === 'all' ||
      statusFilter === 'deleted' ||
      (statusFilter === 'no_image' && withoutImage(p)) ||
      (statusFilter === 'active' && p.is_active) ||
      (statusFilter === 'paused' && !p.is_active) ||
      (statusFilter === 'out_of_stock' && isSoldOut(p)) ||
      (statusFilter === 'low_stock' && needsRestock(p))
    return matchesBrand && matchesCategory && matchesStatus
  })

  // De la lista y no del Set: alguno se pudo haber eliminado
  const chosenIds = all.filter((p) => selectedIds?.has(p.id)).map((p) => p.id)
  const visibleIds = filteredProducts.map((p) => p.id)
  const hiddenChosen = chosenIds.filter((id) => !visibleIds.includes(id)).length
  const allVisibleChosen = visibleIds.every((id) => selectedIds?.has(id))

  const toggleVisible = () => {
    const next = new Set(selectedIds)
    for (const id of visibleIds) {
      if (allVisibleChosen) next.delete(id)
      else next.add(id)
    }
    setSelectedIds(next)
  }

  const categoryName = (id: string) => categories?.find((c) => c.id === id)?.name ?? '—'

  return (
    <div className={styles.page}>
      {/* Barra superior fija */}
      <div className={styles.filtersWrapper}>
        <div className={styles.filtersTop}>
          <label className={styles.searchBox}>
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Buscar por nombre, marca o descripción..."
              value={searchName}
              onChange={(e) => setSearchName(e.target.value)}
            />
          </label>

          <span className={styles.filterLabel}>Estado</span>
          <div className={styles.statusGroup}>
            {statusOptions.map((o) => (
              <button
                key={o.key}
                type="button"
                className={`${styles.chip} ${statusFilter === o.key ? styles.chipActive : ''}`}
                onClick={() => changeStatusFilter(o.key)}
              >
                {o.label}
                <span className={styles.chipCount}>{counts[o.key]}</span>
              </button>
            ))}
          </div>

          <button className={styles.createButton} onClick={openCreate}>
            <PlusIcon size={16} />
            Nuevo producto
          </button>
        </div>

        <div className={styles.filtersBottom}>
          <div className={`${styles.chipRow} ${styles.categoryRow}`}>
            <button
              type="button"
              className={`${styles.chip} ${searchCategoryId === '' ? styles.chipActive : ''}`}
              onClick={() => setSearchCategoryId('')}
            >
              Todas las categorías
            </button>
            {categories?.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`${styles.chip} ${searchCategoryId === c.id ? styles.chipActive : ''}`}
                onClick={() => setSearchCategoryId(searchCategoryId === c.id ? '' : c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>

          <div className={styles.tools}>
            {brands.length > 0 && (
              <select
                className={`${styles.toolButton} ${styles.brandSelect} ${brandFilter ? styles.toolActive : ''}`}
                value={brandFilter}
                onChange={(e) => setSearchBrand(e.target.value)}
                aria-label="Filtrar por marca"
              >
                <option value="">Marca: todas</option>
                <option value={NO_BRAND}>Sin marca</option>
                {brands.map((brand) => (
                  <option key={brand} value={brand}>
                    {brand}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              hidden={isDeletedView}
              className={`${styles.toolButton} ${selectedIds ? styles.toolActive : ''}`}
              aria-pressed={selectedIds !== null}
              onClick={() => setSelectedIds(selectedIds ? null : new Set())}
            >
              Seleccionar
            </button>
            <button
              type="button"
              hidden={isDeletedView}
              className={styles.toolButton}
              onClick={() => {
                // Con productos elegidos, el cambio es para esos
                if (chosenIds.length === 0) setSelectedIds(null)
                setIsPriceOpen(true)
              }}
            >
              Precios
            </button>
            <button
              type="button"
              hidden={isDeletedView}
              className={styles.toolButton}
              onClick={() => setIsSheetOpen(true)}
            >
              Planilla
            </button>
          </div>
        </div>
      </div>

      {/* Lista */}
      {isLoading ? (
        <p className={styles.loadingText}>Cargando productos...</p>
      ) : !listed.length ? (
        <p className={styles.emptyText}>
          {isDeletedView ? 'No hay productos eliminados.' : 'No hay productos todavía.'}
        </p>
      ) : filteredProducts.length === 0 ? (
        <p className={styles.emptyText}>No hay productos que coincidan con los filtros.</p>
      ) : (
        <ul className={styles.list}>
          {filteredProducts.map((product) => (
            <li
              key={product.id}
              className={`${styles.card} ${!product.is_active ? styles.cardInactive : ''} ${
                selectedIds?.has(product.id) ? styles.cardSelected : ''
              }`}
              onClick={() => {
                if (selectedIds) toggleSelected(product.id)
                else if (!isDeletedView) openEdit(product)
              }}
            >
              <div className={styles.cardImageWrap}>
                {product.image_url ? (
                  <img
                    src={product.image_url}
                    alt={product.name}
                    className={styles.cardImage}
                    loading="lazy"
                  />
                ) : (
                  <span className={styles.cardImagePlaceholder}>
                    <ImageIcon size={32} />
                  </span>
                )}
                {isDeletedView ? null : selectedIds ? (
                  <input
                    type="checkbox"
                    className={styles.cardCheck}
                    checked={selectedIds.has(product.id)}
                    onChange={() => toggleSelected(product.id)}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Elegir ${product.name}`}
                  />
                ) : (
                  <button
                    type="button"
                    className={`${styles.starButton} ${product.is_featured ? styles.starButtonOn : ''}`}
                    onClick={(e) => handleToggleFeatured(product, e)}
                    title={product.is_featured ? 'Quitar de destacados' : 'Marcar como destacado'}
                    aria-label={
                      product.is_featured ? 'Quitar de destacados' : 'Marcar como destacado'
                    }
                  >
                    <StarIcon size={16} filled={product.is_featured} />
                  </button>
                )}
                {!product.is_active && !isDeletedView && (
                  <span className={styles.pausedRibbon}>Pausado</span>
                )}
              </div>

              <div className={styles.cardBody}>
                <span className={styles.cardName} title={product.name}>
                  {product.name}
                </span>
                {product.description && (
                  <span className={styles.cardDesc} title={product.description}>
                    {product.description}
                  </span>
                )}
                <span className={styles.cardCategory}>
                  {categoryName(product.category_id)}
                  {product.brand && ` · ${product.brand}`}
                </span>
                <div className={styles.cardTags}>
                  {selectedIds || isDeletedView ? (
                    <span className={styles.cardPrice}>
                      {product.price != null ? formatPrice(product.price) : 'Sin precio'}
                    </span>
                  ) : (
                    <CardPrice
                      price={product.price}
                      label={product.price != null ? formatPrice(product.price) : 'Sin precio'}
                      productName={product.name}
                      onSave={(price) => savePrice(product, price)}
                    />
                  )}
                  {isSoldOut(product) && <span className={styles.tagOut}>Agotado</span>}
                  {product.is_featured && <span className={styles.tagFeatured}>Destacado</span>}
                </div>
              </div>

              {isDeletedView && (
                <div className={styles.cardFooter}>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.stockBtn} ${styles.iconBtnActivate}`}
                    onClick={() => void handleRestore(product)}
                    disabled={restoreProduct.isPending}
                  >
                    Recuperar
                  </button>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.stockBtn} ${styles.iconBtnDelete}`}
                    onClick={() => setProductToDestroy(product)}
                    disabled={destroyProduct.isPending}
                  >
                    Borrar definitivamente
                  </button>
                </div>
              )}

              {!selectedIds && !isDeletedView && (
                <div className={styles.cardFooter}>
                  <button
                    type="button"
                    className={`${styles.iconBtn} ${styles.stockBtn} ${
                      needsRestock(product) ? styles.stockBtnLow : ''
                    }`}
                    onClick={(e) => {
                      e.stopPropagation()
                      setStockProductId(product.id)
                    }}
                  >
                    {product.stock != null ? `Stock: ${product.stock}` : 'Controlar stock'}
                  </button>
                  <button
                    className={`${styles.iconBtn} ${
                      product.is_active ? styles.iconBtnPause : styles.iconBtnActivate
                    }`}
                    onClick={(e) => handleToggleActive(product, e)}
                    disabled={updateProduct.isPending}
                    title={product.is_active ? 'Pausar' : 'Activar'}
                  >
                    {product.is_active ? <PauseIcon size={15} /> : <PlayIcon size={15} />}
                    {product.is_active ? 'Pausar' : 'Activar'}
                  </button>
                  <button
                    className={styles.iconBtn}
                    onClick={(e) => {
                      e.stopPropagation()
                      openEdit(product)
                    }}
                    title="Editar"
                    aria-label="Editar"
                  >
                    <EditIcon size={15} />
                  </button>
                  <button
                    className={`${styles.iconBtn} ${styles.iconBtnDelete}`}
                    onClick={(e) => handleDeleteRequest(product, e)}
                    disabled={deleteProduct.isPending}
                    title="Eliminar"
                    aria-label="Eliminar"
                  >
                    <TrashIcon size={15} />
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {selectedIds && (
        <div className={styles.selectionBar}>
          <span className={styles.selectionCount} role="status">
            {chosenIds.length === 1 ? '1 elegido' : `${chosenIds.length} elegidos`}
            {hiddenChosen > 0 && (
              <small>
                {hiddenChosen === 1 ? '1 no se ve' : `${hiddenChosen} no se ven`} con estos filtros
              </small>
            )}
          </span>
          <button
            type="button"
            className={styles.toolButton}
            onClick={toggleVisible}
            disabled={visibleIds.length === 0}
          >
            {allVisibleChosen && visibleIds.length > 0 ? 'Ninguno' : `Todos (${visibleIds.length})`}
          </button>
          <button
            type="button"
            className={styles.toolButton}
            onClick={() => setIsBrandOpen(true)}
            disabled={chosenIds.length === 0}
          >
            Poner marca
          </button>
          <button
            type="button"
            className={styles.toolButton}
            onClick={() => setIsPriceOpen(true)}
            disabled={chosenIds.length === 0}
          >
            Cambiar precios
          </button>
          <button
            type="button"
            className={styles.selectionClose}
            onClick={() => setSelectedIds(null)}
            aria-label="Terminar la selección"
          >
            <CloseIcon size={18} />
          </button>
        </div>
      )}

      {/* Ventana centrada de edición / creación */}
      {isDialogOpen &&
        createPortal(
          <>
            <div className={styles.overlay} onClick={closeDialog} />
            <form className={styles.dialog} onSubmit={handleSubmit} role="dialog" aria-modal="true">
              <div className={styles.dialogHeader}>
                <h2 className={styles.dialogTitle}>
                  {isCreating ? 'Nuevo producto' : 'Editar producto'}
                </h2>
                <button
                  type="button"
                  className={styles.closeButton}
                  onClick={closeDialog}
                  aria-label="Cerrar"
                >
                  <CloseIcon size={18} />
                </button>
              </div>

              <div className={styles.dialogBody}>
                <div className={styles.imageCol}>
                  <div className={styles.imageBox}>
                    {imagePreview ? (
                      <img src={imagePreview} alt="Vista previa" className={styles.imagePreview} />
                    ) : (
                      <span className={styles.imageEmpty}>
                        <ImageIcon size={36} />
                        Sin imagen
                      </span>
                    )}
                  </div>
                  <label className={styles.fileButton}>
                    {imagePreview ? 'Cambiar imagen' : 'Subir imagen'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageFile}
                      disabled={isSaving}
                      className={styles.fileInput}
                    />
                  </label>
                  {form.imageFile && <span className={styles.fileName}>{form.imageFile.name}</span>}
                  {uploadImage.isPending && (
                    <p className={styles.uploadingText}>Subiendo imagen...</p>
                  )}
                </div>

                <div className={styles.fieldsCol}>
                  <div className={styles.field}>
                    <label className={styles.label}>Nombre *</label>
                    <input
                      name="name"
                      value={form.name}
                      onChange={handleField}
                      className={styles.input}
                      placeholder="Ej: Yerba mate 1 kg"
                      disabled={isSaving}
                      required
                    />
                  </div>

                  <div className={styles.field}>
                    <label className={styles.label}>Descripción</label>
                    <textarea
                      name="description"
                      value={form.description}
                      onChange={handleField}
                      className={styles.textarea}
                      placeholder="Descripción breve del producto"
                      rows={2}
                      disabled={isSaving}
                    />
                  </div>

                  <div className={styles.fieldRow}>
                    <div className={styles.field}>
                      <label className={styles.label}>Precio</label>
                      <input
                        name="price"
                        type="number"
                        min="0"
                        step="0.01"
                        value={form.price}
                        onChange={handleField}
                        className={styles.input}
                        placeholder="0"
                        disabled={isSaving}
                      />
                    </div>
                    <div className={styles.field}>
                      <label className={styles.label}>Categoría *</label>
                      <select
                        name="category_id"
                        value={form.category_id}
                        onChange={handleField}
                        className={styles.select}
                        disabled={isSaving}
                        required
                      >
                        <option value="">Seleccionar</option>
                        {categories?.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className={styles.field}>
                    <label className={styles.label} htmlFor="product-brand">
                      Marca
                    </label>
                    <input
                      id="product-brand"
                      name="brand"
                      list="product-brands"
                      autoComplete="off"
                      maxLength={MAX_BRAND_LENGTH}
                      value={form.brand}
                      onChange={handleField}
                      className={styles.input}
                      placeholder="Opcional. Ej: Quilmes"
                      disabled={isSaving}
                    />
                    <datalist id="product-brands">
                      {brands.map((brand) => (
                        <option key={brand} value={brand} />
                      ))}
                    </datalist>
                  </div>

                  <div className={styles.toggleList}>
                    <label className={styles.toggleRow}>
                      <span>
                        <strong>Producto activo</strong>
                        <small>Si está pausado, no se muestra en la tienda.</small>
                      </span>
                      <input
                        name="is_active"
                        type="checkbox"
                        className={styles.switch}
                        checked={form.is_active}
                        onChange={handleField}
                        disabled={isSaving}
                      />
                    </label>
                    <label className={styles.toggleRow}>
                      <span>
                        <strong>Destacado</strong>
                        <small>
                          Aparece en el carrusel de la tienda (
                          {featuredOthers + (form.is_featured ? 1 : 0)}/{MAX_FEATURED_PRODUCTS}).
                        </small>
                      </span>
                      <input
                        name="is_featured"
                        type="checkbox"
                        className={styles.switch}
                        checked={form.is_featured}
                        onChange={handleField}
                        disabled={isSaving || (featuredLimitReached && !form.is_featured)}
                      />
                    </label>
                    <label className={styles.toggleRow}>
                      <span>
                        <strong>Agotado</strong>
                        <small>
                          Se muestra en la tienda pero no se puede reservar. Si controlás el stock,
                          en 0 se agota solo.
                        </small>
                      </span>
                      <input
                        name="is_out_of_stock"
                        type="checkbox"
                        className={styles.switch}
                        checked={form.is_out_of_stock}
                        onChange={handleField}
                        disabled={isSaving}
                      />
                    </label>
                    {featuredLimitReached && !form.is_featured && (
                      <p className={styles.hintWarning}>
                        Ya hay {MAX_FEATURED_PRODUCTS} productos destacados. Quitá uno para poder
                        destacar este.
                      </p>
                    )}
                  </div>

                  {formError && (
                    <p className={styles.formError} role="alert">
                      <AlertIcon size={16} />
                      {formError}
                    </p>
                  )}
                </div>
              </div>

              <div className={styles.dialogFooter}>
                {!isCreating && selected && (
                  <button
                    type="button"
                    className={styles.deleteButton}
                    aria-label="Eliminar producto"
                    onClick={() => handleDeleteRequest(selected)}
                    disabled={isSaving}
                  >
                    <TrashIcon size={16} />
                    <span className={styles.deleteLabel}>Eliminar</span>
                  </button>
                )}
                {!isCreating && selected && (
                  <button
                    type="button"
                    className={`${styles.cancelButton} ${styles.duplicateButton}`}
                    onClick={duplicate}
                    disabled={isSaving}
                  >
                    Duplicar
                  </button>
                )}
                <span className={styles.footerSpacer} />
                <button
                  type="button"
                  className={styles.cancelButton}
                  onClick={closeDialog}
                  disabled={isSaving}
                >
                  Cancelar
                </button>
                <button type="submit" className={styles.saveButton} disabled={isSaving}>
                  {isSaving ? 'Guardando...' : isCreating ? 'Crear producto' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </>,
          document.body
        )}

      {toast && (
        <div className={styles.toast} role="status">
          {toast}
        </div>
      )}

      {stockProduct && (
        <StockModal product={stockProduct} threshold={lowStockThreshold} onClose={closeStock} />
      )}

      {isBrandOpen && (
        <BrandModal
          productIds={chosenIds}
          brands={brands}
          onClose={closeBrand}
          onSaved={(brand) => {
            const count = chosenIds.length === 1 ? '1 producto' : `${chosenIds.length} productos`
            setIsBrandOpen(false)
            setSelectedIds(null)
            showToast(brand ? `Marca "${brand}" puesta a ${count}.` : `${count} sin marca.`)
          }}
        />
      )}

      {isPriceOpen && (
        <PriceModal
          products={all}
          categories={categories ?? []}
          selectedIds={selectedIds}
          initialBrand={brandFilter === NO_BRAND ? '' : brandFilter}
          initialCategoryId={searchCategoryId}
          onApplied={() => setSelectedIds(null)}
          onClose={closePrice}
        />
      )}

      {isSheetOpen && <SheetModal onClose={closeSheet} />}

      {productToPause && (
        <ConfirmModal
          title="Pausar producto"
          message={`¿Pausar "${productToPause.name}"? Dejará de verse en la tienda hasta que lo actives de nuevo.`}
          confirmLabel="Pausar"
          isWarning={true}
          onConfirm={handlePauseConfirm}
          onCancel={() => setProductToPause(null)}
        />
      )}

      {confirmPauseOnSave && (
        <ConfirmModal
          title="Pausar producto"
          message={`Vas a guardar "${form.name.trim() || selected?.name}" como pausado. Dejará de verse en la tienda hasta que lo actives de nuevo.`}
          confirmLabel="Pausar y guardar"
          isWarning={true}
          onConfirm={() => {
            setConfirmPauseOnSave(false)
            void saveForm()
          }}
          onCancel={() => setConfirmPauseOnSave(false)}
        />
      )}

      {productToDelete && (
        <ConfirmModal
          title="Eliminar producto"
          message={`¿Eliminar "${productToDelete.name}"? Deja de verse en la tienda. Lo podés recuperar desde Eliminados.`}
          confirmLabel="Eliminar"
          isDanger={true}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setProductToDelete(null)}
        />
      )}

      {productToDestroy && (
        <ConfirmModal
          title="Borrar definitivamente"
          message={`¿Borrar "${productToDestroy.name}" para siempre? Las reservas ya hechas se conservan. Esta acción no se puede deshacer.`}
          confirmLabel="Borrar"
          isDanger={true}
          onConfirm={handleDestroyConfirm}
          onCancel={() => setProductToDestroy(null)}
        />
      )}
    </div>
  )
}

export default ProductsPage

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, MouseEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { type ProductType } from '@jaby/shared'
import LoadError from '../components/LoadError'
import Switch from '../components/Switch'
import { useCategories } from '../hooks/useCategories'
import {
  removeUnusedPhoto,
  useAllProducts,
  useDeleteProduct,
  useRestoreProduct,
  useSaveProduct,
  useUploadProductImage,
} from '../hooks/useProducts'
import { RejectedError, useReservedUnits } from '../hooks/useStock'
import { useToast } from '../hooks/useToast'
import { useUnsavedWarning } from '../hooks/useUnsavedWarning'
import { getBrands, MAX_BRAND_LENGTH } from '../lib/brands'
import {
  EMPTY_PRODUCT,
  NO_PRICE,
  onlyDigits,
  reviewProduct,
  toCopy,
  toProductForm,
  type ProductForm,
} from '../lib/productForm'
import { MAX_FEATURED_PRODUCTS } from '../lib/productList'
import bar from '../styles/bottomBar.module.css'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import notices from '../styles/notices.module.css'
import rows from '../styles/rows.module.css'
import styles from './ProductPage.module.css'

/** Un producto, nuevo o cargado, con su propia dirección. */
function ProductPage() {
  const { id } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { data: products, isError, refetch } = useAllProducts()

  const copyOf = (state as { copyOf?: string } | null)?.copyOf
  const product = products?.find((option) => option.id === id)
  const original = products?.find((option) => option.id === copyOf)

  const goBack = () => {
    // Con la dirección abierta directo no hay adónde volver; desde una copia se volvería al original
    if (!copyOf && (window.history.state as { idx?: number } | null)?.idx) navigate(-1)
    else navigate('/products')
  }

  const handleBack = (event: MouseEvent) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    goBack()
  }

  return (
    <>
      <Link to="/products" className={styles.back} onClick={handleBack}>
        ← Volver
      </Link>
      {!products ? (
        isError ? (
          <LoadError message="No se pudo cargar." onRetry={() => void refetch()} />
        ) : (
          <p role="status">Cargando...</p>
        )
      ) : id && !product ? (
        <h1 className={styles.title}>No encontramos ese producto</h1>
      ) : product?.deleted_at ? (
        <DeletedProduct product={product} />
      ) : (
        <ProductEditor
          key={id ?? 'nuevo'}
          product={product}
          original={original}
          products={products}
          onLeave={goBack}
        />
      )}
    </>
  )
}

function DeletedProduct({ product }: { product: ProductType }) {
  const restore = useRestoreProduct()
  return (
    <>
      <h1 className={styles.title}>{product.name}</h1>
      <div className={`${notices.notice} ${notices.warning} ${styles.columns}`}>
        <p>Está en Eliminados. Si lo recuperás vuelve pausado, con todo lo que tenía.</p>
        <button
          type="button"
          className={buttons.button}
          onClick={() => restore.mutate(product)}
          disabled={restore.isPending}
        >
          {restore.isPending ? 'Guardando...' : 'Recuperar'}
        </button>
      </div>
      {restore.isError && (
        <p className={fields.error} role="alert">
          No se pudo recuperar. Revisá la conexión.
        </p>
      )}
    </>
  )
}

interface ProductEditorProps {
  /** Sin producto, es un alta. */
  product?: ProductType
  /** El que se duplica. */
  original?: ProductType
  products: ProductType[]
  onLeave: () => void
}

function ProductEditor({ product, original, products, onLeave }: ProductEditorProps) {
  const navigate = useNavigate()
  const showToast = useToast()
  const { data: categories } = useCategories()
  const { data: reservedUnits = {} } = useReservedUnits(product?.stock != null)
  const { refetch } = useAllProducts()
  const save = useSaveProduct()
  const upload = useUploadProductImage()
  const remove = useDeleteProduct()
  const restore = useRestoreProduct()

  const [initial, setInitial] = useState<ProductForm>(() =>
    product ? toProductForm(product) : original ? toCopy(original) : EMPTY_PRODUCT
  )
  const [form, setForm] = useState(initial)
  const [photo, setPhoto] = useState<File | null>(null)
  // Al reintentar no se sube otra vez
  const uploaded = useRef<{ file: File; url: string } | null>(null)
  // Un reintento del alta encuentra el producto y no crea otro
  const [productId] = useState(() => product?.id ?? crypto.randomUUID())
  // El stock que se veía al escribir otro
  const [seenStock, setSeenStock] = useState<number | null>(null)
  const [failure, setFailure] = useState<{ message: string; field?: string } | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [isDone, setIsDone] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  const isDirty = photo !== null || JSON.stringify(form) !== JSON.stringify(initial)
  const { dialog } = useUnsavedWarning(isDirty && !isDone)

  // Después del aviso de cambios sin guardar, que ya se enteró de que no queda ninguno
  const leave = useRef(onLeave)
  leave.current = onLeave
  useEffect(() => {
    if (isDone) leave.current()
  }, [isDone])

  useEffect(() => {
    if (failure?.field) {
      formRef.current?.querySelector<HTMLElement>(`[name="${failure.field}"]`)?.focus()
    }
  }, [failure])

  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo])
  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl)
    }
  }, [photoUrl])

  const change = (changes: Partial<ProductForm>) => setForm((prev) => ({ ...prev, ...changes }))

  const handleText = (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => change({ [event.target.name]: event.target.value })

  const handlePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Para poder elegir de nuevo el mismo archivo
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setFailure({ message: 'El archivo tiene que ser una imagen.' })
      return
    }
    setPhoto(file)
    setFailure(null)
  }

  const uploadPhoto = async (file: File) => {
    if (uploaded.current?.file !== file) {
      uploaded.current = { file, url: await upload.mutateAsync(file) }
    }
    return uploaded.current.url
  }

  const currentStock = product?.stock ?? null
  const stockText = form.stock ?? (currentStock === null ? '' : String(currentStock))

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isSaving) return
    const review = reviewProduct(form, product ? initial : null)
    if ('failure' in review) {
      // Otro objeto cada vez: vuelve a llevar al campo
      setFailure({ ...review.failure })
      return
    }
    setFailure(null)
    setIsSaving(true)

    const { changes, stock } = review
    if (photo) {
      try {
        changes.image_url = await uploadPhoto(photo)
      } catch {
        setFailure({
          message: 'No se pudo subir la foto y no se guardó nada. Probá de nuevo o con otra foto.',
        })
        setIsSaving(false)
        return
      }
    }

    let saved: ProductType
    try {
      saved = await save.mutateAsync({
        id: productId,
        isNew: !product,
        changes,
        stock:
          stock === undefined || (product && stock === currentStock)
            ? undefined
            : { before: seenStock, after: stock },
      })
    } catch (error) {
      if (error instanceof RejectedError) {
        // Si lo que cambió es el stock, el próximo intento parte del que hay ahora
        const { data } = await refetch()
        setSeenStock(data?.find(({ id }) => id === productId)?.stock ?? null)
      }
      setFailure({ message: (error as Error).message })
      setIsSaving(false)
      return
    }

    if (changes.image_url && product?.image_url) void removeUnusedPhoto(product.image_url)
    // La base la escribe como en los otros productos de esa marca
    const isBrandRewritten =
      !!changes.brand && !!saved.brand && saved.brand !== changes.brand.replace(/\s+/g, ' ')
    showToast(
      `${saved.name}: ${product ? 'guardado' : saved.is_active ? 'ya está en la tienda' : 'creado, en pausa'}.${
        isBrandRewritten ? ` La marca quedó como ${saved.brand}, igual que en los otros.` : ''
      }`,
      { isLong: isBrandRewritten }
    )
    setIsDone(true)
  }

  const discard = () => {
    if (!product) {
      setIsDone(true)
      return
    }
    // A lo que hay ahora: pudo cambiar desde que se abrió
    const fresh = toProductForm(product)
    setInitial(fresh)
    setForm(fresh)
    setPhoto(null)
    setFailure(null)
  }

  const handleDelete = async (deleted: ProductType) => {
    try {
      await remove.mutateAsync(deleted.id)
    } catch {
      setFailure({ message: 'No se pudo eliminar. Revisá la conexión e intentá de nuevo.' })
      return
    }
    const undo = async () => {
      try {
        await restore.mutateAsync(deleted)
        showToast(`${deleted.name}: volvió como estaba.`)
      } catch {
        showToast('No se pudo recuperar. Buscalo en Eliminados.', { isLong: true })
      }
    }
    showToast(`${deleted.name}: pasó a Eliminados.`, {
      action: { label: 'Deshacer', onClick: () => void undo() },
    })
    setIsDone(true)
  }

  const listed = products.filter((option) => !option.deleted_at)
  const isFeaturedFull =
    listed.filter((option) => option.is_featured && option.id !== productId).length >=
    MAX_FEATURED_PRODUCTS
  const reserved = product ? (reservedUnits[product.id] ?? 0) : 0
  const image = photoUrl ?? form.image_url
  const isBusy = isSaving || remove.isPending
  const invalid = (field: keyof ProductForm) => failure?.field === field || undefined

  return (
    <>
      <h1 className={styles.title}>{product ? product.name : 'Nuevo producto'}</h1>
      <form ref={formRef} onSubmit={handleSubmit} noValidate>
        <fieldset className={styles.columns} disabled={isBusy}>
          <div className={styles.column}>
            <label className={fields.field}>
              <span className={fields.label}>Nombre</span>
              <input
                name="name"
                className={fields.input}
                autoComplete="off"
                placeholder="Ej: Yerba mate"
                value={form.name}
                onChange={handleText}
                aria-invalid={invalid('name')}
              />
            </label>
            <label className={fields.field}>
              <span className={fields.label}>Descripción</span>
              <textarea
                name="description"
                className={fields.input}
                rows={2}
                placeholder="Ej: 1 kg, lata 473 ml"
                value={form.description}
                onChange={handleText}
              />
            </label>
            <div className={styles.pair}>
              <label className={fields.field}>
                <span className={fields.label}>Precio</span>
                <input
                  name="price"
                  className={fields.input}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="Ej: 1500"
                  value={form.price}
                  onChange={handleText}
                  aria-invalid={invalid('price')}
                />
              </label>
              <label className={fields.field}>
                <span className={fields.label}>Categoría</span>
                <select
                  name="category_id"
                  className={fields.input}
                  value={form.category_id}
                  onChange={handleText}
                  aria-invalid={invalid('category_id')}
                >
                  <option value="">Elegir</option>
                  {categories?.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                {categories?.length === 0 && (
                  <span className={fields.help}>
                    Primero <Link to="/categories">creá una categoría</Link>.
                  </span>
                )}
              </label>
            </div>
            <label className={fields.field}>
              <span className={fields.label}>Marca (opcional)</span>
              <input
                name="brand"
                className={fields.input}
                list="product-brands"
                autoComplete="off"
                maxLength={MAX_BRAND_LENGTH}
                value={form.brand}
                onChange={handleText}
              />
              <datalist id="product-brands">
                {getBrands(listed).map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </label>
            <div className={styles.photoRow}>
              {image ? (
                <img src={image} alt="Foto del producto" className={styles.photo} />
              ) : (
                <span className={styles.photo}>Sin foto</span>
              )}
              <label className={`${buttons.button} ${styles.file}`}>
                {image ? 'Cambiar foto' : 'Subir foto'}
                <input type="file" accept="image/*" onChange={handlePhoto} />
              </label>
            </div>
          </div>

          <div className={styles.column}>
            <section className={styles.box}>
              <h2>En la tienda</h2>
              <Switch
                isOn={form.is_active}
                text={form.is_active ? 'Se ve' : 'Pausado'}
                label="Se ve en la tienda"
                onChange={() => change({ is_active: !form.is_active })}
              />
              {form.is_active && !form.price.trim() && <p className={fields.help}>{NO_PRICE}</p>}
              <Switch
                isOn={form.is_featured}
                text="Destacado"
                disabled={!form.is_featured && isFeaturedFull}
                onChange={() => change({ is_featured: !form.is_featured })}
              />
              {!form.is_featured && isFeaturedFull && (
                <p className={fields.help}>
                  Ya hay {MAX_FEATURED_PRODUCTS} destacados: quitá uno para sumar otro.
                </p>
              )}
            </section>
            <section className={styles.box}>
              <h2>Stock</h2>
              <Switch
                isOn={!form.is_out_of_stock}
                text={form.is_out_of_stock ? 'No hay' : 'Hay'}
                label="Hay para vender"
                onChange={() => change({ is_out_of_stock: !form.is_out_of_stock })}
              />
              <label className={fields.field}>
                <span className={fields.label}>Cuántas hay</span>
                <input
                  className={fields.input}
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="Vacío: no se cuenta"
                  value={stockText}
                  onChange={(event) => {
                    change({ stock: onlyDigits(event.target.value) })
                    setSeenStock(currentStock)
                  }}
                />
                <span className={fields.help}>
                  {stockText === ''
                    ? 'Con una cantidad, cada reserva descuenta sola.'
                    : 'Cada reserva descuenta sola. En 0, la tienda lo muestra agotado.'}
                  {reserved > 0 &&
                    ` Si contás, no sumes ${reserved === 1 ? 'la que está reservada' : `las ${reserved} que están reservadas`} sin entregar.`}
                </span>
              </label>
              {product && currentStock !== null && (
                <Link to={`/stock/movimientos?producto=${product.id}`} className={styles.link}>
                  Ver movimientos
                </Link>
              )}
            </section>
            {product && (
              <div className={styles.actions}>
                <button
                  type="button"
                  className={buttons.button}
                  onClick={() => navigate('/products/nuevo', { state: { copyOf: product.id } })}
                >
                  Duplicar
                </button>
                <button
                  type="button"
                  className={`${buttons.button} ${buttons.danger}`}
                  onClick={() => void handleDelete(product)}
                >
                  {remove.isPending ? 'Eliminando...' : 'Eliminar'}
                </button>
              </div>
            )}
          </div>
        </fieldset>

        {(isDirty || !product || failure) && (
          <div className={bar.bar}>
            <div className={bar.text}>
              {failure ? (
                <p className={fields.error} role="alert">
                  {failure.message}
                </p>
              ) : (
                <span className={rows.soft}>
                  {isDirty ? 'Hay cambios sin guardar' : 'Completá los datos'}
                </span>
              )}
            </div>
            <div className={bar.buttons}>
              <button type="button" className={buttons.button} onClick={discard} disabled={isBusy}>
                Descartar
              </button>
              <button
                type="submit"
                className={`${buttons.button} ${buttons.primary}`}
                disabled={isBusy}
              >
                {isSaving ? 'Guardando...' : product ? 'Guardar' : 'Crear producto'}
              </button>
            </div>
          </div>
        )}
      </form>
      {dialog}
    </>
  )
}

export default ProductPage

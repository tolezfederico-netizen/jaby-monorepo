import { useRef, useState } from 'react'
import { isSoldOut, searchProducts, type ProductType } from '@jaby/shared'
import { useProducts, useSaveProduct } from '../hooks/useProducts'
import { useToast } from '../hooks/useToast'
import { MAX_FEATURED_PRODUCTS } from '../lib/productList'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import rows from '../styles/rows.module.css'
import tags from '../styles/tags.module.css'
import { Block } from './Block'
import Dialog from './Dialog'
import LoadError from './LoadError'
import styles from './Showcase.module.css'

// En la ventana no hace falta la lista entera: para eso está el buscador
const MAX_OPTIONS = 30

/** Los que la tienda muestra primero. */
function FeaturedBlock() {
  const { data: products, isError, refetch } = useProducts()
  const saveProduct = useSaveProduct()
  const showToast = useToast()
  const [isAdding, setIsAdding] = useState(false)

  const featured = (products ?? []).filter((product) => product.is_featured)
  const isFull = featured.length >= MAX_FEATURED_PRODUCTS
  // "Deshacer" se toca después: tiene que contar los que hay en ese momento
  const count = useRef(0)
  count.current = featured.length

  const setFeatured = async (product: ProductType, isFeatured: boolean, isUndo = false) => {
    if (isFeatured && count.current >= MAX_FEATURED_PRODUCTS) {
      showToast(`Ya hay ${MAX_FEATURED_PRODUCTS} destacados: quitá uno para sumar otro.`)
      return
    }
    try {
      await saveProduct.mutateAsync({ id: product.id, changes: { is_featured: isFeatured } })
    } catch (error) {
      showToast((error as Error).message, { isLong: true })
      return
    }
    if (isUndo) {
      showToast(`${product.name}: quedó como estaba.`)
      return
    }
    showToast(
      isFeatured ? `${product.name}: destacado.` : `${product.name}: ya no está destacado.`,
      {
        action: { label: 'Deshacer', onClick: () => void setFeatured(product, !isFeatured, true) },
      }
    )
  }

  return (
    <Block
      title="Destacados"
      help={`Lo primero que ve el cliente en la tienda. Hasta ${MAX_FEATURED_PRODUCTS}.`}
    >
      {!products ? (
        isError ? (
          <LoadError
            message="No se pudieron cargar los productos."
            onRetry={() => void refetch()}
          />
        ) : (
          <p role="status">Cargando...</p>
        )
      ) : (
        <>
          {featured.length === 0 ? (
            <p className={rows.soft}>Todavía no hay ninguno destacado.</p>
          ) : (
            <ul className={rows.list}>
              {featured.map((product) => (
                <li key={product.id} className={styles.row}>
                  <ProductLine product={product} />
                  <button
                    type="button"
                    className={buttons.button}
                    aria-label={`Quitar ${product.name} de destacados`}
                    disabled={saveProduct.isPending}
                    onClick={() => void setFeatured(product, false)}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className={styles.foot}>
            <button
              type="button"
              className={buttons.button}
              disabled={isFull || saveProduct.isPending}
              onClick={() => setIsAdding(true)}
            >
              Sumar un producto
            </button>
            <span className={rows.soft}>
              {featured.length} de {MAX_FEATURED_PRODUCTS}
              {isFull && '. Quitá uno para sumar otro.'}
            </span>
          </div>
        </>
      )}

      {isAdding && (
        <AddDialog
          products={(products ?? []).filter((product) => !product.is_featured)}
          onClose={() => setIsAdding(false)}
          onAdd={(product) => {
            setIsAdding(false)
            void setFeatured(product, true)
          }}
        />
      )}
    </Block>
  )
}

function ProductLine({ product }: { product: ProductType }) {
  const { name, description, image_url, is_active } = product
  return (
    <>
      {image_url ? (
        <img src={image_url} alt="" loading="lazy" className={rows.photo} />
      ) : (
        <span className={`${rows.photo} ${styles.noPhoto}`}>Sin foto</span>
      )}
      <span className={`${rows.main} ${styles.grow}`}>
        <strong>{name}</strong> <span className={rows.soft}>{description}</span>
        {(!is_active || isSoldOut(product)) && (
          <span className={styles.below}>
            <span className={`${tags.tag} ${tags.attention}`}>
              {is_active ? 'No hay' : 'Pausado: no se ve'}
            </span>
          </span>
        )}
      </span>
    </>
  )
}

interface AddDialogProps {
  products: ProductType[]
  onAdd: (product: ProductType) => void
  onClose: () => void
}

function AddDialog({ products, onAdd, onClose }: AddDialogProps) {
  const [text, setText] = useState('')
  const found = searchProducts(products, text)

  return (
    <Dialog
      title="Sumar a destacados"
      onClose={onClose}
      actions={
        <button type="button" className={buttons.button} onClick={onClose}>
          Volver
        </button>
      }
    >
      <input
        type="search"
        className={fields.input}
        placeholder="Nombre, descripción o marca"
        aria-label="Buscar productos"
        autoComplete="off"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {found.length === 0 ? (
        <p className={rows.soft}>No hay productos con esa búsqueda.</p>
      ) : (
        <ul className={`${rows.list} ${styles.options}`}>
          {found.slice(0, MAX_OPTIONS).map((product) => (
            <li key={product.id}>
              <button type="button" className={styles.option} onClick={() => onAdd(product)}>
                <ProductLine product={product} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {found.length > MAX_OPTIONS && (
        <p className={rows.soft}>Se muestran {MAX_OPTIONS}. Buscá para ver los demás.</p>
      )}
    </Dialog>
  )
}

export default FeaturedBlock

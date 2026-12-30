import { useState } from 'react'
import type { FormEvent } from 'react'
import type { ProductType } from '@jaby/shared'
import { parsePrice, toProductForm } from '../lib/productForm'
import { formatPrice } from '../lib/prices'
import fields from '../styles/fields.module.css'
import buttons from '../styles/buttons.module.css'
import styles from './PriceCell.module.css'

interface PriceCellProps {
  product: ProductType
  /** Devuelve false si no se pudo guardar: el campo queda abierto. */
  onSave: (price: number) => Promise<boolean>
}

/** El precio en la lista: se toca, se escribe y se guarda con Enter o con "Listo". */
function PriceCell({ product, onSave }: PriceCellProps) {
  const [text, setText] = useState<string | null>(null)
  const [isInvalid, setIsInvalid] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  if (text === null) {
    return (
      <button
        type="button"
        className={`${styles.price} ${product.price == null ? styles.missing : ''}`}
        onClick={() => setText(toProductForm(product).price)}
        aria-label={`Cambiar el precio de ${product.name}`}
        title="Tocar para cambiar"
      >
        {product.price == null ? 'Sin precio' : formatPrice(product.price)}
      </button>
    )
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isSaving) return
    const price = parsePrice(text)
    // Vacío no quita el precio: eso se hace desde la ficha
    if (price === null || price === product.price) {
      setText(null)
      return
    }
    setIsInvalid(price === undefined)
    if (price === undefined) return
    setIsSaving(true)
    const isSaved = await onSave(price)
    setIsSaving(false)
    if (isSaved) setText(null)
  }

  return (
    <form
      className={styles.editor}
      onSubmit={handleSubmit}
      // Tocar afuera descarta; "Listo" está adentro y no cuenta
      onBlur={(event) => {
        if (!isSaving && !event.currentTarget.contains(event.relatedTarget)) setText(null)
      }}
    >
      <input
        className={fields.input}
        inputMode="decimal"
        autoComplete="off"
        autoFocus
        onFocus={(event) => event.target.select()}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && setText(null)}
        readOnly={isSaving}
        aria-invalid={isInvalid || undefined}
        aria-label={`Precio de ${product.name}`}
      />
      <button type="submit" className={buttons.button} disabled={isSaving}>
        Listo
      </button>
    </form>
  )
}

export default PriceCell

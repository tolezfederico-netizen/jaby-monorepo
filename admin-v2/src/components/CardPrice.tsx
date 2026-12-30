import { useState } from 'react'
import styles from './CardPrice.module.css'

interface CardPriceProps {
  price: number | null | undefined
  label: string
  productName: string
  /** Devuelve false si no se pudo guardar: el campo queda abierto. */
  onSave: (price: number) => Promise<boolean>
}

/** El precio de la tarjeta: se toca, se escribe y se guarda con Enter o con la tilde. */
function CardPrice({ price, label, productName, onSave }: CardPriceProps) {
  const [value, setValue] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  if (value === null) {
    return (
      <button
        type="button"
        className={styles.price}
        onClick={(e) => {
          e.stopPropagation()
          setValue(price != null ? String(price) : '')
        }}
        aria-label={`Cambiar el precio de ${productName}`}
        title="Cambiar el precio"
      >
        {label}
      </button>
    )
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    // Vacío no quita el precio: eso se hace desde el formulario
    if (value === '' || Number(value) === price) {
      setValue(null)
      return
    }
    setIsSaving(true)
    const saved = await onSave(Number(value))
    setIsSaving(false)
    if (saved) setValue(null)
  }

  return (
    <form
      className={styles.editor}
      onSubmit={submit}
      onClick={(e) => e.stopPropagation()}
      // Tocar afuera descarta; la tilde está adentro y no cuenta
      onBlur={(e) => {
        if (!isSaving && !e.currentTarget.contains(e.relatedTarget)) setValue(null)
      }}
    >
      <input
        className={styles.input}
        type="number"
        inputMode="decimal"
        min="0"
        step="0.01"
        autoFocus
        onFocus={(e) => e.target.select()}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setValue(null)
        }}
        readOnly={isSaving}
        aria-label={`Precio de ${productName}`}
      />
      <button type="submit" className={styles.save} disabled={isSaving} aria-label="Guardar precio">
        ✓
      </button>
    </form>
  )
}

export default CardPrice

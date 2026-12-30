import { useState } from 'react'
import type { FormEvent } from 'react'
import { useSetProductsBrand } from '../hooks/useProducts'
import { MAX_BRAND_LENGTH } from '../lib/brands'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import Dialog from './Dialog'

interface BrandDialogProps {
  productIds: string[]
  brands: string[]
  onClose: () => void
  /** Recibe la marca como quedó escrita, o null si se quitó. */
  onSaved: (brand: string | null) => void
}

/** Pone la misma marca a varios productos, o se la quita. */
function BrandDialog({ productIds, brands, onClose, onSaved }: BrandDialogProps) {
  const setProductsBrand = useSetProductsBrand()
  const [brand, setBrand] = useState('')
  const isSaving = setProductsBrand.isPending

  const save = (value: string | null) =>
    setProductsBrand.mutate({ ids: productIds, brand: value }, { onSuccess: onSaved })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (brand.trim() && !isSaving) save(brand)
  }

  return (
    <Dialog
      title={`Marca de ${productIds.length === 1 ? '1 producto' : `${productIds.length} productos`}`}
      onClose={() => !isSaving && onClose()}
      actions={
        <>
          <button
            type="button"
            className={`${buttons.button} ${buttons.danger}`}
            onClick={() => save(null)}
            disabled={isSaving}
          >
            Quitarles la marca
          </button>
          <button type="button" className={buttons.button} onClick={onClose} disabled={isSaving}>
            Volver
          </button>
          <button
            type="submit"
            form="brand-form"
            className={`${buttons.button} ${buttons.primary}`}
            disabled={isSaving || !brand.trim()}
          >
            {isSaving ? 'Guardando...' : 'Poner marca'}
          </button>
        </>
      }
    >
      <form id="brand-form" onSubmit={handleSubmit}>
        <label className={fields.field}>
          <span className={fields.label}>Marca</span>
          <input
            list="brand-options"
            autoComplete="off"
            autoFocus
            maxLength={MAX_BRAND_LENGTH}
            className={fields.input}
            placeholder="Ej: Quilmes"
            value={brand}
            onChange={(event) => setBrand(event.target.value)}
            disabled={isSaving}
          />
          <span className={fields.help}>
            Si ya existe escrita de otra forma, queda como estaba. Para corregirla, elegí todos sus
            productos y ponésela de nuevo.
          </span>
        </label>
        <datalist id="brand-options">
          {brands.map((option) => (
            <option key={option} value={option} />
          ))}
        </datalist>
      </form>
      {setProductsBrand.isError && (
        <p className={fields.error} role="alert">
          {setProductsBrand.error.message}
        </p>
      )}
    </Dialog>
  )
}

export default BrandDialog

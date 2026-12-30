import { useState } from 'react'
import type { FormEvent } from 'react'
import type { AgeRestrictionType, CategoryType } from '@jaby/shared'
import { useCreateCategory, useDeleteCategory, useUpdateCategory } from '../hooks/useCategories'
import { useToast } from '../hooks/useToast'
import { AGE_RESTRICTIONS } from '../lib/categories'
import buttons from '../styles/buttons.module.css'
import chips from '../styles/chips.module.css'
import fields from '../styles/fields.module.css'
import Dialog from './Dialog'

interface CategoryDialogProps {
  /** Sin categoría, es una nueva. */
  category?: CategoryType
  categories: CategoryType[]
  /** Por qué no se puede eliminar, o null si se puede. */
  deleteBlock: string | null
  onClose: () => void
}

/** Nombre y edad de una categoría; también se elimina desde acá. */
function CategoryDialog({ category, categories, deleteBlock, onClose }: CategoryDialogProps) {
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const remove = useDeleteCategory()
  const showToast = useToast()
  const [name, setName] = useState(category?.name ?? '')
  // Null = sin definir
  const [age, setAge] = useState<AgeRestrictionType | null>(category?.age_restriction ?? null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isBusy = create.isPending || update.isPending || remove.isPending

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isBusy) return
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Falta el nombre.')
      return
    }
    const isRepeated = categories.some(
      (other) => other.id !== category?.id && other.name.toLowerCase() === trimmed.toLowerCase()
    )
    if (isRepeated) {
      setError('Ya hay una categoría con ese nombre.')
      return
    }
    setError(null)
    const payload = { name: trimmed, ...(age && { age_restriction: age }) }
    try {
      if (category) await update.mutateAsync({ id: category.id, payload })
      else await create.mutateAsync(payload)
    } catch {
      setError('No se pudo guardar. Revisá la conexión e intentá de nuevo.')
      return
    }
    showToast(category ? `${trimmed}: guardada.` : `${trimmed}: creada, al final de la lista.`)
    onClose()
  }

  const handleDelete = async () => {
    if (!category) return
    setError(null)
    try {
      await remove.mutateAsync(category.id)
    } catch {
      setError('No se pudo eliminar. Fijate que no tenga productos e intentá de nuevo.')
      return
    }
    showToast(`${category.name}: eliminada.`)
    onClose()
  }

  if (category && isDeleting) {
    return (
      <Dialog
        title={`Eliminar ${category.name}`}
        onClose={() => !isBusy && onClose()}
        actions={
          <>
            <button
              type="button"
              className={buttons.button}
              onClick={() => setIsDeleting(false)}
              disabled={isBusy}
            >
              Volver
            </button>
            <button
              type="button"
              className={`${buttons.button} ${buttons.danger}`}
              onClick={() => void handleDelete()}
              disabled={isBusy}
            >
              {remove.isPending ? 'Eliminando...' : 'Eliminar'}
            </button>
          </>
        }
      >
        <p>No tiene productos. No se puede recuperar.</p>
        {error && (
          <p className={fields.error} role="alert">
            {error}
          </p>
        )}
      </Dialog>
    )
  }

  return (
    <Dialog
      title={category ? 'Editar categoría' : 'Nueva categoría'}
      onClose={() => !isBusy && onClose()}
      actions={
        <>
          {category && (
            <button
              type="button"
              className={`${buttons.button} ${buttons.danger}`}
              onClick={() => (deleteBlock ? setError(deleteBlock) : setIsDeleting(true))}
              disabled={isBusy}
            >
              Eliminar
            </button>
          )}
          <button type="button" className={buttons.button} onClick={onClose} disabled={isBusy}>
            Volver
          </button>
          <button
            type="submit"
            form="category-form"
            className={`${buttons.button} ${buttons.primary}`}
            disabled={isBusy}
          >
            {isBusy ? 'Guardando...' : category ? 'Guardar' : 'Crear'}
          </button>
        </>
      }
    >
      <form id="category-form" onSubmit={handleSubmit}>
        <label className={fields.field}>
          <span className={fields.label}>Nombre</span>
          <input
            className={fields.input}
            autoComplete="off"
            placeholder="Ej: Bebidas"
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={isBusy}
          />
        </label>
      </form>
      <div className={fields.field} role="group" aria-label="¿Es solo para mayores de 18?">
        <span className={fields.label}>¿Es solo para mayores de 18?</span>
        <div className={chips.chips}>
          {AGE_RESTRICTIONS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              className={chips.chip}
              aria-pressed={age === value}
              onClick={() => setAge(value)}
              disabled={isBusy}
            >
              {label}
            </button>
          ))}
        </div>
        <span className={fields.help}>
          {AGE_RESTRICTIONS.find(({ value }) => value === age)?.help ??
            'Sin definir: la tienda pide ser mayor de 18 por las dudas.'}{' '}
          Si mezcla productos, conviene separarlos en dos categorías.
        </span>
      </div>
      {error && (
        <p className={fields.error} role="alert">
          {error}
        </p>
      )}
    </Dialog>
  )
}

export default CategoryDialog

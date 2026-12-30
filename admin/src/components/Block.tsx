import { createContext, useContext, useEffect, useRef, useState } from 'react'
import type { FormEvent, InputHTMLAttributes, ReactNode } from 'react'
import type { Editing } from '../hooks/useEditing'
import { useToast } from '../hooks/useToast'
import type { Failure, Review } from '../lib/settings'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import styles from './Block.module.css'

interface BlockProps {
  title: string
  help: string
  children: ReactNode
}

/** Una parte de una pantalla: a la izquierda qué es, a la derecha lo cargado o su formulario. */
export function Block({ title, help, children }: BlockProps) {
  return (
    <section className={styles.block}>
      <div>
        <h2>{title}</h2>
        <p className={styles.soft}>{help}</p>
      </div>
      <div>{children}</div>
    </section>
  )
}

/** Lo cargado, con sus botones a la derecha. */
export function Value({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <div className={styles.value}>
      <div>{children}</div>
      <div className={styles.buttons}>{actions}</div>
    </div>
  )
}

interface EditButtonProps {
  editing: Editing
  id: string
  /** Qué se edita, para los lectores de pantalla: "el horario". */
  of: string
}

export function EditButton({ editing, id, of }: EditButtonProps) {
  const ref = useRef<HTMLButtonElement>(null)
  const wasClosed = editing.closedId === id

  useEffect(() => {
    if (wasClosed) ref.current?.focus()
  }, [wasClosed])

  return (
    <button
      ref={ref}
      type="button"
      className={buttons.button}
      aria-label={`Editar ${of}`}
      onClick={() => editing.open(id)}
    >
      Editar
    </button>
  )
}

const FailedField = createContext<string | undefined>(undefined)

interface BlockFormProps<T> {
  editing: Editing
  isDirty: boolean
  /** Lo que se guarda, o qué lo frena. */
  review: () => Review<T>
  onSave: (changes: T) => Promise<unknown>
  children: ReactNode
}

export function BlockForm<T>({ editing, isDirty, review, onSave, children }: BlockFormProps<T>) {
  const form = useRef<HTMLFormElement>(null)
  const showToast = useToast()
  const [isSaving, setIsSaving] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const { markDirty } = editing

  useEffect(() => {
    markDirty(isDirty)
    return () => markDirty(false)
  }, [markDirty, isDirty])

  useEffect(() => {
    form.current?.querySelector<HTMLElement>('input, [role="switch"]')?.focus()
  }, [])

  useEffect(() => {
    if (failure?.field)
      form.current?.querySelector<HTMLElement>(`[name="${failure.field}"]`)?.focus()
  }, [failure])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (isSaving) return
    const result = review()
    if ('failure' in result) {
      setFailure(result.failure)
      return
    }
    setFailure(null)
    setIsSaving(true)
    try {
      await onSave(result.changes)
      showToast('Guardado.')
      editing.close()
    } catch {
      setFailure({ message: 'No se pudo guardar. Revisá la conexión e intentá de nuevo.' })
      setIsSaving(false)
    }
  }

  return (
    <form ref={form} className={styles.form} onSubmit={handleSubmit}>
      <fieldset className={styles.fields} disabled={isSaving}>
        <FailedField.Provider value={failure?.field}>{children}</FailedField.Provider>
      </fieldset>
      <div className={styles.actions}>
        {failure && (
          <p className={fields.error} role="alert">
            {failure.message}
          </p>
        )}
        <button
          type="button"
          className={`${buttons.button} ${styles.plain}`}
          onClick={editing.close}
          disabled={isSaving}
        >
          Cancelar
        </button>
        <button
          type="submit"
          className={`${buttons.button} ${buttons.primary}`}
          disabled={isSaving}
        >
          {isSaving ? 'Guardando...' : 'Guardar'}
        </button>
      </div>
    </form>
  )
}

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string
  name: string
  value: string
  help?: string
  onChange: (value: string) => void
}

export function Field({ label, help, onChange, ...input }: FieldProps) {
  const failed = useContext(FailedField) === input.name
  return (
    <label className={fields.field}>
      <span className={fields.label}>{label}</span>
      <input
        {...input}
        className={fields.input}
        aria-invalid={failed || undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {help && <span className={fields.help}>{help}</span>}
    </label>
  )
}

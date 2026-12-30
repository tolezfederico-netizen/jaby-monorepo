import { useId, useState } from 'react'
import type { FormEvent } from 'react'
import { formatMoment, getArgentinaNow, getPauseEnd, getReopenDateLimits } from '@jaby/shared'
import type { StoreConfigType } from '@jaby/shared'
import { useSetStoreStatus } from '../hooks/useStoreConfig'
import { useToast } from '../hooks/useToast'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'
import Dialog from './Dialog'
import styles from './PauseStoreDialog.module.css'

/** Pausar la tienda o, si ya está pausada, cambiar cuándo vuelve. */
function PauseStoreDialog({ config, onClose }: { config: StoreConfigType; onClose: () => void }) {
  const isPaused = !config.is_app_active
  const formId = useId()
  const setStatus = useSetStoreStatus()
  const showToast = useToast()
  const [hasDate, setHasDate] = useState(isPaused)
  const [date, setDate] = useState(config.reopens_on ?? '')

  const now = getArgentinaNow()
  const { min, max } = getReopenDateLimits(now)
  // min y max solo limitan el calendario: escrita a mano entra cualquier fecha
  const isDateValid = date >= min && date <= max
  const reopening = hasDate && isDateValid ? getPauseEnd(config.business_schedule, date, now) : null

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await setStatus.mutateAsync({ isActive: false, reopensOn: hasDate ? date : null })
    } catch {
      return
    }
    showToast(isPaused ? 'Guardado.' : 'Tienda pausada: no entran reservas nuevas.')
    onClose()
  }

  return (
    <Dialog
      title={isPaused ? '¿Cuándo vuelve la tienda?' : 'Pausar la tienda'}
      onClose={() => !setStatus.isPending && onClose()}
      actions={
        <>
          <button
            type="button"
            className={buttons.button}
            onClick={onClose}
            disabled={setStatus.isPending}
          >
            Volver
          </button>
          <button
            type="submit"
            form={formId}
            className={`${buttons.button} ${isPaused ? buttons.primary : buttons.dark}`}
            disabled={setStatus.isPending || (hasDate && !isDateValid)}
          >
            {setStatus.isPending ? 'Guardando...' : isPaused ? 'Guardar' : 'Pausar la tienda'}
          </button>
        </>
      }
    >
      <form id={formId} className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
        <p>
          Los clientes ven los productos, pero no pueden reservar. Las reservas que ya entraron
          siguen igual.
        </p>
        <fieldset className={styles.options} disabled={setStatus.isPending}>
          <legend className={fields.label}>¿Hasta cuándo?</legend>
          <label className={styles.option}>
            <input
              type="radio"
              name="pause-until"
              checked={!hasDate}
              onChange={() => setHasDate(false)}
            />
            Hasta que la active yo
          </label>
          <label className={styles.option}>
            <input
              type="radio"
              name="pause-until"
              checked={hasDate}
              onChange={() => setHasDate(true)}
            />
            Hasta un día
          </label>
          {hasDate && (
            <div className={styles.date}>
              <input
                type="date"
                className={fields.input}
                value={date}
                min={min}
                max={max}
                onChange={(event) => setDate(event.target.value)}
                aria-label="Día en que vuelve la tienda"
                required
              />
              <span className={fields.help} role="status">
                {date && !isDateValid
                  ? 'Elegí un día desde mañana y hasta dentro de un año.'
                  : reopening !== null
                    ? `Vuelve sola y toma reservas ${formatMoment(reopening, now)}.`
                    : 'Vuelve sola ese día, en el horario de atención.'}
              </span>
            </div>
          )}
        </fieldset>
        {setStatus.isError && (
          <p className={fields.error} role="alert">
            No se pudo guardar. Revisá la conexión.
          </p>
        )}
      </form>
    </Dialog>
  )
}

export default PauseStoreDialog

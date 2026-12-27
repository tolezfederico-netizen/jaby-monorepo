import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { formatMoment, getArgentinaNow, getPauseEnd, getReopenDateLimits } from '@jaby/shared'
import type { WeeklyScheduleType } from '@jaby/shared'
import { PauseIcon } from './icons'
import confirmStyles from './ConfirmModal.module.css'
import styles from './PauseStoreModal.module.css'

interface PauseStoreModalProps {
  schedule: WeeklyScheduleType
  /** Si ya está desactivada, el diálogo solo cambia la fecha. */
  isPaused: boolean
  reopensOn: string | null
  onConfirm: (reopensOn: string | null) => void
  onCancel: () => void
}

function PauseStoreModal({
  schedule,
  isPaused,
  reopensOn,
  onConfirm,
  onCancel,
}: PauseStoreModalProps) {
  const [hasDate, setHasDate] = useState(isPaused)
  const [date, setDate] = useState(reopensOn ?? '')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  const now = getArgentinaNow()
  const { min, max } = getReopenDateLimits(now)
  // min y max solo limitan el calendario: escrita a mano entra cualquier fecha
  const isDateValid = date >= min && date <= max
  const reopening = hasDate && isDateValid ? getPauseEnd(schedule, date, now) : null

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    onConfirm(hasDate ? date : null)
  }

  return createPortal(
    <div className={confirmStyles.overlay} onClick={onCancel}>
      <div
        className={confirmStyles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-store-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className={confirmStyles.header}>
          <span className={`${confirmStyles.icon} ${confirmStyles.iconWarning}`}>
            <PauseIcon size={20} />
          </span>
          <h3 id="pause-store-title" className={confirmStyles.title}>
            {isPaused ? 'Fecha de vuelta' : 'Desactivar tienda'}
          </h3>
        </div>
        <form onSubmit={handleSubmit}>
          <p className={styles.text}>
            Mientras esté desactivada, los clientes ven los productos pero no pueden reservar.
          </p>

          <fieldset className={styles.options}>
            <legend className={styles.legend}>¿Hasta cuándo?</legend>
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
              <div className={styles.dateField}>
                <input
                  type="date"
                  value={date}
                  min={min}
                  max={max}
                  onChange={(event) => setDate(event.target.value)}
                  className={styles.date}
                  aria-label="Día en que vuelve la tienda"
                  required
                />
                <span className={styles.hint} role="status">
                  {date && !isDateValid
                    ? 'Elegí un día desde mañana y hasta dentro de un año.'
                    : reopening !== null
                      ? `Se activa sola y vuelve a tomar reservas ${formatMoment(reopening, now)}.`
                      : 'Se activa sola ese día, en el horario de atención.'}
                </span>
              </div>
            )}
          </fieldset>

          <div className={confirmStyles.actions}>
            <button type="button" className={confirmStyles.cancelButton} onClick={onCancel}>
              Cancelar
            </button>
            <button
              type="submit"
              className={`${confirmStyles.confirmButton} ${isPaused ? '' : confirmStyles.confirmButtonWarning}`}
              disabled={hasDate && !isDateValid}
            >
              {isPaused ? 'Guardar' : 'Desactivar'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}

export default PauseStoreModal

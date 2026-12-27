import { MAX_RANGES_PER_DAY, WEEKDAYS } from '@jaby/shared'
import type { TimeRangeType, WeeklyScheduleType } from '@jaby/shared'
import { CloseIcon, PlusIcon } from './icons'
import styles from './ScheduleEditor.module.css'

interface ScheduleEditorProps {
  /** De qué es el horario, para los lectores de pantalla: hay dos editores en la misma pantalla. */
  name: string
  schedule: WeeklyScheduleType
  onChange: (schedule: WeeklyScheduleType) => void
  disabled: boolean
}

const copyRanges = (ranges: TimeRangeType[]) => ranges.map((range) => ({ ...range }))

/** Un horario por día, cerrado o con una o dos franjas. Al guardar, controlar con getScheduleError. */
function ScheduleEditor({ name, schedule, onChange, disabled }: ScheduleEditorProps) {
  const setDay = (day: number, ranges: TimeRangeType[]) =>
    onChange(schedule.map((current, index) => (index === day ? ranges : current)))

  // Un día que se abre arranca con el horario del primer día abierto
  const toggleDay = (day: number, isOpen: boolean) => {
    const model = schedule.find((ranges) => ranges.length > 0) ?? [{ open: '', close: '' }]
    setDay(day, isOpen ? copyRanges(model) : [])
  }

  const setTime = (day: number, range: number, changes: Partial<TimeRangeType>) =>
    setDay(
      day,
      schedule[day].map((current, index) =>
        index === range ? { ...current, ...changes } : current
      )
    )

  return (
    <div className={styles.editor}>
      <ul className={styles.days}>
        {WEEKDAYS.map((weekday, day) => {
          const ranges = schedule[day]
          return (
            <li key={weekday} className={styles.day}>
              <label className={styles.dayName}>
                <input
                  type="checkbox"
                  checked={ranges.length > 0}
                  onChange={(e) => toggleDay(day, e.target.checked)}
                  aria-label={`${name}, ${weekday}: abierto`}
                  disabled={disabled}
                />
                {weekday}
              </label>

              {ranges.length === 0 ? (
                <span className={styles.closed}>Cerrado</span>
              ) : (
                <div className={styles.ranges}>
                  {ranges.map((range, index) => {
                    const label = `${name}, ${weekday}${index > 0 ? ', segunda franja' : ''}`
                    return (
                      <div key={index} className={styles.range}>
                        <input
                          type="time"
                          value={range.open}
                          onChange={(e) => setTime(day, index, { open: e.target.value })}
                          className={styles.time}
                          aria-label={`${label}: apertura`}
                          disabled={disabled}
                        />
                        <span>a</span>
                        <input
                          type="time"
                          value={range.close}
                          onChange={(e) => setTime(day, index, { close: e.target.value })}
                          className={styles.time}
                          aria-label={`${label}: cierre`}
                          disabled={disabled}
                        />
                        {index > 0 && (
                          <button
                            type="button"
                            className={styles.remove}
                            onClick={() => setDay(day, ranges.slice(0, index))}
                            aria-label={`${label}: quitar`}
                            disabled={disabled}
                          >
                            <CloseIcon size={14} />
                          </button>
                        )}
                      </div>
                    )
                  })}
                  {ranges.length < MAX_RANGES_PER_DAY && (
                    <button
                      type="button"
                      className={styles.link}
                      onClick={() => setDay(day, [...ranges, { open: '', close: '' }])}
                      aria-label={`${name}, ${weekday}: agregar segunda franja`}
                      disabled={disabled}
                    >
                      <PlusIcon size={12} /> Horario cortado
                    </button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        className={styles.link}
        onClick={() => onChange(schedule.map(() => copyRanges(schedule[0])))}
        disabled={disabled}
      >
        Copiar el lunes a todos los días
      </button>
    </div>
  )
}

export default ScheduleEditor

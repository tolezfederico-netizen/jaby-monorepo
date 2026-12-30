import { useState } from 'react'
import { getPickupReminderUrl } from '../lib/orderMessages'
import type { ReminderOrder } from '../lib/orderMessages'
import { getReminderDate, saveReminder } from '../lib/orderReminders'
import { timeAgo } from '../lib/timeAgo'
import buttons from '../styles/buttons.module.css'
import styles from './ReminderLink.module.css'

/**
 * Abre WhatsApp con el recordatorio de una reserva lista para retirar; en las
 * demás no muestra nada. Usarlo con `key={order.id}`: la fecha se lee al montar.
 */
function ReminderLink({ order }: { order: ReminderOrder & { id: string } }) {
  const [remindedAt, setRemindedAt] = useState(() => getReminderDate(order.id))
  const url = getPickupReminderUrl(order)
  if (!url) return null

  return (
    <span className={styles.wrapper}>
      <a
        className={buttons.button}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => setRemindedAt(saveReminder(order.id))}
      >
        {remindedAt ? 'Recordarle de nuevo' : 'Recordarle'}
      </a>
      {remindedAt && <span className={styles.date}>Recordado {timeAgo(remindedAt)}</span>}
    </span>
  )
}

export default ReminderLink

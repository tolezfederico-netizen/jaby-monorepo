import { useState } from 'react'
import { getArgentinaNow } from '@jaby/shared'
import { useAppStatus } from '../hooks/useAppStatus'
import { StoreInfoBanner } from '../components/CatalogParts'
import { getStoreFacts } from './storeTexts'
import styles from './StoreData.module.css'

// Entrega, pago y horario en tres líneas; los horarios completos y el mapa, al tocar
function StoreData() {
  const { config } = useAppStatus()
  const [open, setOpen] = useState(false)
  if (!config) return null

  return (
    <section className={styles.data} aria-label="Entrega, pago y horarios">
      <ul className={styles.list}>
        {getStoreFacts(config, getArgentinaNow()).map(({ title, text }) => (
          <li key={title}>
            <strong>{title}</strong>
            <span>{text}</span>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={styles.toggle}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        {open ? 'Ocultar horarios y mapa' : 'Ver todos los horarios y el mapa'}
      </button>
      {open && <StoreInfoBanner alwaysOpen />}
    </section>
  )
}

export default StoreData

import { useEffect, useState } from 'react'
import { getArgentinaNow } from '@jaby/shared'
import type { StoreConfigType } from '@jaby/shared'
import { getCutText, getStoreState } from '../lib/storeState'
import styles from './StoreState.module.css'

/** "Tomando reservas hasta las 23 hs". Se actualiza solo al abrir y al cerrar. */
function StoreState({ config }: { config: StoreConfigType }) {
  const [now, setNow] = useState(() => getArgentinaNow())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(getArgentinaNow()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const { isTakingOrders, text } = getStoreState(config, now)

  return (
    <p className={styles.state}>
      <span className={`${styles.dot} ${isTakingOrders ? styles.dotOn : ''}`} aria-hidden="true" />
      <span>
        {text}
        {isTakingOrders && getCutText(config, now) && <small>Delivery cortado por hoy</small>}
      </span>
    </p>
  )
}

export default StoreState

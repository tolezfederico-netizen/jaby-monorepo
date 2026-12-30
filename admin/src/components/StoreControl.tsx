import { useState } from 'react'
import type { StoreConfigType } from '@jaby/shared'
import { useArgentinaNow } from '../hooks/useArgentinaNow'
import { useSetStoreStatus } from '../hooks/useStoreConfig'
import { useToast } from '../hooks/useToast'
import { getCutText, getModalityText, getStoreState } from '../lib/storeState'
import buttons from '../styles/buttons.module.css'
import DeliveryCutButton from './DeliveryCutButton'
import PauseStoreDialog from './PauseStoreDialog'
import styles from './StoreControl.module.css'

/** Si la tienda está tomando reservas, cómo, y los botones para pausarla o cortar el delivery. */
function StoreControl({ config }: { config: StoreConfigType }) {
  const now = useArgentinaNow()
  const setStatus = useSetStoreStatus()
  const showToast = useToast()
  const [isAsking, setIsAsking] = useState(false)
  const { isTakingOrders, text } = getStoreState(config, now)
  const isPaused = !config.is_app_active

  const handleResume = async () => {
    try {
      const saved = await setStatus.mutateAsync({ isActive: true, reopensOn: null })
      showToast(`${getStoreState(saved, now).text}.`)
    } catch {
      showToast('No se pudo guardar. Revisá la conexión e intentá de nuevo.', { isLong: true })
    }
  }

  return (
    <section className={styles.box} aria-label="Estado de la tienda">
      <div className={styles.text}>
        <p className={styles.state}>
          <span
            className={`${styles.dot} ${isTakingOrders ? styles.dotOn : ''}`}
            aria-hidden="true"
          />
          {text}
        </p>
        <p className={styles.detail}>
          {isTakingOrders
            ? getModalityText(config, now)
            : [
                'Los clientes ven los productos, pero no pueden reservar.',
                !isPaused && getCutText(config, now),
              ]
                .filter(Boolean)
                .join(' ')}
        </p>
      </div>
      <div className={styles.buttons}>
        {isPaused ? (
          <>
            <button type="button" className={buttons.button} onClick={() => setIsAsking(true)}>
              {config.reopens_on ? 'Cambiar la fecha' : 'Poner fecha de vuelta'}
            </button>
            <button
              type="button"
              className={`${buttons.button} ${buttons.primary}`}
              onClick={() => void handleResume()}
              disabled={setStatus.isPending}
            >
              {setStatus.isPending ? 'Guardando...' : 'Volver a tomar reservas'}
            </button>
          </>
        ) : (
          <>
            {config.delivery_enabled && <DeliveryCutButton config={config} />}
            <button type="button" className={buttons.button} onClick={() => setIsAsking(true)}>
              Pausar la tienda
            </button>
          </>
        )}
      </div>
      {isAsking && <PauseStoreDialog config={config} onClose={() => setIsAsking(false)} />}
    </section>
  )
}

export default StoreControl

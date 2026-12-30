import type { ReactNode } from 'react'
import { useAppStatus } from '../hooks/useAppStatus'
import { WithdrawalLink } from '../components/CatalogParts'
import { getHeroText, getPayMoments, getStatusText, getStoreOffer } from './storeTexts'
import styles from './StoreHero.module.css'

interface StoreHeroProps {
  /** La cuadra, en la portada animada. */
  art?: ReactNode
  onShop: () => void
  /** Sin recorrido (portada clásica), se cuenta acá cómo se entrega y se paga. */
  onHowItWorks?: () => void
}

// La presentación de las dos portadas: cómo está el local ahora y qué se puede hacer
function StoreHero({ art, onShop, onHowItWorks }: StoreHeroProps) {
  const { isAppActive, isStoreOpen, closesAt, reopensAt, config } = useAppStatus()
  if (!config) return null

  const isOpen = isAppActive && isStoreOpen
  const offer = getStoreOffer(config)

  return (
    <section
      className={`${styles.hero} ${art ? styles.withArt : ''}`}
      aria-labelledby="hero-title"
      data-anim
    >
      {art && <div className={styles.art}>{art}</div>}
      <div className={styles.text}>
        <p className={styles.status} data-open={isOpen ? '' : undefined} role="status">
          {getStatusText({ isAppActive, isStoreOpen, closesAt, reopensAt })}
        </p>
        <h1 id="hero-title" className={styles.title}>
          Tu local del barrio, <span>a un mensaje</span>
        </h1>
        <p className={styles.lead}>
          {isOpen
            ? getHeroText(offer)
            : 'Andá armando tu reserva: te la guardamos acá y la mandás cuando abrimos.'}
        </p>
        {!onHowItWorks && (
          <ul className={styles.facts}>
            <li>{offer.hasDelivery ? 'Retiro o delivery' : 'Retiro en el local'}</li>
            {/* Abierto, cómo se paga ya lo dice el texto de arriba */}
            {!isOpen && <li>Pagás {getPayMoments(offer)}</li>}
          </ul>
        )}
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={onShop}>
            {isOpen ? 'Ver productos' : 'Armar mi reserva'}
          </button>
          {onHowItWorks && (
            <button type="button" className={styles.secondary} onClick={onHowItWorks}>
              Cómo funciona
            </button>
          )}
        </div>
        <WithdrawalLink />
      </div>
    </section>
  )
}

export default StoreHero

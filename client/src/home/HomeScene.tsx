import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { CategoryType, ProductType } from '@jaby/shared'
import { useMediaContent } from '../hooks/useMediaContent'
import MediaContentCarousel from '../components/MediaContentCarousel'
import Barrio, { type Phase } from './Barrio'
import { Charla, Cierre, Esquina } from './Vereda'
import { applyLiteMode, prefersReducedMotion } from './scrollEngine'
import { useGuidedTour, type TourStatus } from './useGuidedTour'
import styles from './HomeScene.module.css'

interface HomeSceneProps {
  storeName: string
  isOpen: boolean
  reopenTime: string | null
  hasDelivery: boolean
  showPrices: boolean
  businessHours: string | null
  deliveryHours: string | null
  products: ProductType[]
  categories: CategoryType[]
  banner: ReactNode
  featured: ReactNode
  storeInfo: ReactNode
  // Lleva al catálogo, con la categoría elegida (null = todas)
  onShop: (categoryId: string | null) => void
  // Hasta dónde baja el recorrido guiado
  getCatalogTop: () => number
}

// ─── Medidor: el estado del mensaje mientras viaja por la cuadra ──────────────

const METER_STEPS = [
  { label: 'Enviado', ticks: '✓', from: 'mensaje' },
  { label: 'Entregado', ticks: '✓✓', from: 'cuadra' },
  { label: 'Leído', ticks: '✓✓', from: 'local' },
] as const

const PHASE_ORDER: Phase[] = ['casa', 'celu', 'mensaje', 'cuadra', 'local', 'vuelta']

function MessageMeter({ phase, visible }: { phase: Phase; visible: boolean }) {
  const reached = PHASE_ORDER.indexOf(phase)
  const current = METER_STEPS.reduce(
    (last, step, index) => (reached >= PHASE_ORDER.indexOf(step.from) ? index : last),
    -1
  )

  return (
    <aside className={`${styles.meter} ${visible ? styles.meterVisible : ''}`} aria-hidden="true">
      <span className={styles.meterHead}>Tu mensaje</span>
      {current < 0 ? (
        <span className={styles.meterTyping}>Escribiendo…</span>
      ) : (
        <ol className={styles.meterSteps}>
          {METER_STEPS.map((step, index) => (
            <li
              key={step.label}
              className={`${styles.meterStep} ${index <= current ? styles.meterDone : ''} ${
                index === 2 && current === 2 ? styles.meterRead : ''
              }`}
            >
              {step.label} <span className={styles.meterTicks}>{step.ticks}</span>
            </li>
          ))}
        </ol>
      )}
    </aside>
  )
}

// ─── Control flotante del recorrido guiado ─────────────────────────────────────

interface TourControlProps {
  status: TourStatus
  onPause: () => void
  onResume: () => void
  onFinish: () => void
}

function TourControl({ status, onPause, onResume, onFinish }: TourControlProps) {
  if (status === 'idle') return null

  return (
    <div className={styles.tour} data-tour-control role="group" aria-label="Recorrido guiado">
      <span className={styles.tourLabel}>
        {status === 'running' ? 'Recorriendo la cuadra…' : 'Recorrido en pausa'}
      </span>
      {status === 'running' ? (
        <button type="button" className={styles.tourButton} onClick={onPause}>
          Pausar
        </button>
      ) : (
        <button type="button" className={styles.tourButton} onClick={onResume}>
          Seguir
        </button>
      )}
      <button type="button" className={styles.tourButtonGhost} onClick={onFinish}>
        Terminar
      </button>
    </div>
  )
}

// La home como escena: del barrio al mostrador. Primero la cuadra de costado (de la casa del
// vecino al local) y después un tramo vertical corto. El catálogo está aparte, en /productos.
function HomeScene({
  storeName,
  isOpen,
  reopenTime,
  hasDelivery,
  showPrices,
  businessHours,
  deliveryHours,
  products,
  categories,
  banner,
  featured,
  storeInfo,
  onShop,
  getCatalogTop,
}: HomeSceneProps) {
  const { data: media } = useMediaContent()
  const tour = useGuidedTour(getCatalogTop)
  const sceneRef = useRef<HTMLDivElement>(null)
  const [sceneVisible, setSceneVisible] = useState(false)
  const [phase, setPhase] = useState<Phase>('casa')
  const [canTour] = useState(() => !prefersReducedMotion())

  useEffect(() => {
    applyLiteMode()
  }, [])

  // Alto real del header fijo (cambia con el ancho y al achicarse con el scroll)
  useEffect(() => {
    const header = document.querySelector('header')
    if (!header) return
    const root = document.documentElement
    const observer = new ResizeObserver(([entry]) =>
      root.style.setProperty('--header-h', `${Math.ceil(entry.borderBoxSize[0].blockSize)}px`)
    )
    observer.observe(header)
    return () => {
      observer.disconnect()
      root.style.removeProperty('--header-h')
    }
  }, [])

  // El medidor se muestra solo mientras se recorre la escena
  useEffect(() => {
    const el = sceneRef.current
    if (!el) return
    const observer = new IntersectionObserver(([entry]) => setSceneVisible(entry.isIntersecting), {
      rootMargin: '-40% 0px -40% 0px',
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const handlePhase = useCallback((next: Phase) => setPhase(next), [])

  const shopNow = () => {
    tour.finish()
    onShop(null)
  }

  return (
    <div ref={sceneRef} className={styles.scene} data-anim>
      <Barrio
        storeName={storeName}
        isOpen={isOpen}
        reopenTime={reopenTime}
        hasDelivery={hasDelivery}
        showPrices={showPrices}
        products={products}
        categories={categories}
        banner={banner}
        featured={featured}
        onShop={onShop}
        onShopNow={shopNow}
        onTour={canTour ? tour.run : null}
        onPhase={handlePhase}
      />

      <div className={styles.vereda}>
        <Esquina
          storeName={storeName}
          isOpen={isOpen}
          businessHours={businessHours}
          deliveryHours={deliveryHours}
          storeInfo={storeInfo}
        />

        <Charla hasDelivery={hasDelivery} showPrices={showPrices} />

        {/* El carrusel trae su propio título; solo aparece si hay videos activos */}
        {media && media.length > 0 && (
          <div className={styles.media}>
            <MediaContentCarousel />
          </div>
        )}

        <Cierre hasDelivery={hasDelivery} onShop={shopNow} />
      </div>

      <MessageMeter phase={phase} visible={sceneVisible && tour.status === 'idle'} />
      <TourControl
        status={tour.status}
        onPause={tour.pause}
        onResume={tour.run}
        onFinish={tour.finish}
      />
    </div>
  )
}

export default HomeScene

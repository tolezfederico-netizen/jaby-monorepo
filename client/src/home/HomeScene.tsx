import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { getArgentinaNow, type CategoryType, type ProductType } from '@jaby/shared'
import { useAppStatus } from '../hooks/useAppStatus'
import { useMediaContent } from '../hooks/useMediaContent'
import MediaContentCarousel from '../components/MediaContentCarousel'
import { BannerStrip } from '../components/CatalogParts'
import OrderInProgress from '../components/OrderInProgress'
import Barrio, { type Phase } from './Barrio'
import Cuadra from './Cuadra'
import StoreData from './StoreData'
import StoreHero from './StoreHero'
import { Preguntas } from './Vereda'
import { applyLiteMode, prefersReducedMotion } from './scrollEngine'
import { getDayMoment, getQuestions, getStoreOffer } from './storeTexts'
import styles from './HomeScene.module.css'

interface HomeSceneProps {
  sampleProducts: ProductType[]
  categories: CategoryType[]
  featured: ReactNode
  // Lleva al catálogo, con la categoría elegida (null = todas)
  onShop: (categoryId: string | null) => void
}

// ─── Medidor: el estado del mensaje mientras viaja por la cuadra ──────────────

const METER_STEPS = [
  { label: 'Enviado', ticks: '✓', from: 'mensaje' },
  { label: 'Entregado', ticks: '✓✓', from: 'cuadra' },
  { label: 'Leído', ticks: '✓✓', from: 'local' },
] as const

const PHASE_ORDER: Phase[] = ['mensaje', 'cuadra', 'local', 'vuelta']

function MessageMeter({ phase, visible }: { phase: Phase; visible: boolean }) {
  const reached = PHASE_ORDER.indexOf(phase)
  const current = METER_STEPS.reduce(
    (last, step, index) => (reached >= PHASE_ORDER.indexOf(step.from) ? index : last),
    0
  )

  return (
    <aside className={`${styles.meter} ${visible ? styles.meterVisible : ''}`} aria-hidden="true">
      <span className={styles.meterHead}>Tu mensaje</span>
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
    </aside>
  )
}

// La portada animada: cómo está el local, lo destacado y, después, cómo viaja una reserva por la
// cuadra. El catálogo está aparte, en /productos.
function HomeScene({ sampleProducts, categories, featured, onShop }: HomeSceneProps) {
  const { isAppActive, isStoreOpen, isDeliveryAvailable, reopensAt, config } = useAppStatus()
  const { data: media } = useMediaContent()
  const [stageVisible, setStageVisible] = useState(false)
  const [phase, setPhase] = useState<Phase>('mensaje')
  const journeyRef = useRef<HTMLDivElement>(null)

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

  const handlePhase = useCallback((next: Phase) => setPhase(next), [])
  // El medidor acompaña solo la cuadra de costado: al salir desaparece y no tapa nada
  const handleStageVisible = useCallback((visible: boolean) => setStageVisible(visible), [])

  if (!config) return null

  const isOpen = isAppActive && isStoreOpen
  const moment = getDayMoment(getArgentinaNow())

  const showJourney = () =>
    journeyRef.current?.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    })

  return (
    <div className={styles.scene}>
      <div className={styles.top}>
        <BannerStrip />
        <OrderInProgress />
        <StoreHero
          art={
            <Cuadra
              storeName={config.store_name}
              isOpen={isOpen}
              moment={moment}
              hasMoto={isDeliveryAvailable}
            />
          }
          onShop={() => onShop(null)}
          onHowItWorks={showJourney}
        />
        {featured}
      </div>

      <div ref={journeyRef}>
        <Barrio
          storeName={config.store_name}
          isOpen={isOpen}
          reopensAt={reopensAt}
          moment={moment}
          offer={getStoreOffer(config)}
          showPrices={config.show_prices}
          sampleProducts={sampleProducts}
          categories={categories}
          onShop={onShop}
          onPhase={handlePhase}
          onStageVisible={handleStageVisible}
        />
      </div>

      <div className={styles.vereda}>
        <StoreData />
        <Preguntas questions={getQuestions(config, categories)} />

        {/* El carrusel trae su propio título; solo aparece si hay videos activos */}
        {media && media.length > 0 && (
          <div className={styles.media}>
            <MediaContentCarousel />
          </div>
        )}
      </div>

      <MessageMeter phase={phase} visible={stageVisible} />
    </div>
  )
}

export default HomeScene

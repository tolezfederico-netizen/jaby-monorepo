import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { CategoryType, ProductType } from '@jaby/shared'
import { formatPrice } from '@jaby/shared'
import {
  getPayMoments,
  getReturnSteps,
  getReturnText,
  type DayMoment,
  type StoreOffer,
} from './storeTexts'
import { useCart } from '../context/CartContext'
import { useScene } from './useScene'
import { prefersReducedMotion } from './scrollEngine'
import {
  Barrendero,
  Cables,
  Caminante,
  Casa,
  Colectivo,
  FarCity,
  Moto,
  Perro,
  Trees,
} from './BarrioArt'
import styles from './Barrio.module.css'

// Tramos del escenario sobre el avance del scroll (--p de 0 a 1). Cada tramo tiene un marcador
// invisible: el que cruza el centro de la pantalla define qué se puede tocar y qué dice el medidor.
// Los mismos números están en los sub-tramos de Barrio.module.css: si cambia uno, revisar el otro.
export const PHASES = [
  { id: 'mensaje', a: 0, b: 0.2 },
  { id: 'cuadra', a: 0.2, b: 0.43 },
  { id: 'local', a: 0.43, b: 0.7 },
  { id: 'vuelta', a: 0.7, b: 1 },
] as const

export type Phase = (typeof PHASES)[number]['id']

// Paradas del botón "Continuar" (--p donde cada escena queda armada y quieta), una por tramo
const STOPS = [0.07, 0.37, 0.65, 1]

// Scroll suave con duración propia (el nativo es demasiado rápido para ver la cámara moverse).
// Se corta si la persona usa la rueda, toca la pantalla o el teclado, o con un toque nuevo.
let cancelGlide: (() => void) | null = null
// Destino del deslizamiento en curso: un toque rápido avanza desde ahí, no desde la mitad
let glideTarget: number | null = null

function glideTo(target: number) {
  cancelGlide?.()
  const start = window.scrollY
  const distance = target - start
  if (Math.abs(distance) < 2) return
  const duration = Math.min(3000, Math.max(1800, Math.abs(distance) * 2))
  const began = performance.now()
  let frame = 0
  const stop = () => {
    cancelAnimationFrame(frame)
    cancelGlide = null
    glideTarget = null
    window.removeEventListener('wheel', stop)
    window.removeEventListener('touchstart', stop)
    window.removeEventListener('keydown', stop)
  }
  const step = (now: number) => {
    const t = Math.min(1, (now - began) / duration)
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
    window.scrollTo(0, start + distance * eased)
    if (t < 1) frame = requestAnimationFrame(step)
    else stop()
  }
  window.addEventListener('wheel', stop, { passive: true })
  window.addEventListener('touchstart', stop, { passive: true })
  window.addEventListener('keydown', stop)
  cancelGlide = stop
  glideTarget = target
  frame = requestAnimationFrame(step)
}

// ─── El globo de WhatsApp: ejemplo genérico del mensaje que arma el checkout ──

interface SampleItem {
  quantity: number
  name: string
  subtotal: number | null
}

interface GloboPedidoProps {
  items: SampleItem[]
  total: number | null
  className?: string
}

function GloboPedido({ items, total, className }: GloboPedidoProps) {
  return (
    <div className={`${styles.globo} ${className ?? ''}`}>
      <p>Reserva #0001</p>
      <p>Nombre: Tu nombre</p>
      <p>Modalidad: Retiro en local</p>
      <p className={styles.globoRule}>─────────────</p>
      {items.map((item) => (
        <p key={item.name} className={styles.globoItem}>
          • {item.quantity}x {item.name}
          {item.subtotal != null ? ` — ${formatPrice(item.subtotal)}` : ''}
        </p>
      ))}
      <p className={styles.globoRule}>─────────────</p>
      {total != null && <p>Total estimado: {formatPrice(total)}</p>}
      <p>Pago: al retirar en el local</p>
      <span className={styles.globoMeta} aria-hidden="true">
        <span className={styles.tickOne}>✓</span>
        <span className={styles.tickGray}>✓✓</span>
        <span className={styles.tickBlue}>✓✓</span>
      </span>
    </div>
  )
}

// ─── Leyenda de cada parada ───────────────────────────────────────────────────

function Caption({
  step,
  title,
  children,
  className,
}: {
  step: number
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`${styles.caption} ${className ?? ''}`}>
      <span className={styles.captionStep} aria-hidden="true">
        {step}
      </span>
      <div>
        <h2 className={styles.captionTitle}>{title}</h2>
        <p className={styles.captionText}>{children}</p>
      </div>
    </div>
  )
}

// ─── Escenario ────────────────────────────────────────────────────────────────

interface BarrioProps {
  storeName: string
  isOpen: boolean
  /** "mañana a las 9 hs". Null = abierto, o no se sabe. */
  reopensAt: string | null
  /** Para el cielo. */
  moment: DayMoment
  offer: StoreOffer
  showPrices: boolean
  /** Los del ejemplo del mensaje. */
  sampleProducts: ProductType[]
  categories: CategoryType[]
  onShop: (categoryId: string | null) => void
  onPhase: (phase: Phase) => void
  // Si la cuadra de costado está en pantalla (para el medidor)
  onStageVisible: (visible: boolean) => void
}

const CASAS: Array<{ variant: 0 | 1 | 2; group: 'A' | 'B' | 'C' }> = [
  { variant: 0, group: 'A' },
  { variant: 1, group: 'B' },
  { variant: 2, group: 'A' },
  { variant: 0, group: 'C' },
  { variant: 1, group: 'B' },
  { variant: 2, group: 'C' },
  { variant: 0, group: 'B' },
]

// La cuadra de costado: el scroll vertical mueve la cámara de la ventana del vecino al local.
function Barrio({
  storeName,
  isOpen,
  reopensAt,
  moment,
  offer,
  showPrices,
  sampleProducts,
  categories,
  onShop,
  onPhase,
  onStageVisible,
}: BarrioProps) {
  const ref = useScene<HTMLElement>({ progress: 'exit', pause: true })
  const marksRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<Phase>('mensaje')
  const { totalItems } = useCart()

  // El marcador que cruza el centro de la pantalla define la parada actual
  useEffect(() => {
    const marks = marksRef.current?.querySelectorAll<HTMLElement>('[data-mark]')
    if (!marks?.length) return
    const observer = new IntersectionObserver(
      (records) =>
        records.forEach((record) => {
          if (!record.isIntersecting) return
          const next = record.target.getAttribute('data-mark') as Phase
          setPhase(next)
          onPhase(next)
        }),
      { rootMargin: '-49.5% 0px -49.5% 0px' }
    )
    marks.forEach((mark) => observer.observe(mark))
    return () => observer.disconnect()
  }, [onPhase])

  // La cuadra está en pantalla mientras ocupa la franja central; al bajar a la vereda, deja de estarlo
  useEffect(() => {
    const section = ref.current
    if (!section) return
    const observer = new IntersectionObserver(([entry]) => onStageVisible(entry.isIntersecting), {
      rootMargin: '-40% 0px -40% 0px',
    })
    observer.observe(section)
    return () => observer.disconnect()
  }, [ref, onStageVisible])

  // Continuar: a la próxima parada de la cuadra. En la última, Bajar: a la vereda (scroll vertical)
  const handleStep = () => {
    const section = ref.current
    if (!section) return
    const top = section.getBoundingClientRect().top + window.scrollY
    const travel = Math.max(1, section.offsetHeight - window.innerHeight)
    const current = ((glideTarget ?? window.scrollY) - top) / travel
    const next = STOPS.find((stop) => stop > current + 0.01)
    if (phase === 'vuelta' || next === undefined) {
      const headerHeight = document.querySelector('header')?.getBoundingClientRect().height ?? 0
      glideTo(top + section.offsetHeight - headerHeight)
      return
    }
    glideTo(top + next * travel)
  }

  // Con teclado: si el foco cae en otra parada, el scroll lleva la cámara hasta ahí
  const handleFocus = (event: React.FocusEvent<HTMLDivElement>) => {
    if (prefersReducedMotion()) return
    const target = event.target.closest('[data-loc]')?.getAttribute('data-loc')
    if (!target || target === phase) return
    const mark = marksRef.current?.querySelector<HTMLElement>(`[data-mark="${target}"]`)
    const section = ref.current
    if (!mark || !section) return
    const top =
      section.getBoundingClientRect().top +
      window.scrollY +
      mark.offsetTop +
      mark.offsetHeight / 2 -
      window.innerHeight / 2
    window.scrollTo({ top: Math.max(0, top) })
  }

  // Ejemplo del mensaje con productos reales
  const sample: SampleItem[] = sampleProducts.map((product, index) => {
    const quantity = index === 0 ? 2 : 1
    return {
      quantity,
      name: product.name,
      subtotal: showPrices && product.price != null ? product.price * quantity : null,
    }
  })
  const items = sample.length ? sample : [{ quantity: 1, name: 'Tu producto', subtotal: null }]
  const total =
    showPrices && items.every((item) => item.subtotal != null)
      ? items.reduce((sum, item) => sum + (item.subtotal ?? 0), 0)
      : null

  return (
    <section
      ref={ref}
      className={styles.barrio}
      data-anim
      data-closed={isOpen ? undefined : ''}
      data-moment={moment}
      aria-label="Cómo funciona la reserva"
    >
      <div ref={marksRef} className={styles.marks} aria-hidden="true">
        {PHASES.map((mark) => (
          <div
            key={mark.id}
            data-mark={mark.id}
            className={styles.mark}
            style={{ '--a': mark.a, '--b': mark.b } as CSSProperties}
          />
        ))}
      </div>

      <div className={styles.stage} data-phase={phase} data-cart={totalItems > 0 ? '' : undefined}>
        <div className={styles.sky} aria-hidden="true">
          <span className={styles.moon} />
          <span className={styles.stars} />
          <span className={styles.night} />
        </div>

        <div className={styles.world}>
          <div className={styles.far} aria-hidden="true">
            <FarCity />
          </div>
          <div className={styles.mid} aria-hidden="true">
            <Trees />
          </div>

          <div className={styles.track} onFocus={handleFocus}>
            <div className={styles.ground} aria-hidden="true" />
            <Cables />

            {/* 1 · El mensaje sale por la ventana */}
            <div className={`${styles.loc} ${styles.locMensaje}`} data-loc="mensaje">
              <div className={styles.casas} aria-hidden="true">
                {CASAS.slice(0, 4).map((casa, index) => (
                  <Casa key={index} {...casa} />
                ))}
              </div>
              <div className={styles.reducedOnly} aria-hidden="true">
                <GloboPedido items={items} total={total} className={styles.globoStatic} />
              </div>
              <Caption step={1} title="Mandás la reserva" className={styles.captionBottom}>
                Al confirmar se abre WhatsApp con tu reserva ya escrita. La mandás y listo.
                {offer.paysOnline && ' O la pagás en el momento con Mercado Pago.'}
              </Caption>
            </div>

            {/* 2 · La cuadra */}
            <div className={`${styles.loc} ${styles.locCuadra}`} data-loc="cuadra">
              <div className={styles.casas} aria-hidden="true">
                {CASAS.slice(3).map((casa, index) => (
                  <Casa key={index} {...casa} />
                ))}
              </div>
              <div className={`${styles.lane} ${styles.laneBarre}`} aria-hidden="true">
                <Barrendero />
              </div>
              <div className={`${styles.lane} ${styles.lanePerro}`} aria-hidden="true">
                <Perro />
              </div>
              <div className={`${styles.lane} ${styles.laneBus}`} aria-hidden="true">
                <Colectivo />
              </div>
              <Caption step={2} title="Viaja por la cuadra" className={styles.captionBottom}>
                Llega directo al WhatsApp del local. Y a vos te queda un enlace para seguir tu
                reserva.
              </Caption>
            </div>

            {/* 3 · Llega al local: las categorías pegadas en la vidriera */}
            <div className={`${styles.loc} ${styles.locLocal}`} data-loc="local">
              <div className={styles.shop}>
                <div className={styles.shopSign}>
                  <span className={styles.shopName}>{storeName || 'El local'}</span>
                  <span className={styles.shopState}>
                    {isOpen ? 'Abierto' : reopensAt ? `Abre ${reopensAt}` : 'Cerrado'}
                  </span>
                </div>
                <div className={styles.shopFront}>
                  <div className={styles.vidriera}>
                    <span className={styles.vidrieraLight} aria-hidden="true" />
                    <div className={styles.reply} aria-hidden="true">
                      ¡Listo, te lo separamos!
                      <span className={styles.replyTicks}>✓✓</span>
                    </div>
                    <h2 className={styles.vidrieraTitle}>
                      <span className={styles.vidrieraStep}>3</span> Llega al local: ¿qué estás
                      buscando?
                    </h2>
                    {categories.length > 0 ? (
                      <ul className={styles.signs}>
                        {categories.map((category, index) => (
                          <li
                            key={category.id}
                            style={
                              {
                                '--tono': `var(--barrio-cartel-${(index % 5) + 1})`,
                                '--rot': `${((index * 7) % 5) - 2}deg`,
                              } as CSSProperties
                            }
                          >
                            <button
                              type="button"
                              className={styles.sign}
                              onClick={() => onShop(category.id)}
                            >
                              {category.name}
                              {(category.age_restriction === 'alcohol' ||
                                category.age_restriction === 'adults') && (
                                <span className={styles.signAge}>+18</span>
                              )}
                            </button>
                          </li>
                        ))}
                        <li style={{ '--tono': 'var(--color-primary)' } as CSSProperties}>
                          <button
                            type="button"
                            className={`${styles.sign} ${styles.signAll}`}
                            onClick={() => onShop(null)}
                          >
                            Ver todo
                          </button>
                        </li>
                      </ul>
                    ) : (
                      <button type="button" className={styles.primary} onClick={() => onShop(null)}>
                        Ver productos
                      </button>
                    )}
                  </div>
                  <div className={styles.shopDoor} aria-hidden="true">
                    <span className={styles.doorSign}>{isOpen ? 'Abierto' : 'Cerrado'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 · La vuelta: retirás (con delivery sale la moto; con pago online, la bolsa va paga) */}
            <div className={`${styles.loc} ${styles.locVuelta}`} data-loc="vuelta">
              <Caption step={4} title="La vuelta" className={styles.captionTop}>
                {getReturnText(offer)}
                <span className={styles.captionSteps}>
                  {getReturnSteps(offer).map((label) => (
                    <span key={label} className={styles.captionChip}>
                      {label}
                    </span>
                  ))}
                </span>
              </Caption>
              <div className={styles.counter} aria-hidden="true">
                <span className={styles.counterName}>{storeName || 'El local'}</span>
                <div className={styles.counterBody}>
                  <div className={styles.counterWindow}>
                    <span className={styles.counterLight} />
                    <svg className={styles.counterArt} viewBox="0 0 200 200">
                      <g className={styles.estante}>
                        <rect x="10" y="46" width="180" height="5" />
                        <rect x="10" y="94" width="180" height="5" />
                      </g>
                      <g className={styles.productos}>
                        <rect x="20" y="26" width="16" height="20" rx="2" />
                        <rect x="44" y="18" width="12" height="28" rx="5" />
                        <rect x="64" y="28" width="22" height="18" rx="2" />
                        <rect x="96" y="20" width="12" height="26" rx="5" />
                        <rect x="118" y="30" width="18" height="16" rx="2" />
                        <rect x="146" y="22" width="14" height="24" rx="5" />
                        <rect x="24" y="72" width="22" height="22" rx="2" />
                        <rect x="56" y="66" width="12" height="28" rx="5" />
                        <rect x="80" y="76" width="20" height="18" rx="2" />
                        <rect x="112" y="68" width="14" height="26" rx="5" />
                        <rect x="138" y="74" width="24" height="20" rx="2" />
                      </g>
                      <g transform="translate(0 80)">
                        <rect className={styles.mostrador} x="0" y="84" width="200" height="36" />
                        <rect
                          className={styles.mostradorTop}
                          x="-4"
                          y="80"
                          width="208"
                          height="7"
                        />
                        <rect
                          className={styles.caja}
                          x="138"
                          y="56"
                          width="40"
                          height="26"
                          rx="4"
                        />
                        <rect
                          className={styles.cajaScreen}
                          x="144"
                          y="61"
                          width="22"
                          height="9"
                          rx="2"
                        />
                        <path className={styles.bolsaAsa} d="M58 44 C58 26 92 26 92 44" />
                        <path className={styles.bolsa} d="M46 44 H104 L100 82 H50 Z" />
                        <rect
                          className={styles.bolsaTag}
                          x="56"
                          y="56"
                          width="38"
                          height="14"
                          rx="2"
                        />
                        <text className={styles.bolsaText} x="75" y="66">
                          A tu nombre
                        </text>
                        {offer.paysOnline && (
                          <g className={styles.sello} transform="rotate(-10 104 40)">
                            <rect x="82" y="30" width="44" height="17" rx="3" />
                            <text x="104" y="42">
                              PAGADA
                            </text>
                          </g>
                        )}
                      </g>
                    </svg>
                  </div>
                  <div className={styles.counterDoor}>
                    <span className={styles.counterSign}>Retiro</span>
                  </div>
                </div>
                <span className={styles.payTag}>Pagás {getPayMoments(offer)}</span>
              </div>
              <div className={`${styles.lane} ${styles.laneWalk}`} aria-hidden="true">
                <Caminante />
              </div>
              {offer.hasDelivery && (
                <div className={`${styles.lane} ${styles.laneMoto}`} aria-hidden="true">
                  <Moto />
                </div>
              )}
            </div>
          </div>

          {/* El globo viaja por arriba de la cuadra, de la ventana a la vidriera */}
          <div className={styles.travel} aria-hidden="true">
            <GloboPedido items={items} total={total} />
          </div>
        </div>

        <button type="button" className={styles.stepper} onClick={handleStep}>
          {phase === 'vuelta' ? 'Bajar' : 'Continuar'}
          <span
            className={`${styles.stepperArrow} ${phase === 'vuelta' ? styles.stepperDown : ''}`}
            aria-hidden="true"
          >
            {phase === 'vuelta' ? '↓' : '→'}
          </span>
        </button>
      </div>
    </section>
  )
}

export default Barrio

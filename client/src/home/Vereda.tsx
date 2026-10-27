import type { ReactNode } from 'react'
import { useScene } from './useScene'
import styles from './Vereda.module.css'

// El tramo vertical después de la cuadra: la esquina, la charla de vereda y el cierre.

// ─── 7 · La esquina: cartel de calle con el nombre del local y los horarios ───

interface EsquinaProps {
  storeName: string
  isOpen: boolean
  businessHours: string | null
  deliveryHours: string | null
  storeInfo: ReactNode
}

export function Esquina({
  storeName,
  isOpen,
  businessHours,
  deliveryHours,
  storeInfo,
}: EsquinaProps) {
  const ref = useScene<HTMLElement>({ reveal: true, pause: true })

  return (
    <section ref={ref} className={styles.esquina} aria-labelledby="esquina-title">
      <div className={styles.post}>
        <div className={styles.streetSign}>
          <p className={styles.streetKicker}>La esquina de</p>
          <h2 id="esquina-title" className={styles.streetName}>
            {storeName || 'El local'}
          </h2>
        </div>
        <div className={styles.hoursSign} data-open={isOpen ? '' : undefined}>
          <span className={styles.hoursState}>{isOpen ? 'Abierto ahora' : 'Cerrado ahora'}</span>
          {businessHours && <span className={styles.hoursRow}>Local: {businessHours} hs</span>}
          {deliveryHours && <span className={styles.hoursRow}>Delivery: {deliveryHours} hs</span>}
        </div>
        <span className={styles.pole} aria-hidden="true" />
      </div>
      {/* Trae su propio título ("Horarios y ubicación") */}
      <div className={styles.info}>{storeInfo}</div>
    </section>
  )
}

// ─── 8 · Charla de vereda: las preguntas frecuentes como chat entre vecinos ───

interface CharlaProps {
  hasDelivery: boolean
  showPrices: boolean
}

function ChatPair({ q, a }: { q: string; a: string }) {
  const ref = useScene<HTMLDivElement>({ reveal: true })
  return (
    <div ref={ref} className={styles.pair}>
      <dt className={styles.ask}>
        <span className={styles.who}>Vecino</span>
        {q}
      </dt>
      <dd className={styles.answer}>
        <span className={styles.who}>El local</span>
        {a}
      </dd>
    </div>
  )
}

export function Charla({ hasDelivery, showPrices }: CharlaProps) {
  const items = [
    {
      q: '¿Tengo que pagar online?',
      a: `No. Reservás sin pagar y pagás cuando la retirás${hasDelivery ? ' o cuando te la entregan' : ''}. La reserva no te obliga a pagar.`,
    },
    {
      q: '¿Necesito crear una cuenta?',
      a: 'No. Solo te pedimos tu nombre y tu teléfono para confirmarte la reserva.',
    },
    {
      q: '¿Cómo sé que mi reserva está lista?',
      a: 'Al confirmar se abre WhatsApp con tu reserva ya escrita. El local te responde por ahí.',
    },
    {
      q: '¿Hacen envíos?',
      a: hasDelivery
        ? 'Sí, dentro de las zonas de cobertura y en el horario de delivery. Los ves en “Horarios y ubicación”.'
        : 'Por ahora solo se retira en el local.',
    },
    ...(showPrices
      ? [
          {
            q: '¿El precio puede cambiar?',
            a: 'El precio que vale es el que figura en el mensaje de la reserva, que se calcula al confirmarla, y se mantiene hasta que la retirás.',
          },
        ]
      : []),
    {
      q: '¿Qué pasa si algo se agotó?',
      a: 'Los productos agotados se marcan en el catálogo y no se pueden reservar.',
    },
    {
      q: '¿Puedo repetir una reserva anterior?',
      a: 'Sí. Si ya reservaste desde este dispositivo, vas a ver tu última reserva con un botón para repetirla.',
    },
  ]

  return (
    <section className={styles.charla} aria-labelledby="charla-title">
      <header className={styles.head}>
        <p className={styles.kicker}>Charla de vereda</p>
        <h2 id="charla-title" className={styles.title}>
          Lo que se pregunta en la cuadra
        </h2>
      </header>
      <dl className={styles.chat}>
        {items.map((item) => (
          <ChatPair key={item.q} q={item.q} a={item.a} />
        ))}
      </dl>
    </section>
  )
}

// ─── 9 · Cierre: mandá tu reserva ──────────────────────────────────────────────

interface CierreProps {
  hasDelivery: boolean
  onShop: () => void
}

export function Cierre({ hasDelivery, onShop }: CierreProps) {
  const ref = useScene<HTMLElement>({ reveal: true, pause: true })

  return (
    <section ref={ref} className={styles.cierre} aria-labelledby="cierre-title">
      <svg className={styles.cierreArt} viewBox="0 0 220 120" aria-hidden="true">
        <rect className={styles.artWall} x="30" y="34" width="160" height="86" rx="4" />
        <rect className={styles.artSign} x="44" y="20" width="132" height="20" rx="4" />
        <rect className={styles.artGlass} x="44" y="52" width="88" height="68" />
        <rect className={styles.artDoor} x="142" y="56" width="34" height="64" />
        <path className={styles.artGround} d="M0 119 H220" />
        <g className={styles.artBubble}>
          <path d="M140 2 H206 a8 8 0 0 1 8 8 V28 a8 8 0 0 1 -8 8 H156 L146 44 L148 36 H140 a8 8 0 0 1 -8 -8 V10 a8 8 0 0 1 8 -8 Z" />
          <text x="173" y="24">
            ✓✓
          </text>
        </g>
      </svg>
      <h2 id="cierre-title" className={styles.cierreTitle}>
        Mandá tu reserva
      </h2>
      <p className={styles.cierreText}>
        Elegí lo que se te antoja, confirmá y el mensaje sale solo por WhatsApp. Pagás{' '}
        {hasDelivery ? 'al retirar o al recibir' : 'al retirar'}.
      </p>
      <button type="button" className={styles.cierreButton} onClick={onShop}>
        Armar mi reserva
      </button>
    </section>
  )
}

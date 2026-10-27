import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import styles from './Esperas.module.css'

// Animaciones para los momentos de espera o de cierre (carga, vacíos, 404, reserva enviada),
// con los personajes del barrio. Con "reducir movimiento" quedan quietas (data-anim, ver index.css).

// ─── Carga: el local está escribiendo… ────────────────────────────────────────

export function GloboEscribiendo({ label = 'Escribiendo…' }: { label?: string }) {
  return (
    <div className={styles.loader} data-anim role="status">
      <div className={styles.typing} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <span className={styles.loaderLabel}>{label}</span>
    </div>
  )
}

// ─── Vacíos ─────────────────────────────────────────────────────────────────

interface EmptyProps {
  title: string
  text?: string
  compact?: boolean
}

// El perro del barrio olfatea la vereda y no encuentra nada (sin resultados, sin productos)
export function PerroOlfateando({ title, text, compact }: EmptyProps) {
  return (
    <div className={`${styles.empty} ${compact ? styles.emptyCompact : ''}`} data-anim>
      <svg className={styles.emptyArt} viewBox="0 0 140 92" aria-hidden="true">
        <path className={styles.ground} d="M4 84 H136" />
        <path className={styles.dogTail} d="M30 52 C22 46 22 38 26 34" />
        <path
          className={styles.dogLeg}
          d="M38 62 L36 82 M46 62 L46 82 M70 62 L70 82 M78 62 L80 82"
        />
        <ellipse className={styles.dogBody} cx="56" cy="56" rx="28" ry="12" />
        <g className={styles.dogHead}>
          <ellipse className={styles.dogBody} cx="92" cy="66" rx="12" ry="10" />
          <path className={styles.dogBody} d="M100 70 L110 78 L100 79 Z" />
          <path className={styles.dogEar} d="M86 58 C82 62 82 70 86 73 C88 66 88 62 86 58 Z" />
        </g>
        <g className={styles.sniff}>
          <circle cx="116" cy="74" r="2" />
          <circle cx="122" cy="68" r="1.6" />
          <circle cx="127" cy="62" r="1.2" />
        </g>
        <text className={styles.question} x="112" y="40">
          ?
        </text>
      </svg>
      <p className={styles.emptyTitle}>{title}</p>
      {text && <p className={styles.emptyText}>{text}</p>}
    </div>
  )
}

// Maceta con un corazón en una ventana (favoritos vacíos)
export function MacetaCorazon({ title, text, compact }: EmptyProps) {
  return (
    <div className={`${styles.empty} ${compact ? styles.emptyCompact : ''}`} data-anim>
      <svg className={styles.emptyArt} viewBox="0 0 140 92" aria-hidden="true">
        <rect className={styles.windowFrame} x="30" y="4" width="80" height="70" rx="4" />
        <rect className={styles.windowGlass} x="36" y="10" width="68" height="58" />
        <path className={styles.windowBars} d="M70 10 V68 M36 39 H104" />
        <rect className={styles.sill} x="24" y="72" width="92" height="7" rx="2" />
        <path className={styles.stem} d="M70 62 V44" />
        <path className={styles.leaf} d="M70 54 C62 52 58 46 60 42 C66 44 70 48 70 54 Z" />
        <path
          className={styles.heart}
          d="M70 46 C58 38 55 32 58 27 C61 23 67 24 70 29 C73 24 79 23 82 27 C85 32 82 38 70 46 Z"
        />
        <path className={styles.pot} d="M58 60 H82 L79 74 H61 Z" />
      </svg>
      <p className={styles.emptyTitle}>{title}</p>
      {text && <p className={styles.emptyText}>{text}</p>}
    </div>
  )
}

// La vereda vacía con una hoja que vuela (carrito vacío)
export function VeredaVacia({ title, text }: EmptyProps) {
  return (
    <div className={styles.empty} data-anim>
      <svg
        className={`${styles.emptyArt} ${styles.veredaArt}`}
        viewBox="0 0 160 92"
        aria-hidden="true"
      >
        <rect className={styles.vereda} x="0" y="62" width="160" height="16" />
        <path
          className={styles.baldosas}
          d="M20 62 V78 M48 62 V78 M76 62 V78 M104 62 V78 M132 62 V78"
        />
        <rect className={styles.cordon} x="0" y="78" width="160" height="5" />
        <rect className={styles.post} x="128" y="10" width="6" height="52" rx="2" />
        <rect className={styles.postLight} x="122" y="6" width="18" height="8" rx="3" />
        <g className={styles.leafFly}>
          <path className={styles.leafDry} d="M0 0 C6 -8 16 -8 20 0 C16 8 6 8 0 0 Z M0 0 L20 0" />
        </g>
      </svg>
      <p className={styles.emptyTitle}>{title}</p>
      {text && <p className={styles.emptyText}>{text}</p>}
    </div>
  )
}

// ─── Reserva enviada: el globo con doble tilde azul llega al local y prende la luz ─

const RESERVA_ENVIADA_MS = 1400

interface ReservaEnviadaProps {
  isDelivery: boolean
  onContinue: () => void
}

export function ReservaEnviada({ isDelivery, onContinue }: ReservaEnviadaProps) {
  useEffect(() => {
    const timeout = window.setTimeout(onContinue, RESERVA_ENVIADA_MS)
    return () => window.clearTimeout(timeout)
  }, [onContinue])

  return createPortal(
    <div className={styles.sent} data-anim role="status" aria-live="assertive" onClick={onContinue}>
      <div className={styles.sentCard}>
        <div className={styles.sentStreet} aria-hidden="true">
          <span className={styles.sentShop}>
            <span className={styles.sentWindow} />
          </span>
          <span className={styles.sentBubble}>
            Reserva <span className={styles.sentTicks}>✓✓</span>
          </span>
          <span className={styles.sentGround} />
        </div>
        <p className={styles.sentTitle}>¡Reserva enviada!</p>
        <p className={styles.sentText}>
          Pagás {isDelivery ? 'al recibir' : 'al retirar'}. Abriendo WhatsApp para mandarla…
        </p>
      </div>
    </div>,
    document.body
  )
}

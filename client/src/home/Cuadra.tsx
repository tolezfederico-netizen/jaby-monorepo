import type { TrackingScene } from '../lib/orderTracking'
import type { DayMoment } from './storeTexts'
import styles from './Cuadra.module.css'

interface CuadraProps {
  storeName: string
  isOpen: boolean
  moment: DayMoment
  /** Hay delivery ahora: pasa la moto. */
  hasMoto?: boolean
  /** En el seguimiento, por dónde va la reserva. Sin esto, es la cuadra de la portada. */
  scene?: TrackingScene
}

const SCENE_LABELS: Record<TrackingScene, string> = {
  recibida: 'llegó tu mensaje',
  preparando: 'tu bolsa se está preparando',
  camino: 'la moto sale con tu bolsa',
  lista: 'tu bolsa espera en la puerta',
  entregada: 'ya tenés tu bolsa',
}

function Bag({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path className={styles.bagHandle} d="M9 4C9-8 27-8 27 4" />
      <path className={styles.bag} d="M0 4h36l-3 30H3z" />
      <rect className={styles.bagTag} x="7" y="13" width="22" height="10" rx="2" />
      <path className={styles.bagText} d="M11 18h14" />
    </g>
  )
}

const STARS = [
  [110, 24],
  [150, 46],
  [24, 80],
  [200, 18],
  [330, 30],
]

// La cuadra del local ahora: el cielo según la hora y, cerrado, la persiana baja
function Cuadra({ storeName, isOpen, moment, hasMoto = false, scene }: CuadraProps) {
  const name = (storeName || 'El local').toUpperCase()
  const store = `La cuadra del local, ${isOpen ? 'abierto' : 'con la persiana baja'}`
  const showsMoto = scene ? scene === 'camino' : isOpen && hasMoto

  return (
    <div className={styles.cuadra} data-moment={moment} data-open={isOpen ? '' : undefined}>
      <svg
        viewBox="0 0 360 230"
        role="img"
        aria-label={scene ? `${store}: ${SCENE_LABELS[scene]}` : store}
      >
        <defs>
          <linearGradient id="cuadra-cielo" x2="0" y2="1">
            <stop className={styles.skyTop} />
            <stop offset="1" className={styles.skyBottom} />
          </linearGradient>
        </defs>
        <rect width="360" height="230" fill="url(#cuadra-cielo)" />
        <circle className={styles.sun} cx="52" cy="40" r="17" />
        {moment === 'noche' &&
          STARS.map(([x, y]) => <circle key={x} className={styles.star} cx={x} cy={y} r="1.3" />)}
        <path
          className={styles.far}
          d="M0 188V110h34v-22h40v40h30V96h36v92zM300 188V92h34v24h26v72z"
        />
        {moment !== 'dia' && (
          <path
            className={styles.lit}
            d="M42 100h7v9h-7zM58 118h7v9h-7zM112 108h7v9h-7zM126 126h7v9h-7zM308 104h7v9h-7zM340 128h7v9h-7z"
          />
        )}
        <rect className={styles.road} x="14" y="140" width="6" height="50" />
        <circle className={styles.tree} cx="17" cy="130" r="24" />

        <rect className={styles.wall} x="150" y="76" width="176" height="114" />
        <rect className={styles.roof} x="144" y="70" width="188" height="9" />
        <rect className={styles.sign} x="160" y="84" width="156" height="20" rx="4" />
        <text
          className={styles.signText}
          x="238"
          y="99"
          {...(name.length > 16 ? { textLength: 144, lengthAdjust: 'spacingAndGlyphs' } : {})}
        >
          {name}
        </text>
        <rect className={styles.glass} x="160" y="118" width="98" height="58" />
        <rect className={styles.glass} x="270" y="118" width="42" height="72" />
        {isOpen ? (
          <>
            <path className={styles.shelf} d="M160 146h98M160 170h98" />
            <path
              className={styles.goodsA}
              d="M168 128h9v16h-9zM184 132h12v12h-12zM204 126h8v18h-8zM220 132h13v12h-13zM240 128h9v16h-9z"
            />
            <path
              className={styles.goodsB}
              d="M168 154h12v14h-12zM188 152h8v16h-8zM240 153h10v15h-10z"
            />
            <circle className={styles.knob} cx="305" cy="156" r="2" />
          </>
        ) : (
          <path
            className={styles.persiana}
            d="M160 124h98M160 132h98M160 140h98M160 148h98M160 156h98M160 164h98M270 126h42M270 136h42M270 146h42M270 156h42M270 166h42M270 176h42"
          />
        )}
        <path className={styles.awning} d="M154 106h168l8 14H146z" />
        <path
          className={styles.stripes}
          d="M182 106h28l-1 14h-30zM238 106h28l3 14h-31zM294 106h28l8 14h-30z"
        />
        <rect className={styles.sidewalk} y="190" width="360" height="16" />
        <rect className={styles.road} y="206" width="360" height="24" />
        <path className={styles.lines} d="M10 218h40M90 218h40M170 218h40M250 218h40M330 218h30" />

        {/* En la vidriera: con la persiana baja no se ve */}
        {isOpen && (!scene || scene === 'preparando') && <Bag x={204} y={148} scale={0.7} />}
        {scene === 'recibida' && (
          <g className={styles.arrives}>
            <g transform="translate(66 64)">
              <path
                className={styles.message}
                d="M8 0h78q8 0 8 8v28q0 8-8 8H34L20 58l2-14H8q-8 0-8-8V8q0-8 8-8z"
              />
              <path className={styles.messageText} d="M12 14h58M12 25h40" />
              <path className={styles.ticks} d="M66 33l5 5 9-11M74 35l3 3 9-11" />
            </g>
          </g>
        )}
        {scene === 'lista' && <Bag x={110} y={150} scale={1.15} />}
        {scene === 'entregada' && (
          <>
            <g transform="translate(74 132)">
              <circle className={styles.head} cx="20" cy="6" r="10" />
              <path className={styles.body} d="M8 58V26q0-8 12-8t12 8v32" />
              <path className={styles.arm} d="M30 28l14 10" />
            </g>
            <Bag x={106} y={160} scale={0.85} />
          </>
        )}
        {showsMoto && (
          <g className={styles.moto}>
            <g transform="translate(0 176)">
              <circle className={styles.wheel} cx="12" cy="30" r="8" />
              <circle className={styles.wheel} cx="54" cy="30" r="8" />
              <path className={styles.frame} d="M12 28h30l8-18" />
              <rect className={styles.lit} x="0" y="4" width="20" height="17" rx="3" />
              <circle className={styles.head} cx="33" cy="-9" r="7" />
              <path className={styles.rider} d="M26 16l5-18 14 12" />
            </g>
          </g>
        )}
      </svg>
    </div>
  )
}

export default Cuadra

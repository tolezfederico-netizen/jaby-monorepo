import type { DayMoment } from './storeTexts'
import styles from './Cuadra.module.css'

interface CuadraProps {
  storeName: string
  isOpen: boolean
  moment: DayMoment
  /** Hay delivery ahora: pasa la moto. */
  hasMoto: boolean
}

const STARS = [
  [110, 24],
  [150, 46],
  [24, 80],
  [200, 18],
  [330, 30],
]

// La cuadra del local ahora: el cielo según la hora y, cerrado, la persiana baja
function Cuadra({ storeName, isOpen, moment, hasMoto }: CuadraProps) {
  const name = (storeName || 'El local').toUpperCase()

  return (
    <div className={styles.cuadra} data-moment={moment} data-open={isOpen ? '' : undefined}>
      <svg
        viewBox="0 0 360 230"
        role="img"
        aria-label={`La cuadra del local, ${isOpen ? 'abierto' : 'con la persiana baja'}`}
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

        {isOpen && (
          <g transform="translate(204 148) scale(0.7)">
            <path className={styles.bagHandle} d="M9 4C9-8 27-8 27 4" />
            <path className={styles.bag} d="M0 4h36l-3 30H3z" />
            <rect className={styles.bagTag} x="7" y="13" width="22" height="10" rx="2" />
          </g>
        )}
        {isOpen && hasMoto && (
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

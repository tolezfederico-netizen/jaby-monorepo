import { useId } from 'react'
import styles from './Barrio.module.css'

// Dibujos del barrio: siluetas planas en capas. Los colores salen de las variables de :root
// (ver index.css); las ventanas se prenden con el avance del escenario (--p, ver Barrio.module.css).

// Pseudoaleatorio estable: el mismo barrio en cada visita
function seeded(seed: number) {
  let value = seed
  return () => {
    value = (value * 9301 + 49297) % 233280
    return value / 233280
  }
}

// ─── Fondo lejano: edificios con ventanas que se van prendiendo ──────────────

const FAR_W = 640
const FAR_H = 260

const FAR = (() => {
  const random = seeded(11)
  const buildings: string[] = []
  const off: string[] = []
  const lit: string[][] = [[], [], []]
  let x = 0
  while (x < FAR_W) {
    const width = Math.min(46 + Math.round(random() * 64), FAR_W - x)
    const height = 80 + Math.round(random() * 160)
    const top = FAR_H - height
    buildings.push(`M${x} ${FAR_H}V${top}h${width}V${FAR_H}Z`)
    for (let wy = top + 14; wy < FAR_H - 18; wy += 22) {
      for (let wx = x + 8; wx < x + width - 14; wx += 18) {
        const rect = `M${wx} ${wy}h8v11h-8Z`
        const pick = random()
        if (pick < 0.4) off.push(rect)
        else lit[Math.floor(random() * 3)].push(rect)
      }
    }
    x += width + Math.round(random() * 10)
  }
  return {
    buildings: buildings.join(''),
    off: off.join(''),
    lit: lit.map((group) => group.join('')),
  }
})()

export function FarCity() {
  const id = `lejos${useId().replace(/:/g, '')}`
  return (
    <svg className={styles.farSvg} width="100%" height={FAR_H} aria-hidden="true">
      <defs>
        <pattern id={id} width={FAR_W} height={FAR_H} patternUnits="userSpaceOnUse">
          <path className={styles.farBuilding} d={FAR.buildings} />
          <path className={styles.winOff} d={FAR.off} />
          <path className={`${styles.winLit} ${styles.winA}`} d={FAR.lit[0]} />
          <path className={`${styles.winLit} ${styles.winB}`} d={FAR.lit[1]} />
          <path className={`${styles.winLit} ${styles.winC}`} d={FAR.lit[2]} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}

// ─── Plano medio: árboles de vereda ───────────────────────────────────────────

const TREE_W = 460
const TREE_H = 210

export function Trees() {
  const id = `arboles${useId().replace(/:/g, '')}`
  return (
    <svg className={styles.midSvg} width="100%" height={TREE_H} aria-hidden="true">
      <defs>
        <pattern id={id} width={TREE_W} height={TREE_H} patternUnits="userSpaceOnUse">
          <g className={styles.treeTrunk}>
            <rect x="64" y="110" width="9" height="100" />
            <rect x="246" y="130" width="8" height="80" />
            <rect x="392" y="96" width="10" height="114" />
          </g>
          <g className={styles.treeTop}>
            <circle cx="68" cy="96" r="42" />
            <circle cx="40" cy="116" r="28" />
            <circle cx="98" cy="114" r="30" />
            <circle cx="250" cy="122" r="32" />
            <circle cx="228" cy="138" r="20" />
            <circle cx="272" cy="136" r="22" />
            <circle cx="397" cy="80" r="46" />
            <circle cx="365" cy="104" r="28" />
            <circle cx="430" cy="102" r="30" />
          </g>
          <g className={styles.treeTop2}>
            <circle cx="80" cy="84" r="20" />
            <circle cx="410" cy="70" r="22" />
            <circle cx="258" cy="112" r="14" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}

// ─── Cables y postes de la cuadra (a lo largo de todo el recorrido) ──────────

const CABLE_SPANS = 10

export function Cables() {
  const span = 1000 / CABLE_SPANS
  const sag = (y: number, depth: number) =>
    Array.from(
      { length: CABLE_SPANS },
      (_, i) =>
        `${i === 0 ? `M0 ${y}` : ''}Q${i * span + span / 2} ${y + depth} ${(i + 1) * span} ${y}`
    ).join('')

  return (
    <svg
      className={styles.cables}
      viewBox="0 0 1000 100"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className={styles.cable} d={sag(9, 5)} />
      <path className={styles.cable} d={sag(12, 7)} />
      <path className={styles.cableThin} d={sag(15, 4)} />
      {Array.from({ length: CABLE_SPANS / 2 + 1 }, (_, i) => (
        <g key={i} className={styles.pole}>
          <path d={`M${i * span * 2} 7 V82`} />
          <path className={styles.poleArm} d={`M${i * span * 2 - 6} 9 H${i * span * 2 + 6}`} />
        </g>
      ))}
    </svg>
  )
}

// ─── La casa del vecino (hero): ventana con el vecino y el celular ───────────

export function CasaVecino() {
  return (
    <svg className={styles.casaSvg} viewBox="0 0 300 400" aria-hidden="true">
      <rect className={styles.wall} x="0" y="44" width="300" height="356" />
      <rect className={styles.wall2} x="-4" y="28" width="308" height="20" rx="2" />
      <path className={styles.wallLine} d="M0 52 H300" />
      {/* Ventana con rejas */}
      <rect className={styles.windowFrame} x="64" y="86" width="172" height="162" rx="4" />
      <rect className={styles.windowOff} x="72" y="94" width="156" height="146" />
      <rect className={styles.windowLight} x="72" y="94" width="156" height="146" />
      <path className={styles.curtain} d="M72 94 H104 C96 140 98 200 84 240 H72 Z" />
      <path className={styles.curtain} d="M228 94 H196 C204 140 202 200 216 240 H228 Z" />
      <g className={styles.vecino}>
        <circle cx="150" cy="166" r="22" />
        <path d="M104 240 C106 206 124 192 150 192 C176 192 194 206 196 240 Z" />
      </g>
      <circle className={styles.phoneGlow} cx="164" cy="188" r="20" />
      <rect className={styles.phoneTiny} x="157" y="178" width="14" height="22" rx="3" />
      <path className={styles.bars} d="M110 94 V240 M150 94 V240 M190 94 V240 M72 150 H228" />
      <rect className={styles.sill} x="56" y="246" width="188" height="10" rx="2" />
      {/* Puerta y farolito */}
      <rect className={styles.windowFrame} x="214" y="292" width="62" height="108" rx="3" />
      <rect className={styles.door} x="220" y="298" width="50" height="102" />
      <circle className={styles.knob} cx="261" cy="350" r="3" />
      <rect className={styles.number} x="226" y="276" width="20" height="10" rx="2" />
      <circle className={styles.lampGlow} cx="196" cy="300" r="22" />
      <rect className={styles.lamp} x="190" y="290" width="12" height="16" rx="3" />
      <rect className={styles.wall2} x="24" y="290" width="150" height="110" rx="2" />
      <path className={styles.wallLine} d="M24 320 H174 M24 350 H174 M24 380 H174" />
    </svg>
  )
}

// ─── Casas de la cuadra: frentes chorizo con ventanas que se prenden ─────────

interface CasaProps {
  variant: 0 | 1 | 2
  // Grupo de ventanas: cada grupo se prende en otro momento del recorrido
  group: 'A' | 'B' | 'C'
}

export function Casa({ variant, group }: CasaProps) {
  const lit = `${styles.winLit} ${styles[`win${group}`]}`
  return (
    <svg className={styles.casaRow} viewBox="0 0 200 220" aria-hidden="true">
      <rect
        className={variant === 1 ? styles.wall2 : styles.wall}
        x="0"
        y="30"
        width="200"
        height="190"
      />
      <rect className={styles.wall2} x="-2" y="18" width="204" height="16" />
      {variant === 2 && <path className={styles.wall2} d="M70 18 L100 0 L130 18 Z" />}
      <rect className={styles.windowFrame} x="22" y="64" width="64" height="80" rx="3" />
      <rect className={styles.windowOff} x="28" y="70" width="52" height="68" />
      <rect className={lit} x="28" y="70" width="52" height="68" />
      <path className={styles.bars} d="M45 70 V138 M63 70 V138" />
      {variant !== 1 ? (
        <>
          <rect className={styles.windowFrame} x="116" y="64" width="64" height="80" rx="3" />
          <rect className={styles.windowOff} x="122" y="70" width="52" height="68" />
          {variant === 0 && <rect className={lit} x="122" y="70" width="52" height="68" />}
          <rect className={styles.door} x="128" y="160" width="40" height="60" />
        </>
      ) : (
        <>
          <rect className={styles.windowFrame} x="116" y="104" width="62" height="116" rx="3" />
          <rect className={styles.door} x="122" y="110" width="50" height="110" />
          <circle className={styles.knob} cx="164" cy="166" r="2.5" />
        </>
      )}
      <rect className={styles.sill} x="18" y="142" width="72" height="7" rx="2" />
    </svg>
  )
}

// ─── Personajes ──────────────────────────────────────────────────────────────

export function Perro() {
  return (
    <svg className={styles.perro} viewBox="0 0 84 56" aria-hidden="true">
      <path className={styles.perroTail} d="M14 22 C6 16 6 8 10 4" />
      <g className={styles.perroLegsBack}>
        <path d="M22 34 L18 52 M30 34 L30 52" />
      </g>
      <g className={styles.perroLegsFront}>
        <path d="M54 34 L52 52 M62 34 L66 52" />
      </g>
      <ellipse className={styles.perroBody} cx="40" cy="28" rx="28" ry="12" />
      <g className={styles.perroHead}>
        <ellipse className={styles.perroBody} cx="70" cy="18" rx="12" ry="10" />
        <path className={styles.perroBody} d="M76 20 L84 24 L76 27 Z" />
        <path className={styles.perroEar} d="M64 10 C60 14 60 22 64 24 C66 18 66 14 64 10 Z" />
        <circle className={styles.perroEye} cx="73" cy="16" r="1.6" />
      </g>
    </svg>
  )
}

export function Colectivo() {
  return (
    <svg className={styles.colectivo} viewBox="0 0 260 96" aria-hidden="true">
      <rect className={styles.busBody} x="4" y="6" width="252" height="72" rx="12" />
      <rect className={styles.busStripe} x="4" y="56" width="252" height="8" />
      <g className={styles.busWindows}>
        <rect x="18" y="16" width="34" height="30" rx="4" />
        <rect x="58" y="16" width="34" height="30" rx="4" />
        <rect x="98" y="16" width="34" height="30" rx="4" />
        <rect x="138" y="16" width="34" height="30" rx="4" />
        <rect x="178" y="16" width="34" height="30" rx="4" />
      </g>
      <g className={styles.busPeople}>
        <circle cx="35" cy="34" r="6" />
        <circle cx="115" cy="32" r="6" />
        <circle cx="194" cy="34" r="6" />
      </g>
      <rect className={styles.busDoor} x="222" y="16" width="26" height="54" rx="4" />
      <circle className={styles.busLight} cx="252" cy="64" r="4" />
      <g className={styles.wheel}>
        <circle cx="56" cy="80" r="13" />
        <circle cx="206" cy="80" r="13" />
      </g>
      <g className={styles.hub}>
        <circle cx="56" cy="80" r="5" />
        <circle cx="206" cy="80" r="5" />
      </g>
    </svg>
  )
}

export function Barrendero() {
  return (
    <svg className={styles.barrendero} viewBox="0 0 90 120" aria-hidden="true">
      <g className={styles.figure}>
        <circle cx="34" cy="16" r="10" />
        <path d="M22 30 C22 26 46 26 46 30 L48 72 L20 72 Z" />
        <path d="M24 72 L22 116 L30 116 L34 80 L38 116 L46 116 L44 72 Z" />
      </g>
      <g className={styles.broom}>
        <path className={styles.broomStick} d="M44 40 L66 108" />
        <path className={styles.broomHead} d="M56 104 L80 100 L84 116 L58 118 Z" />
      </g>
      <g className={styles.dust}>
        <circle cx="84" cy="112" r="3" />
        <circle cx="76" cy="108" r="2" />
        <circle cx="88" cy="104" r="2" />
      </g>
    </svg>
  )
}

export function Caminante() {
  return (
    <svg className={styles.caminante} viewBox="0 0 54 112" aria-hidden="true">
      <g className={styles.figure}>
        <circle cx="26" cy="12" r="9" />
        <path d="M14 26 C14 22 38 22 38 26 L40 64 L12 64 Z" />
      </g>
      <g className={`${styles.figure} ${styles.legA}`}>
        <path d="M16 62 L14 110 L22 110 L26 64 Z" />
      </g>
      <g className={`${styles.figure} ${styles.legB}`}>
        <path d="M26 64 L30 110 L38 110 L36 62 Z" />
      </g>
    </svg>
  )
}

export function Moto() {
  return (
    <svg className={styles.moto} viewBox="0 0 120 80" aria-hidden="true">
      <rect className={styles.motoBox} x="6" y="20" width="30" height="26" rx="4" />
      <path className={styles.motoBody} d="M24 52 L44 40 L80 40 L94 54 L80 60 L34 60 Z" />
      <g className={styles.figure}>
        <path d="M48 40 L52 18 L66 16 L72 40 Z" />
        <circle cx="60" cy="10" r="9" />
      </g>
      <path className={styles.motoBar} d="M74 38 L88 26" />
      <g className={styles.wheel}>
        <circle cx="30" cy="64" r="12" />
        <circle cx="96" cy="64" r="12" />
      </g>
      <g className={styles.hub}>
        <circle cx="30" cy="64" r="4" />
        <circle cx="96" cy="64" r="4" />
      </g>
      <circle className={styles.busLight} cx="104" cy="46" r="4" />
    </svg>
  )
}

// Motor de scroll único para la escena de la home.
// Un listener pasivo y un solo requestAnimationFrame compartido: cada elemento registrado
// recibe una variable CSS --p (0 a 1) con su avance. Las posiciones se miden una vez y de nuevo
// solo si cambia algún tamaño; durante el scroll no se lee el layout.

export type ProgressMode =
  // 0 cuando el borde superior entra por abajo de la pantalla, 1 cuando el inferior sale por arriba
  | 'through'
  // 0 con el borde superior arriba de todo, 1 cuando terminó de pasar (alto - pantalla)
  | 'exit'
  // 0 con el borde superior en el centro de la pantalla, 1 con el inferior en el centro
  | 'center'

interface Entry {
  el: HTMLElement
  mode: ProgressMode
  top: number
  height: number
  near: boolean
  last: number
}

const entries = new Map<HTMLElement, Entry>()
let frame = 0
let measureFrame = 0
let viewport = 0
let listening = false
let nearObserver: IntersectionObserver | null = null
let sizeObserver: ResizeObserver | null = null
let loopObserver: IntersectionObserver | null = null
let revealObserver: IntersectionObserver | null = null

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// Equipos con pocos recursos o ahorro de datos: menos partículas y menos piezas que se mueven
export function applyLiteMode() {
  const nav = navigator as Navigator & {
    deviceMemory?: number
    connection?: { saveData?: boolean }
  }
  const lite =
    (nav.hardwareConcurrency ?? 8) <= 4 ||
    (nav.deviceMemory ?? 8) <= 4 ||
    nav.connection?.saveData === true
  document.documentElement.toggleAttribute('data-lite', lite)
}

function progressOf(entry: Entry, scrollY: number) {
  const raw =
    entry.mode === 'exit'
      ? (scrollY - entry.top) / Math.max(1, entry.height - viewport)
      : entry.mode === 'center'
        ? (scrollY + viewport / 2 - entry.top) / Math.max(1, entry.height)
        : (scrollY + viewport - entry.top) / Math.max(1, entry.height + viewport)
  return Math.min(1, Math.max(0, raw))
}

function write(entry: Entry, value: number) {
  const rounded = Math.round(value * 1000) / 1000
  if (rounded === entry.last) return
  entry.last = rounded
  entry.el.style.setProperty('--p', String(rounded))
}

function tick() {
  frame = 0
  const scrollY = window.scrollY
  entries.forEach((entry) => {
    if (entry.near) write(entry, progressOf(entry, scrollY))
  })
}

const onScroll = () => {
  if (!frame) frame = requestAnimationFrame(tick)
}

function measure() {
  measureFrame = 0
  viewport = window.innerHeight
  const scrollY = window.scrollY
  entries.forEach((entry) => {
    const rect = entry.el.getBoundingClientRect()
    entry.top = rect.top + scrollY
    entry.height = rect.height
    // Lo que está lejos queda en su estado final: 1 si ya pasó, 0 si está abajo
    write(entry, entry.near ? progressOf(entry, scrollY) : progressOf(entry, scrollY) >= 1 ? 1 : 0)
  })
}

const scheduleMeasure = () => {
  if (!measureFrame) measureFrame = requestAnimationFrame(measure)
}

function start() {
  if (listening) return
  listening = true
  viewport = window.innerHeight
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', scheduleMeasure, { passive: true })
  nearObserver = new IntersectionObserver(
    (records) => {
      const scrollY = window.scrollY
      records.forEach((record) => {
        const entry = entries.get(record.target as HTMLElement)
        if (!entry) return
        entry.near = record.isIntersecting
        if (!entry.near) write(entry, progressOf(entry, scrollY) >= 1 ? 1 : 0)
      })
      onScroll()
    },
    { rootMargin: '25% 0px' }
  )
  sizeObserver = new ResizeObserver(scheduleMeasure)
  sizeObserver.observe(document.body)
}

function stop() {
  if (!listening || entries.size > 0) return
  listening = false
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', scheduleMeasure)
  nearObserver?.disconnect()
  sizeObserver?.disconnect()
  nearObserver = null
  sizeObserver = null
  cancelAnimationFrame(frame)
  cancelAnimationFrame(measureFrame)
  frame = 0
  measureFrame = 0
}

// Registra un elemento para que reciba --p. Con "reducir movimiento" queda en 1 (ya dibujado).
export function trackProgress(el: HTMLElement, mode: ProgressMode = 'through') {
  if (prefersReducedMotion()) {
    el.style.setProperty('--p', '1')
    return () => el.style.removeProperty('--p')
  }
  start()
  const entry: Entry = { el, mode, top: 0, height: 0, near: false, last: -1 }
  entries.set(el, entry)
  nearObserver?.observe(el)
  scheduleMeasure()
  return () => {
    nearObserver?.unobserve(el)
    entries.delete(el)
    stop()
  }
}

// Pausa las animaciones en loop (CSS) mientras el bloque está lejos de la pantalla
export function pauseWhenHidden(el: HTMLElement) {
  if (!loopObserver) {
    loopObserver = new IntersectionObserver(
      (records) =>
        records.forEach((record) =>
          record.target.toggleAttribute('data-paused', !record.isIntersecting)
        ),
      { rootMargin: '10% 0px' }
    )
  }
  el.setAttribute('data-paused', '')
  loopObserver.observe(el)
  return () => loopObserver?.unobserve(el)
}

// Marca data-visible una sola vez, cuando el bloque entra en pantalla
export function revealOnce(el: HTMLElement) {
  if (prefersReducedMotion()) {
    el.setAttribute('data-visible', '')
    return () => {}
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (records) =>
        records.forEach((record) => {
          if (!record.isIntersecting) return
          record.target.setAttribute('data-visible', '')
          revealObserver?.unobserve(record.target)
        }),
      { threshold: 0.12 }
    )
  }
  revealObserver.observe(el)
  return () => revealObserver?.unobserve(el)
}

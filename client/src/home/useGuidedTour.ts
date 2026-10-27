import { useCallback, useEffect, useRef, useState } from 'react'

export type TourStatus = 'idle' | 'running' | 'paused'

// Velocidad en fracción de pantalla por segundo y duración del arranque suave
const SPEED = 0.3
const EASE_IN_MS = 900

// Recorrido guiado: baja solo, lineal y a velocidad pareja, hasta el destino.
// Se corta si la persona usa la rueda, toca la pantalla o el teclado.
export function useGuidedTour(getTarget: () => number) {
  const [status, setStatus] = useState<TourStatus>('idle')
  const frame = useRef(0)
  const position = useRef(0)
  const startedAt = useRef(0)
  const lastTime = useRef(0)

  const stopFrame = () => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }

  const finish = useCallback(() => {
    stopFrame()
    setStatus('idle')
  }, [])

  const step = useCallback(
    (time: number) => {
      const elapsed = time - startedAt.current
      const delta = Math.min(64, time - lastTime.current)
      lastTime.current = time
      const ease = Math.min(1, elapsed / EASE_IN_MS)
      position.current += window.innerHeight * SPEED * (delta / 1000) * ease * ease
      const target = getTarget()
      if (position.current >= target) {
        window.scrollTo(0, target)
        finish()
        return
      }
      window.scrollTo(0, position.current)
      frame.current = requestAnimationFrame(step)
    },
    [finish, getTarget]
  )

  const run = useCallback(() => {
    stopFrame()
    position.current = window.scrollY
    startedAt.current = performance.now()
    lastTime.current = startedAt.current
    setStatus('running')
    frame.current = requestAnimationFrame(step)
  }, [step])

  const pause = useCallback(() => {
    stopFrame()
    setStatus('paused')
  }, [])

  useEffect(() => {
    if (status !== 'running') return
    // Los controles del recorrido no lo cortan
    const interrupt = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('[data-tour-control]')) return
      finish()
    }
    window.addEventListener('wheel', interrupt, { passive: true })
    window.addEventListener('touchstart', interrupt, { passive: true })
    window.addEventListener('keydown', interrupt)
    return () => {
      window.removeEventListener('wheel', interrupt)
      window.removeEventListener('touchstart', interrupt)
      window.removeEventListener('keydown', interrupt)
    }
  }, [status, finish])

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  return { status, run, pause, finish }
}

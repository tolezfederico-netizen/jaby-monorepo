import { useEffect, useRef } from 'react'
import { pauseWhenHidden, revealOnce, trackProgress, type ProgressMode } from './scrollEngine'

interface SceneOptions {
  // Escribe --p con el avance del scroll sobre este elemento
  progress?: ProgressMode
  // Pausa sus animaciones en loop cuando está lejos de la pantalla
  pause?: boolean
  // Marca data-visible al entrar en pantalla (para el rebote de entrada)
  reveal?: boolean
}

export function useScene<T extends HTMLElement>({ progress, pause, reveal }: SceneOptions) {
  const ref = useRef<T>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const cleanups: Array<() => void> = []
    if (progress) cleanups.push(trackProgress(el, progress))
    if (pause) cleanups.push(pauseWhenHidden(el))
    if (reveal) cleanups.push(revealOnce(el))
    return () => cleanups.forEach((cleanup) => cleanup())
  }, [progress, pause, reveal])

  return ref
}

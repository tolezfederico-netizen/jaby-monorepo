import { useSyncExternalStore } from 'react'

function subscribe(onChange: () => void) {
  const timer = window.setInterval(onChange, 10_000)
  // Al volver a la pestaña, sin esperar: en segundo plano el reloj se frena
  document.addEventListener('visibilitychange', onChange)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

const getMinute = () => Math.floor(Date.now() / 60_000)

/** El minuto actual. Quien lo usa se vuelve a dibujar cuando cambia. */
export function useMinute() {
  return useSyncExternalStore(subscribe, getMinute)
}

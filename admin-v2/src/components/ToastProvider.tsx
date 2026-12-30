import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContext } from '../hooks/useToast'
import styles from './ToastProvider.module.css'

const DURATION = 3500

function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const show = useCallback((next: string) => {
    window.clearTimeout(timer.current)
    setMessage(next)
    timer.current = window.setTimeout(() => setMessage(null), DURATION)
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* Siempre en la página: los lectores de pantalla anuncian lo que cambia adentro */}
      <div role="status">{message && <p className={styles.toast}>{message}</p>}</div>
    </ToastContext.Provider>
  )
}

export default ToastProvider

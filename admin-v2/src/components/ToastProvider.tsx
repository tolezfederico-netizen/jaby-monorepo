import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ToastContext, type ToastOptions } from '../hooks/useToast'
import styles from './ToastProvider.module.css'

const DURATION = 3500
const LONG_DURATION = 10_000

function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{
    message: string
    action?: ToastOptions['action']
  } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const show = useCallback((message: string, { action, isLong }: ToastOptions = {}) => {
    window.clearTimeout(timer.current)
    setToast({ message, action })
    timer.current = window.setTimeout(
      () => setToast(null),
      action || isLong ? LONG_DURATION : DURATION
    )
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const action = toast?.action

  return (
    <ToastContext.Provider value={show}>
      {children}
      {/* Siempre en la página: los lectores de pantalla anuncian lo que cambia adentro */}
      <div role="status">
        {toast && (
          // Se va al tocarlo: en el celular puede tapar un botón. El de "Deshacer" también pasa por acá.
          <div className={styles.toast} onClick={() => setToast(null)}>
            <p>{toast.message}</p>
            {action && (
              <button type="button" className={styles.action} onClick={action.onClick}>
                {action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  )
}

export default ToastProvider

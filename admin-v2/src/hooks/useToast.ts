import { createContext, useContext } from 'react'

export interface ToastOptions {
  /** Un botón al lado del texto. Al tocarlo, el aviso se va. */
  action?: { label: string; onClick: () => void }
  /** Para lo que lleva más tiempo leer. Con un botón ya dura más. */
  isLong?: boolean
}

export const ToastContext = createContext<(message: string, options?: ToastOptions) => void>(
  () => {}
)

/** Aviso corto al pie de la pantalla. */
export const useToast = () => useContext(ToastContext)

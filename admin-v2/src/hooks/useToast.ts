import { createContext, useContext } from 'react'

export const ToastContext = createContext<(message: string) => void>(() => {})

/** Aviso corto al pie de la pantalla, para lo que salió bien. */
export const useToast = () => useContext(ToastContext)

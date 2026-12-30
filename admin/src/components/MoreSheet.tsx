import { useLayoutEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import styles from './MoreSheet.module.css'

interface MoreSheetProps {
  onClose: () => void
  children: ReactNode
}

/** Las secciones que no entran en la barra del celular. Ventana nativa: Escape y foco ya vienen. */
function MoreSheet({ onClose, children }: MoreSheetProps) {
  const ref = useRef<HTMLDialogElement>(null)

  // Layout: al cerrar, el dialog todavía está en la página y le devuelve el foco al botón
  useLayoutEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    // Al pasar a escritorio (o girar el celular) el menú vuelve a estar a la vista
    const desktop = window.matchMedia('(min-width: 861px)')
    desktop.addEventListener('change', onClose)
    return () => {
      desktop.removeEventListener('change', onClose)
      dialog?.close()
    }
  }, [onClose])

  return (
    <dialog
      ref={ref}
      className={styles.sheet}
      aria-label="Más secciones"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // El fondo es el propio dialog: lo de adentro lo cubre entero
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className={styles.content}>
        {children}
        <button type="button" className={styles.close} onClick={onClose}>
          Cerrar
        </button>
      </div>
    </dialog>
  )
}

export default MoreSheet

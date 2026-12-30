import { useEffect, useState } from 'react'
import { useBlocker } from 'react-router-dom'
import ConfirmModal from '../components/ConfirmModal'
import { guardUnsavedChanges } from '../lib/unsavedChanges'

/**
 * Pregunta antes de perder cambios sin guardar: al ir a otra pantalla o pestaña, con "atrás", al
 * recargar, al cerrar la sesión y en lo que pase por `ask`. Hay que mostrar `dialog` en la página.
 */
export function useUnsavedWarning(isDirty: boolean) {
  const [pending, setPending] = useState<(() => void) | null>(null)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty &&
      // Si venció la sesión, no hay nada que preguntar
      nextLocation.pathname !== '/login' &&
      currentLocation.pathname !== nextLocation.pathname
  )

  useEffect(() => {
    if (!isDirty) return
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', onUnload)
    const release = guardUnsavedChanges((action) => setPending(() => action))
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      release()
    }
  }, [isDirty])

  const isBlocked = blocker.state === 'blocked'

  const handleConfirm = () => {
    setPending(null)
    if (isBlocked) blocker.proceed()
    else pending?.()
  }

  const handleCancel = () => {
    setPending(null)
    if (isBlocked) blocker.reset()
  }

  return {
    /** Hace `action`, preguntando antes si se pierde algo. */
    ask: (action: () => void) => (isDirty ? setPending(() => action) : action()),
    dialog: (isBlocked || pending) && (
      <ConfirmModal
        title="Hay cambios sin guardar"
        message="Si seguís, se pierde lo que escribiste."
        confirmLabel="Seguir sin guardar"
        cancelLabel="Volver"
        isDanger
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    ),
  }
}

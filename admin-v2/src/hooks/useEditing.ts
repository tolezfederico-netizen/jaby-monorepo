import { useCallback, useState } from 'react'
import { useUnsavedWarning } from './useUnsavedWarning'

/** Qué bloque se está editando: uno solo a la vez. */
export interface Editing {
  openId: string | null
  /** El que se acaba de cerrar: su botón "Editar" recupera el foco. */
  closedId: string | null
  open: (id: string) => void
  close: () => void
  /** El formulario abierto avisa si tiene cambios. */
  markDirty: (isDirty: boolean) => void
}

export function useEditing() {
  const [openId, setOpenId] = useState<string | null>(null)
  const [closedId, setClosedId] = useState<string | null>(null)
  const [isDirty, markDirty] = useState(false)
  const { ask, dialog } = useUnsavedWarning(isDirty)

  const close = useCallback(() => {
    setClosedId(openId)
    setOpenId(null)
  }, [openId])

  const editing: Editing = {
    openId,
    closedId,
    open: (id) => ask(() => setOpenId(id)),
    close,
    markDirty,
  }
  return { editing, dialog }
}

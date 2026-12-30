type Ask = (action: () => void) => void

let ask: Ask | null = null

/** La pantalla abierta tiene cambios sin guardar. Devuelve cómo dejar de avisarlo. */
export function guardUnsavedChanges(next: Ask) {
  ask = next
  return () => {
    if (ask === next) ask = null
  }
}

export const hasUnsavedChanges = () => ask !== null

/** Para lo que saca de la pantalla sin cambiar de dirección, como cerrar la sesión. */
export function leaveSafely(action: () => void) {
  if (ask) ask(action)
  else action()
}

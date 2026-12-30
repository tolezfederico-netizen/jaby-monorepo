import { useState } from 'react'

/** Lo que se está escribiendo, y si cambió respecto de lo que había al abrir. */
export function useDraft<T extends object>(initial: T) {
  // Copia propia: si la configuración cambia en otro dispositivo, no pisa lo escrito
  const [base] = useState(initial)
  const [draft, setDraft] = useState(initial)
  return {
    draft,
    change: (changes: Partial<T>) => setDraft((prev) => ({ ...prev, ...changes })),
    isDirty: JSON.stringify(draft) !== JSON.stringify(base),
  }
}

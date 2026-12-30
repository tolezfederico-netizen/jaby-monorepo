import type { AgeRestrictionType } from '@jaby/shared'

export const AGE_RESTRICTIONS: { value: AgeRestrictionType; label: string; help: string }[] = [
  {
    value: 'none',
    label: 'Para todos',
    help: 'La tienda no pide la edad para reservar estos productos.',
  },
  {
    value: 'alcohol',
    label: '+18, bebidas alcohólicas',
    help: 'La tienda pide ser mayor de 18 y respeta el horario de alcohol de Configuración.',
  },
  {
    value: 'adults',
    label: '+18, cigarrillos y otros',
    help: 'La tienda pide ser mayor de 18, sin límite de horario.',
  },
]

/** La lista con el de `index` un lugar más arriba (-1) o más abajo (1). */
export function moveItem<T>(items: T[], index: number, step: -1 | 1): T[] {
  const target = index + step
  if (target < 0 || target >= items.length) return items
  const next = [...items]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

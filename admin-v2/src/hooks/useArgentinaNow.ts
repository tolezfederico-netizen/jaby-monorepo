import { getArgentinaNow } from '@jaby/shared'
import { useNow } from './useNow'

/** La hora de Argentina, como la usan los horarios. Al día cada minuto. */
export const useArgentinaNow = () => getArgentinaNow(new Date(useNow()))

import { z } from 'zod'

/** Con el cierre igual o anterior a la apertura, sigue al día siguiente. */
export const TimeRangeSchema = z.object({ open: z.string(), close: z.string() })

/** Siete días desde el lunes, cada uno con sus franjas. Sin franjas = cerrado. */
export const WeeklyScheduleSchema = z.array(z.array(TimeRangeSchema)).length(7)

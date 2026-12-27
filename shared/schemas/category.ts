import { z } from 'zod'

// adults: solo mayores de 18, como cigarrillos. alcohol: además tiene horario de venta
export const AgeRestrictionSchema = z.enum(['none', 'adults', 'alcohol'])

export const CategorySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  sort_order: z.number(),
  // Null = sin definir: se pide la mayoría de edad igual
  age_restriction: AgeRestrictionSchema.nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
})

export const CategoryCreateSchema = z.object({
  name: z.string(),
  age_restriction: AgeRestrictionSchema.optional(),
})

export const CategoryUpdateSchema = CategoryCreateSchema.partial()

import { z } from 'zod'

export const ProductSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable().optional(),
  price: z.number().nullable().optional(),
  category_id: z.string().uuid(),
  brand: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  is_active: z.boolean(),
  is_featured: z.boolean(),
  is_out_of_stock: z.boolean().default(false),
  out_of_stock_since: z.string().nullable().optional(),
  // Null = no se controla. Se cambia solo con adjust_stock y set_stock: por eso no está en el alta
  stock: z.number().int().nullable().optional(),
  // Con fecha = eliminado: no se lista. La fecha la pone la base
  deleted_at: z.string().nullable().optional(),
  created_at: z.string().nullable().optional(),
  updated_at: z.string().nullable().optional(),
})

export const ProductCreateSchema = z.object({
  name: z.string(),
  // Null los borra; sin la clave, al editar quedan como estaban
  description: z.string().nullable().optional(),
  price: z.number().nullable().optional(),
  category_id: z.string().uuid(),
  // Null la quita. La base la guarda escrita como en los otros productos de la misma marca
  brand: z.string().nullable().optional(),
  image_url: z.string().optional(),
  is_active: z.boolean(),
  is_featured: z.boolean(),
  is_out_of_stock: z.boolean().default(false),
})

export const ProductUpdateSchema = ProductCreateSchema.partial()

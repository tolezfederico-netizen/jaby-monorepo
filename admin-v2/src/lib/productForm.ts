import type { ProductType } from '@jaby/shared'
import { parseNumber } from './catalogSheet'

const MAX_PRICE = 99_999_999.99
export const MAX_STOCK = 99_999

export const NO_PRICE = 'Sin precio no se puede publicar. Ponele uno o guardalo pausado.'

export interface ProductForm {
  name: string
  description: string
  price: string
  category_id: string
  brand: string
  image_url: string | null
  is_active: boolean
  is_featured: boolean
  is_out_of_stock: boolean
  /** Vacío = no se lleva la cuenta. Null = no se tocó: se ve el de la base, que baja con las reservas. */
  stock: string | null
}

/** Lo que recibe save_product: solo lo que cambia. */
export interface ProductChanges {
  name?: string
  description?: string | null
  price?: number | null
  category_id?: string
  brand?: string | null
  image_url?: string | null
  is_active?: boolean
  is_featured?: boolean
  is_out_of_stock?: boolean
}

export const EMPTY_PRODUCT: ProductForm = {
  name: '',
  description: '',
  price: '',
  category_id: '',
  brand: '',
  image_url: null,
  is_active: true,
  is_featured: false,
  is_out_of_stock: false,
  stock: null,
}

export const toProductForm = (product: ProductType): ProductForm => ({
  name: product.name,
  description: product.description ?? '',
  price: product.price == null ? '' : String(product.price).replace('.', ','),
  category_id: product.category_id,
  brand: product.brand ?? '',
  image_url: product.image_url ?? null,
  is_active: product.is_active,
  is_featured: product.is_featured,
  is_out_of_stock: product.is_out_of_stock,
  stock: null,
})

/** El stock, el destacado y la marca de agotado no se copian. */
export const toCopy = (product: ProductType): ProductForm => ({
  ...toProductForm(product),
  is_featured: false,
  is_out_of_stock: false,
})

/** "1.500,50" → 1500.5. Vacío es null; undefined, que no sirve como precio. */
export function parsePrice(text: string): number | null | undefined {
  if (!text.trim()) return null
  const value = parseNumber(text)
  if (value === null) return undefined
  const price = Math.round(value * 100) / 100
  return price > 0 && price <= MAX_PRICE ? price : undefined
}

export const onlyDigits = (text: string) => text.replace(/\D/g, '').slice(0, 5)

export type ProductReview =
  | { failure: { message: string; field?: keyof ProductForm } }
  | { changes: ProductChanges; stock: number | null | undefined }

/**
 * Qué se guarda, o qué lo frena. Al editar van solo los campos que cambiaron desde que se abrió la
 * ficha: así no pisa un precio que se cambió mientras tanto. `stock` undefined = no se tocó.
 */
export function reviewProduct(form: ProductForm, initial: ProductForm | null): ProductReview {
  const price = parsePrice(form.price)
  if (!form.name.trim()) return { failure: { message: 'Falta el nombre.', field: 'name' } }
  if (price === undefined) {
    return { failure: { message: 'El precio no es válido. Ej: 1500 o 1.500,50.', field: 'price' } }
  }
  if (!form.category_id) {
    return { failure: { message: 'Elegí una categoría.', field: 'category_id' } }
  }
  if (form.is_active && price === null) return { failure: { message: NO_PRICE, field: 'price' } }

  const all: Required<ProductChanges> = {
    name: form.name.trim(),
    description: form.description.trim() || null,
    price,
    category_id: form.category_id,
    brand: form.brand.trim() || null,
    image_url: form.image_url,
    is_active: form.is_active,
    is_featured: form.is_featured,
    is_out_of_stock: form.is_out_of_stock,
  }
  const changes = initial
    ? Object.fromEntries(
        Object.entries(all).filter(
          ([key]) => form[key as keyof ProductForm] !== initial[key as keyof ProductForm]
        )
      )
    : all
  return {
    changes,
    stock: form.stock === null ? undefined : form.stock === '' ? null : Number(form.stock),
  }
}

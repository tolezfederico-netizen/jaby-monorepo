import { z } from 'zod'
import {
  AgeRestrictionSchema,
  BannerUpdateSchema,
  CategoryCreateSchema,
  CategorySchema,
  CategoryUpdateSchema,
  StoreConfigSchema,
  OrderCreateSchema,
  OrderModalitySchema,
  OrderStatusSchema,
  OrderTrackingSchema,
  PaymentMethodSchema,
  PaymentStatusSchema,
  ProductCreateSchema,
  ProductSchema,
  ProductUpdateSchema,
  TimeRangeSchema,
  WeeklyScheduleSchema,
} from '../schemas'

export type ProductType = z.infer<typeof ProductSchema>
export type ProductCreateType = z.infer<typeof ProductCreateSchema>
export type ProductUpdateType = z.infer<typeof ProductUpdateSchema>

export type AgeRestrictionType = z.infer<typeof AgeRestrictionSchema>
export type CategoryType = z.infer<typeof CategorySchema>
export type CategoryCreateType = z.infer<typeof CategoryCreateSchema>
export type CategoryUpdateType = z.infer<typeof CategoryUpdateSchema>
export type StoreConfigType = z.infer<typeof StoreConfigSchema>
export type TimeRangeType = z.infer<typeof TimeRangeSchema>
export type WeeklyScheduleType = z.infer<typeof WeeklyScheduleSchema>

export type OrderCreateType = z.infer<typeof OrderCreateSchema>
export type OrderStatusType = z.infer<typeof OrderStatusSchema>
export type OrderTrackingType = z.infer<typeof OrderTrackingSchema>
export type OrderModalityType = z.infer<typeof OrderModalitySchema>
export type PaymentMethodType = z.infer<typeof PaymentMethodSchema>
export type PaymentStatusType = z.infer<typeof PaymentStatusSchema>

export type BannerUpdateType = z.infer<typeof BannerUpdateSchema>

export type MediaProvider = 'tiktok' | 'instagram'

export type MediaContentType = {
  id: string
  provider: MediaProvider
  url: string
  order: number
  is_active: boolean
  thumbnail_url: string | null
  thumbnail_source: 'auto' | 'manual'
  created_at: string
}

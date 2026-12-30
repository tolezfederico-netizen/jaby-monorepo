import { describe, expect, it } from 'vitest'
import type { WeeklyScheduleType } from '@jaby/shared'
import {
  addZone,
  reviewAlcohol,
  reviewBanner,
  reviewBusinessSchedule,
  reviewContact,
  reviewDeliveryCosts,
  reviewDeliverySchedule,
  reviewOwner,
  reviewSocial,
  reviewThreshold,
  reviewZones,
  toAlcoholHours,
  toInstagramUrl,
} from './settings'

const closed: WeeklyScheduleType = Array.from({ length: 7 }, () => [])
const open = closed.map(() => [{ open: '10:00', close: '20:00' }])
const failedField = (review: object) =>
  'failure' in review ? (review.failure as { field?: string }).field : null

describe('horarios', () => {
  it('el local necesita un día abierto; el delivery, solo si está prendido', () => {
    expect(reviewBusinessSchedule(closed)).toHaveProperty('failure')
    expect(reviewBusinessSchedule(open)).toEqual({ changes: { business_schedule: open } })
    expect(reviewDeliverySchedule(closed, true)).toHaveProperty('failure')
    expect(reviewDeliverySchedule(closed, false)).toHaveProperty('changes')
  })

  it('alcohol: apagado se guarda vacío; prendido pide dos horas distintas', () => {
    const none = toAlcoholHours(null, null)
    const limited = toAlcoholHours('09:00:00', '23:00:00')
    expect(reviewAlcohol({ pickup: limited, delivery: none })).toEqual({
      changes: {
        alcohol_pickup_open: '09:00',
        alcohol_pickup_close: '23:00',
        alcohol_delivery_open: null,
        alcohol_delivery_close: null,
      },
    })
    expect(
      reviewAlcohol({ pickup: { ...limited, close: '09:00' }, delivery: none })
    ).toHaveProperty('failure')
    expect(reviewAlcohol({ pickup: { ...limited, close: '' }, delivery: none })).toHaveProperty(
      'failure'
    )
  })
})

describe('delivery', () => {
  it('un importe vacío no se guarda como 0', () => {
    expect(failedField(reviewDeliveryCosts({ cost: '', minimum: '0' }))).toBe('cost')
    expect(failedField(reviewDeliveryCosts({ cost: '0', minimum: '-1' }))).toBe('minimum')
    expect(reviewDeliveryCosts({ cost: '1500', minimum: '0' })).toEqual({
      changes: { delivery_cost: 1500, delivery_minimum_order: 0 },
    })
  })

  it('no repite zonas y guarda la que quedó escrita', () => {
    expect(addZone(['Centro'], ' centro ')).toBeNull()
    expect(addZone(['Centro'], ' Banfield ')).toEqual(['Centro', 'Banfield'])
    expect(reviewZones({ zones: ['Centro'], text: 'Lanús' })).toEqual({
      changes: { delivery_coverage_zones: ['Centro', 'Lanús'] },
    })
    expect(failedField(reviewZones({ zones: ['Centro'], text: 'CENTRO' }))).toBe('zone')
  })
})

describe('datos', () => {
  it.each([
    ['', null],
    ['@tulocal', 'https://instagram.com/tulocal'],
    ['instagram.com/tu.local/', 'https://instagram.com/tu.local'],
    ['https://www.instagram.com/tulocal', 'https://www.instagram.com/tulocal'],
    ['tu local', undefined],
    ['javascript:alert(1)', undefined],
  ])('Instagram "%s"', (text, url) => {
    expect(toInstagramUrl(text)).toBe(url)
  })

  it('Instagram es opcional', () => {
    expect(reviewSocial({ instagram: '', tiktok: ' ' })).toEqual({
      changes: { instagram_url: null, tiktok_username: null },
    })
  })

  it('marca el campo que falla', () => {
    const contact = { whatsapp_number: '1', address: '', neighborhood: '', municipality: '' }
    expect(failedField(reviewContact(contact))).toBe('whatsapp_number')
    expect(failedField(reviewContact({ ...contact, whatsapp_number: '11 5555-0100' }))).toBe(
      'address'
    )
    const owner = { legal_name: '', tax_id: '123', legal_address: '', contact_email: '' }
    expect(failedField(reviewOwner(owner))).toBe('tax_id')
    expect(failedField(reviewThreshold({ threshold: '1.5' }))).toBe('threshold')
    expect(failedField(reviewBanner({ text: ' ', is_active: true }))).toBe('text')
  })
})

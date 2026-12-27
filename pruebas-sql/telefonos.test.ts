import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { normalizePhone } from '../shared/utils/phone'
import { normalizePhone as normalizePhoneEnFuncion } from '../supabase/functions/create-order/phone'
import { aplicarMigracion, crearBase } from './base'

const MIGRACION = '20261223000000_normalize_phones.sql'

// Escritos de todas las formas posibles, incluidos los que no se pueden normalizar.
const TELEFONOS = [
  '1123456789',
  '011 15 2345-6780',
  '+54 9 11 2345-6781',
  '541123456782',
  '5491123456783',
  '0054 9 11 15 2345-6784',
  '0351 15 234-5678',
  '03489 15 43-1234',
  '1115234567',
  '2215151515',
  '23456789',
  '1523456789',
  '11234567890',
  '123123123123',
  '1113131313131',
  '9923456789',
  '54112345678',
  '',
]

// Direcciones y nombres inventados. Los tres primeros son el mismo número.
const DATOS = `
insert into customers (id, phone, name, last_address, address_history, total_orders,
  first_seen_at, last_seen_at, last_modality, marketing_consent, marketing_consent_at) values
  ('00000000-0000-0000-0000-000000000001', '1123456789', 'Primero', 'Calle 1', '{Calle 1,Calle 2}', 3,
    '2026-09-01T00:00Z', '2026-09-10T00:00Z', 'delivery', true, '2026-09-05T00:00Z'),
  ('00000000-0000-0000-0000-000000000002', '5491123456789', 'Segundo', 'Calle 3', '{Calle 2,Calle 3}', 2,
    '2026-10-01T00:00Z', '2026-10-10T00:00Z', 'delivery', false, null),
  ('00000000-0000-0000-0000-000000000003', '01123456789', 'Tercero', null, '{}', 1,
    '2026-11-01T00:00Z', '2026-11-10T00:00Z', 'pickup', false, null),
  ('00000000-0000-0000-0000-000000000004', '1100000001', 'Sin permiso A', null, '{}', 1,
    '2026-09-01T00:00Z', '2026-09-01T00:00Z', 'pickup', false, null),
  ('00000000-0000-0000-0000-000000000005', '541100000001', 'Sin permiso B', null, '{}', 1,
    '2026-09-02T00:00Z', '2026-09-02T00:00Z', 'pickup', false, null),
  ('00000000-0000-0000-0000-000000000006', '11234567890', 'Un digito de mas', null, '{}', 4,
    '2026-09-01T00:00Z', '2026-09-01T00:00Z', 'pickup', false, null),
  ('00000000-0000-0000-0000-000000000007', '3512345678', 'Solo', 'Calle 9', '{Calle 9}', 5,
    '2026-09-01T00:00Z', '2026-09-02T00:00Z', 'delivery', true, '2026-09-02T00:00Z');
insert into store_config (store_name, address, whatsapp_number) values ('Local', 'Calle 1', '1123456789');
insert into orders (order_number, modality, customer_name) values (999, 'pickup', 'Sin telefono');
`

let db: PGlite

beforeAll(async () => {
  db = await crearBase({ pendientes: false })
  await db.exec(DATOS)
  for (const [i, telefono] of TELEFONOS.entries()) {
    await db.query(
      `insert into orders (order_number, modality, customer_name, customer_phone)
       values ($1, 'pickup', 'Cliente', $2)`,
      [i, telefono]
    )
  }
  await aplicarMigracion(db, MIGRACION)
}, 60_000)

afterAll(() => db?.close())

async function clientes() {
  const { rows } = await db.query<Record<string, unknown>>('select * from customers order by id')
  return rows
}

describe('la misma regla en los tres lugares', () => {
  it.each(TELEFONOS)('create-order normaliza igual que shared: "%s"', (telefono) => {
    expect(normalizePhoneEnFuncion(telefono)).toBe(normalizePhone(telefono))
  })

  it('la migración normaliza igual, y deja como está lo que no se puede', async () => {
    const { rows } = await db.query<{ customer_phone: string }>(
      'select customer_phone from orders where order_number < 999 order by order_number'
    )
    expect(rows.map((fila) => fila.customer_phone)).toEqual(
      TELEFONOS.map((telefono) => normalizePhone(telefono) ?? telefono)
    )
  })
})

describe('migración de teléfonos', () => {
  it('une los clientes repetidos en el más viejo', async () => {
    const filas = await clientes()
    expect(filas.map((fila) => fila.phone)).toEqual([
      '5491123456789',
      '5491100000001',
      '11234567890',
      '5493512345678',
    ])
    expect(filas[0]).toMatchObject({
      name: 'Primero',
      total_orders: 6,
      address_history: ['Calle 1', 'Calle 2', 'Calle 3'],
      last_address: 'Calle 3',
      last_modality: 'pickup',
      first_seen_at: new Date('2026-09-01T00:00Z'),
      last_seen_at: new Date('2026-11-10T00:00Z'),
    })
  })

  it('conserva el consentimiento dado, con su fecha, y no inventa ninguno', async () => {
    const filas = await clientes()
    expect(filas.map((fila) => [fila.marketing_consent, fila.marketing_consent_at])).toEqual([
      [true, new Date('2026-09-05T00:00Z')],
      [false, null],
      [false, null],
      [true, new Date('2026-09-02T00:00Z')],
    ])
  })

  it('no toca los datos de quien no estaba repetido', async () => {
    const filas = await clientes()
    expect(filas[3]).toMatchObject({ name: 'Solo', total_orders: 5, address_history: ['Calle 9'] })
  })

  it('normaliza el WhatsApp del local', async () => {
    const { rows } = await db.query('select whatsapp_number from store_config')
    expect(rows).toEqual([{ whatsapp_number: '5491123456789' }])
  })

  it('correrla de nuevo no cambia nada', async () => {
    const antes = await clientes()
    await aplicarMigracion(db, MIGRACION)
    expect(await clientes()).toEqual(antes)
  })
})

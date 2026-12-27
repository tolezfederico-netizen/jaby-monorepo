import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, filasQueVe, type Rol } from './base'

const TELEFONO = '5492235550001'
const PEDIDO = '00000000-0000-0000-0000-0000000000b1'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into store_config (store_name, address, whatsapp_number) values ('Local', 'Calle 1', '5490000000000');
    insert into customers (id, phone, name)
      values ('00000000-0000-0000-0000-0000000000f1', '${TELEFONO}', 'Ana Prueba');
    insert into orders (id, order_number, modality, customer_name, customer_phone, total, status)
      values ('${PEDIDO}', 12, 'pickup', 'Ana Prueba', '${TELEFONO}', 1000, 'completed');
  `)
}, 60_000)

afterAll(() => db?.close())

beforeEach(() => db.exec('delete from withdrawal_requests'))

async function pedir(
  nombre: string,
  telefono: string,
  numero: string | null = null,
  rol: Rol = 'anon'
) {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ r: { code: string; created_at: string } }>(
      'select request_withdrawal($1, $2, $3) as r',
      [nombre, telefono, numero]
    )
  )
  return rows[0].r
}

async function solicitudes() {
  const { rows } = await db.query<{ order_id: string | null; order_reference: string | null }>(
    'select order_id, order_reference from withdrawal_requests order by created_at'
  )
  return rows
}

describe('request_withdrawal', () => {
  it('sin sesión, devuelve un código y guarda la solicitud', async () => {
    const { code } = await pedir('Ana Prueba', TELEFONO)
    expect(code).toMatch(/^ARR-[0-9A-F]{8}$/)
    expect(await solicitudes()).toEqual([{ order_id: null, order_reference: null }])
  })

  it('vincula la reserva solo si el número es de ese teléfono', async () => {
    await pedir('Ana Prueba', TELEFONO, '#0012')
    await pedir('Otra Persona', '5492235550002', '12')
    expect(await solicitudes()).toEqual([
      { order_id: PEDIDO, order_reference: '#0012' },
      { order_id: null, order_reference: '12' },
    ])
  })

  it('un texto que no es un número se guarda igual', async () => {
    await pedir('Ana Prueba', TELEFONO, 'la del martes 99999999999')
    expect((await solicitudes())[0].order_id).toBeNull()
  })

  it('un reenvío devuelve la misma solicitud', async () => {
    const primera = await pedir('Ana Prueba', TELEFONO, '12')
    const segunda = await pedir('Ana Prueba', TELEFONO, '12')
    expect(segunda.code).toBe(primera.code)
    expect(await solicitudes()).toHaveLength(1)
  })

  it('corta a las 3 por teléfono', async () => {
    for (const numero of ['1', '2', '3']) await pedir('Ana Prueba', TELEFONO, numero)
    await expect(pedir('Ana Prueba', TELEFONO, '4')).rejects.toThrow(/demasiadas/)
  })

  it('corta a las 30 en total', async () => {
    for (let i = 0; i < 30; i++) await pedir('Alguien', `54922355510${String(i).padStart(2, '0')}`)
    await expect(pedir('Alguien', '5492235559999')).rejects.toThrow(/demasiadas/)
  })

  it('rechaza nombre o teléfono inválidos', async () => {
    await expect(pedir('  a ', TELEFONO)).rejects.toThrow(/nombre/)
    await expect(pedir('Ana Prueba', '2235550001')).rejects.toThrow(/WhatsApp/)
  })
})

describe('permisos', () => {
  beforeEach(() => pedir('Ana Prueba', TELEFONO))

  const tocar = (rol: Rol, sql: string) => como(db, rol, (tx) => tx.query(sql))

  it('solo el administrador las lee', async () => {
    await expect(filasQueVe(db, 'anon', 'withdrawal_requests')).rejects.toThrow(/permission denied/)
    expect(await filasQueVe(db, 'authenticated', 'withdrawal_requests')).toBe(0)
    expect(await filasQueVe(db, 'admin', 'withdrawal_requests')).toBe(1)
  })

  it('nadie las inserta directo ni cambia sus datos', async () => {
    const alta = `insert into withdrawal_requests (code, customer_name) values ('X', 'X')`
    for (const rol of ['anon', 'authenticated', 'admin'] as const) {
      await expect(tocar(rol, alta)).rejects.toThrow(/permission denied/)
    }
    await expect(
      tocar('admin', `update withdrawal_requests set customer_name = 'X'`)
    ).rejects.toThrow(/permission denied/)
  })

  it('el administrador la resuelve y recién ahí la puede borrar', async () => {
    const borrar = 'delete from withdrawal_requests'
    expect((await tocar('admin', borrar)).affectedRows).toBe(0)
    expect(
      (await tocar('authenticated', 'update withdrawal_requests set resolved_at = now()'))
        .affectedRows
    ).toBe(0)
    expect(
      (await tocar('admin', 'update withdrawal_requests set resolved_at = now()')).affectedRows
    ).toBe(1)
    expect((await tocar('admin', borrar)).affectedRows).toBe(1)
  })
})

describe('eliminar cliente', () => {
  const eliminar = () =>
    como(db, 'admin', (tx) =>
      tx.query(`select anonymize_customer('00000000-0000-0000-0000-0000000000f1')`)
    )

  it('se frena con una solicitud pendiente y borra sus datos cuando está resuelta', async () => {
    const { code } = await pedir('Ana Prueba', TELEFONO, '12')
    await expect(eliminar()).rejects.toThrow(new RegExp(code))

    await db.exec('update withdrawal_requests set resolved_at = now()')
    await eliminar()
    const { rows } = await db.query(
      'select customer_name, customer_phone, anonymized_at is not null as borrada from withdrawal_requests'
    )
    expect(rows).toEqual([
      { customer_name: 'Cliente eliminado', customer_phone: null, borrada: true },
    ])
  })
})

import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const ANA = '00000000-0000-0000-0000-0000000000e1'
const BETO = '00000000-0000-0000-0000-0000000000e2'
const INEXISTENTE = '00000000-0000-0000-0000-0000000000e9'
const TEL_ANA = '5491100000001'
const TEL_BETO = '5491100000002'

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
}, 60_000)

beforeEach(async () => {
  await db.exec(`
    delete from orders;
    delete from customers;
    insert into customers (id, phone, name, last_address, address_history) values
      ('${ANA}', '${TEL_ANA}', 'PRIVADO Ana', 'PRIVADO domicilio', '{PRIVADO domicilio}'),
      ('${BETO}', '${TEL_BETO}', 'Beto', 'Calle Beto', '{Calle Beto}');
  `)
  await reserva(1, 'completed', TEL_ANA)
  await reserva(2, 'cancelled', TEL_ANA)
  await reserva(3, 'completed', TEL_BETO)
  await reserva(4, 'pending', TEL_BETO)
})

afterAll(() => db?.close())

async function reserva(numero: number, estado: string, telefono: string) {
  await db.query(
    `with o as (
       insert into orders (order_number, status, modality, customer_name, customer_phone,
         customer_address, notes, total, delivery_cost, completed_at)
       values ($1, $2, 'delivery', 'PRIVADO nombre', $3, 'PRIVADO domicilio', 'PRIVADO nota',
         1700, 700, '2026-12-01T12:00:00Z')
       returning id
     )
     insert into order_items (order_id, product_name, quantity, unit_price, subtotal)
     select id, 'Papas', 2, 500, 1000 from o`,
    [numero, estado, telefono]
  )
}

async function eliminar(id: string | null, rol: Rol = 'admin') {
  const { rows } = await como(db, rol, (tx) =>
    tx.query<{ n: number }>('select public.anonymize_customer($1) as n', [id])
  )
  return rows[0].n
}

async function foto() {
  const consulta = (sql: string) => db.query<Record<string, unknown>>(sql).then((r) => r.rows)
  return {
    reservas: await consulta('select * from orders order by order_number'),
    items: await consulta('select * from order_items order by id'),
    clientes: await consulta('select * from customers order by id'),
  }
}

describe('eliminar un cliente', () => {
  it('borra la ficha y los datos personales de sus reservas; lo demás queda igual', async () => {
    const antes = await foto()
    expect(await eliminar(ANA)).toBe(2)
    const despues = await foto()

    expect(despues.reservas).toEqual(
      antes.reservas.map((fila) =>
        fila.customer_phone === TEL_ANA
          ? {
              ...fila,
              customer_name: 'Cliente eliminado',
              customer_phone: null,
              customer_address: null,
              notes: null,
              anonymized_at: expect.any(Date),
            }
          : fila
      )
    )
    expect(despues.items).toEqual(antes.items)
    expect(despues.clientes).toEqual(antes.clientes.filter((fila) => fila.id !== ANA))

    const deAna = despues.reservas.filter((fila) => fila.customer_name === 'Cliente eliminado')
    expect(JSON.stringify(deAna)).not.toMatch(/PRIVADO|54911/)
  })

  it('un cliente sin reservas también se elimina', async () => {
    await db.exec(`delete from orders where customer_phone = '${TEL_ANA}'`)
    expect(await eliminar(ANA)).toBe(0)
    expect((await foto()).clientes).toHaveLength(1)
  })

  it.each(['pending', 'confirmed', 'in_progress'])(
    'con una reserva en %s no borra nada y dice cuál es',
    async (estado) => {
      await reserva(12345, estado, TEL_ANA)
      await reserva(5, estado, TEL_ANA)
      const antes = await foto()
      await expect(eliminar(ANA)).rejects.toThrow('Tiene reservas en curso: #0005, #12345.')
      expect(await foto()).toEqual(antes)
    }
  )

  it('una reserva en curso archivada también lo frena', async () => {
    await reserva(5, 'pending', TEL_ANA)
    await db.exec('update orders set is_archived = true where order_number = 5')
    await expect(eliminar(ANA)).rejects.toThrow('#0005')
  })

  it('el que ya no existe da un error claro', async () => {
    await eliminar(ANA)
    await expect(eliminar(ANA)).rejects.toThrow('El cliente ya no existe')
    await expect(eliminar(INEXISTENTE)).rejects.toThrow('El cliente ya no existe')
    await expect(eliminar(null)).rejects.toThrow('El cliente ya no existe')
  })

  it('si vuelve a reservar, sus reservas anteriores no se le asocian', async () => {
    await eliminar(ANA)
    await db.exec(
      `insert into customers (id, phone, name) values ('${ANA}', '${TEL_ANA}', 'Ana de nuevo')`
    )
    expect(await eliminar(ANA)).toBe(0)
  })
})

describe('permisos', () => {
  it('anon no la puede llamar', async () => {
    await expect(eliminar(ANA, 'anon')).rejects.toThrow(/permission denied/)
  })

  it('con sesión pero sin ser administrador, tampoco', async () => {
    const antes = await foto()
    await expect(eliminar(ANA, 'authenticated')).rejects.toThrow('Solo un administrador')
    expect(await foto()).toEqual(antes)
  })

  it('ni el administrador borra la ficha directamente', async () => {
    const { affectedRows } = await como(db, 'admin', (tx) => tx.query('delete from customers'))
    expect(affectedRows).toBe(0)
  })
})

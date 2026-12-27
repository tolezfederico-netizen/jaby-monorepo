import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const ID = '00000000-0000-0000-0000-0000000000b1'
const ESTADOS = ['pending', 'confirmed', 'in_progress', 'completed', 'cancelled'] as const
type Estado = (typeof ESTADOS)[number]

const VALIDOS: Record<Estado, Estado[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
}

const PASOS = ESTADOS.flatMap((desde) =>
  ESTADOS.filter((hasta) => hasta !== desde).map((hasta) => ({
    desde,
    hasta,
    valido: VALIDOS[desde].includes(hasta),
  }))
)

const SIN_FECHAS = {
  confirmed_at: null,
  in_progress_at: null,
  completed_at: null,
  cancelled_at: null,
}

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
}, 60_000)

beforeEach(() => db.exec('delete from public.orders'))

afterAll(() => db?.close())

// El trigger solo mira los UPDATE: un alta puede arrancar en cualquier estado.
async function reservaEn(status: Estado, modality = 'pickup') {
  await db.query(
    `insert into public.orders (id, order_number, modality, customer_name, status)
     values ($1, 1, $2, 'Cliente', $3)`,
    [ID, modality, status]
  )
}

function actualizar(cambios: string, rol: Rol = 'admin') {
  return como(db, rol, (tx) =>
    tx.query(`update public.orders set ${cambios} where id = '${ID}' returning id`)
  )
}

async function leer() {
  const { rows } = await db.query<Record<string, unknown>>(
    `select status, confirmed_at, in_progress_at, completed_at, cancelled_at from public.orders`
  )
  return rows[0]
}

describe('pasos de una reserva', () => {
  it.each(PASOS.filter((paso) => paso.valido))(
    '$desde → $hasta: pasa y pone solo su fecha',
    async ({ desde, hasta }) => {
      await reservaEn(desde)
      await actualizar(`status = '${hasta}'`)
      expect(await leer()).toEqual({
        ...SIN_FECHAS,
        status: hasta,
        [`${hasta}_at`]: expect.any(Date),
      })
    }
  )

  it.each(PASOS.filter((paso) => !paso.valido))(
    '$desde → $hasta: se rechaza y no cambia nada',
    async ({ desde, hasta }) => {
      await reservaEn(desde)
      await expect(actualizar(`status = '${hasta}'`)).rejects.toThrow(/Paso de reserva inválido/)
      expect(await leer()).toEqual({ ...SIN_FECHAS, status: desde })
    }
  )

  it.each(['pickup', 'delivery'])('un %s completo guarda las tres fechas', async (modality) => {
    await reservaEn('pending', modality)
    for (const status of ['confirmed', 'in_progress', 'completed']) {
      await actualizar(`status = '${status}'`)
    }
    expect(await leer()).toEqual({
      status: 'completed',
      confirmed_at: expect.any(Date),
      in_progress_at: expect.any(Date),
      completed_at: expect.any(Date),
      cancelled_at: null,
    })
  })

  it.each(['pending_payment', 'cualquiera'])('no acepta el estado %s', async (status) => {
    await reservaEn('pending')
    await expect(actualizar(`status = '${status}'`)).rejects.toThrow()
  })

  it('la service_role tampoco se saltea pasos', async () => {
    await reservaEn('pending')
    await expect(actualizar(`status = 'completed'`, 'service_role')).rejects.toThrow(
      /Paso de reserva inválido/
    )
  })

  it.each(['anon', 'authenticated'] as const)('%s no cambia el estado', async (rol) => {
    await reservaEn('pending')
    if (rol === 'anon') {
      await expect(actualizar(`status = 'cancelled'`, rol)).rejects.toThrow(/permission denied/)
    } else {
      expect((await actualizar(`status = 'cancelled'`, rol)).rows).toEqual([])
    }
    expect((await leer()).status).toBe('pending')
  })
})

describe('fechas de los pasos', () => {
  it('el administrador no las puede mandar', async () => {
    await reservaEn('pending')
    await expect(actualizar(`status = 'confirmed', confirmed_at = now()`)).rejects.toThrow(
      /permission denied/
    )
  })

  it('la base pisa la fecha que mande la service_role', async () => {
    await reservaEn('pending')
    await actualizar(
      `status = 'confirmed', confirmed_at = '2000-01-01', completed_at = now()`,
      'service_role'
    )
    const reserva = await leer()
    expect((reserva.confirmed_at as Date).getFullYear()).toBeGreaterThan(2000)
    expect(reserva.completed_at).toBeNull()
  })

  it('archivar o repetir el estado no toca las fechas', async () => {
    await reservaEn('pending')
    await actualizar(`status = 'confirmed'`)
    const antes = await leer()
    await actualizar(`is_archived = true`)
    await actualizar(`confirmed_at = null`, 'service_role')
    await actualizar(`status = 'confirmed'`)
    expect(await leer()).toEqual(antes)
  })

  it('se puede archivar una reserva cancelada', async () => {
    await reservaEn('cancelled')
    const { rows } = await actualizar('is_archived = true')
    expect(rows).toHaveLength(1)
  })
})

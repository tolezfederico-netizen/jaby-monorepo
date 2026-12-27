import type { PGlite } from '@electric-sql/pglite'
import type { WeeklyScheduleType } from '@jaby/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  aplicarMigracion,
  cargarUsuarios,
  como,
  crearBase,
  SIEMPRE_ABIERTO,
  type Rol,
} from './base'
import { dateToMinutes, getScheduleError, isOpenAt } from '../shared/utils/schedule'

const MIGRACION = '20261227010000_schedules.sql'
const PRODUCTO = '00000000-0000-0000-0000-0000000000d1'
const AHORA = `(now() at time zone 'America/Argentina/Buenos_Aires')`

const franja = (open: string, close: string) => ({ open, close })
const CERRADO = JSON.stringify(Array(7).fill([]))
/** Abre un solo día, contado desde hoy (0 = hoy, -1 = ayer). Se arma en la base, con su reloj. */
const soloElDia = (dias: number, open: string, close: string) => `(
  select jsonb_agg(
    case when n = extract(isodow from ${AHORA} + interval '${dias} days')
      then jsonb_build_array(jsonb_build_object('open', '${open}', 'close', '${close}'))
      else '[]'::jsonb end
    order by n
  ) from generate_series(1, 7) as n
)`

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into categories (id, name, age_restriction)
      values ('00000000-0000-0000-0000-0000000000c1', 'Varios', 'none');
    insert into products (id, name, price, category_id)
      values ('${PRODUCTO}', 'Papas', 500, '00000000-0000-0000-0000-0000000000c1');
    insert into store_config (store_name, address, whatsapp_number)
      values ('Local', 'Calle 1', '5491100000000');
  `)
}, 60_000)

beforeEach(() =>
  db.exec(`
    delete from orders; delete from customers;
    update store_config set is_app_active = true, reopens_on = null, delivery_enabled = true,
      business_schedule = '${SIEMPRE_ABIERTO}', delivery_schedule = '${SIEMPRE_ABIERTO}';
  `)
)

afterAll(() => db?.close())

async function leer() {
  const { rows } = await db.query<{ activa: boolean; vuelve: string | null }>(
    'select is_app_active as activa, reopens_on::text as vuelve from store_config'
  )
  return rows[0]
}

describe('la migración', () => {
  it('conserva los horarios que había, iguales los siete días', async () => {
    const vieja = await crearBase({ pendientes: false })
    await vieja.exec(`
      insert into store_config (
        store_name, address, whatsapp_number, business_hours_open, business_hours_close,
        delivery_hours_open, delivery_hours_close
      ) values ('Local', 'Calle 1', '5491100000000', '06:00', '04:00', '22:00', '01:30')
    `)
    await aplicarMigracion(vieja, MIGRACION)
    const { rows } = await vieja.query(
      'select business_schedule as local, delivery_schedule as delivery, reopens_on from store_config'
    )
    expect(rows).toEqual([
      {
        local: Array(7).fill([franja('06:00', '04:00')]),
        delivery: Array(7).fill([franja('22:00', '01:30')]),
        reopens_on: null,
      },
    ])
    await vieja.close()
  }, 60_000)

  it('deja programada la tarea que reabre la tienda', async () => {
    const { rows } = await db.query(
      `select schedule, command from cron.job where jobname = 'reopen-paused-store'`
    )
    expect(rows).toEqual([
      { schedule: '* * * * *', command: 'select public.reopen_paused_store()' },
    ])
  })
})

describe('la base y la tienda deciden igual', () => {
  const HORARIOS: [string, WeeklyScheduleType][] = [
    ['siempre abierto', JSON.parse(SIEMPRE_ABIERTO)],
    ['siempre cerrado', JSON.parse(CERRADO)],
    ['24 horas desde las 9', Array(7).fill([franja('09:00', '09:00')])],
    [
      'variado',
      [
        [],
        [franja('09:00', '13:00'), franja('17:00', '20:30')],
        [franja('10:00', '14:00'), franja('20:00', '02:00')],
        [franja('00:00', '06:15')],
        [franja('20:00', '00:00')],
        [franja('08:00', '08:00')],
        [franja('22:00', '03:00')],
      ],
    ],
  ]

  // Una semana y un día cada 15 minutos, y el minuto anterior a cada uno
  it.each(HORARIOS)('abierto o cerrado: %s', async (_, horario) => {
    const { rows } = await db.query<{ at: string; abierto: boolean }>(
      `select to_char(at, 'YYYY-MM-DD HH24:MI') as at, public.is_open_at($1::jsonb, at) as abierto
       from generate_series(timestamp '2027-01-03', '2027-01-11', '15 minutes') as t (cuarto),
         lateral (values (cuarto), (cuarto - interval '1 minute')) as m (at)`,
      [JSON.stringify(horario)]
    )
    expect(rows).toHaveLength(1538)
    const distintos = rows.filter(({ at, abierto }) => {
      const [fecha, hora] = at.split(' ')
      const [h, m] = hora.split(':').map(Number)
      return isOpenAt(horario, dateToMinutes(fecha) + h * 60 + m) !== abierto
    })
    expect(distintos).toEqual([])
  })

  it.each([
    [[]],
    [[franja('09:00', '18:00')]],
    [[franja('20:00', '02:00')]],
    [[franja('09:00', '09:00')]],
    [[franja('09:00', '13:00'), franja('13:00', '02:00')]],
    [[franja('09:00', '')]],
    [[franja('9:00', '18:00')]],
    [[franja('09:00', '24:00')]],
    [[franja('20:00', '02:00'), franja('03:00', '05:00')]],
    [[franja('09:00', '13:00'), franja('12:59', '20:00')]],
    [[franja('09:00', '13:00'), franja('17:00', '17:00')]],
    [[franja('09:00', '10:00'), franja('11:00', '12:00'), franja('13:00', '14:00')]],
  ])('un día %j se puede guardar, o no', async (dia) => {
    const horario = [[], [], [], [], [], [], dia]
    const { rows } = await db.query<{ v: boolean }>(
      'select public.is_valid_schedule($1::jsonb) as v',
      [JSON.stringify(horario)]
    )
    expect(rows[0].v).toBe(getScheduleError(horario) === null)
  })

  it.each([
    'null',
    '{}',
    '[]',
    '[[],[],[],[],[],[]]',
    '[[],[],[],[],[],[],{}]',
    '[[],[],[],[],[],[],[1]]',
    '[[],[],[],[],[],[],[{"open":"09:00"}]]',
  ])('rechaza lo que no tiene la forma de un horario: %s', async (horario) => {
    for (const columna of ['business_schedule', 'delivery_schedule']) {
      await expect(
        db.query(`update store_config set ${columna} = $1::jsonb`, [horario])
      ).rejects.toMatchObject({ code: '23514' })
    }
  })
})

describe('create_order', () => {
  const reservar = (modality: 'pickup' | 'delivery') =>
    como(db, 'service_role', (tx) =>
      tx.query('select public.create_order($1::jsonb)', [
        JSON.stringify({
          modality,
          customer_name: 'Cliente',
          customer_phone: '5491123456789',
          customer_address: 'Calle 1',
          items: [{ product_id: PRODUCTO, product_name: 'x', quantity: 1 }],
        }),
      ])
    )

  it('usa el horario del día', async () => {
    await db.exec(`update store_config set business_schedule = ${soloElDia(1, '00:00', '00:00')}`)
    await expect(reservar('pickup')).rejects.toThrow(
      'El local no está tomando reservas en este momento'
    )
    await db.exec(`update store_config set business_schedule = ${soloElDia(0, '00:00', '00:00')}`)
    await reservar('pickup')
  })

  it('el delivery tiene su propio horario, sin afectar al retiro', async () => {
    await db.exec(`update store_config set delivery_schedule = '${CERRADO}'`)
    await expect(reservar('delivery')).rejects.toThrow(
      'El delivery no está disponible en este momento'
    )
    await reservar('pickup')
  })
})

describe('pausa con fecha de vuelta', () => {
  const pausar = (dias: number | null) =>
    db.exec(
      `update store_config set is_app_active = false,
       reopens_on = ${dias === null ? 'null' : `${AHORA}::date + ${dias}`}`
    )
  const correrTarea = () => db.exec('select public.reopen_paused_store()')

  it.each([0, -1, -20])('vuelve si el día es hoy o ya pasó (%i)', async (dias) => {
    await pausar(dias)
    await correrTarea()
    expect(await leer()).toEqual({ activa: true, vuelve: null })
  })

  it('no vuelve antes, ni si no tiene fecha', async () => {
    await pausar(1)
    await correrTarea()
    expect(await leer()).toEqual({ activa: false, vuelve: expect.any(String) })
    await pausar(null)
    await correrTarea()
    expect(await leer()).toEqual({ activa: false, vuelve: null })
  })

  it('ese día espera a que termine el turno que empezó el anterior', async () => {
    // El turno de ayer dura hasta las 23:59 de hoy
    await db.exec(`update store_config set business_schedule = ${soloElDia(-1, '23:59', '23:59')}`)
    await pausar(0)
    await correrTarea()
    expect((await leer()).activa).toBe(false)

    await db.exec(`update store_config set business_schedule = ${soloElDia(-1, '10:00', '23:59')}`)
    await correrTarea()
    expect((await leer()).activa).toBe(true)
  })

  it('una tienda activa no puede quedar con fecha', async () => {
    await expect(
      db.exec(`update store_config set reopens_on = '2027-01-15'`)
    ).rejects.toMatchObject({ code: '23514' })
  })
})

describe('permisos', () => {
  it('los horarios y la pausa los cambia solo un administrador', async () => {
    const guardar = (rol: Rol) =>
      como(db, rol, (tx) =>
        tx.query(
          `update store_config set business_schedule = $1::jsonb, is_app_active = false,
           reopens_on = '2027-01-15' returning id`,
          [CERRADO]
        )
      )
    for (const rol of ['anon', 'authenticated'] as const) {
      expect((await guardar(rol)).rows).toEqual([])
    }
    expect((await guardar('admin')).rows).toHaveLength(1)
  })

  it.each(['anon', 'authenticated', 'admin'] as const)(
    '%s no puede reabrir la tienda ni usar is_open_at',
    async (rol) => {
      for (const sql of [
        'select public.reopen_paused_store()',
        `select public.is_open_at('${CERRADO}', now()::timestamp)`,
      ]) {
        await expect(como(db, rol, (tx) => tx.query(sql))).rejects.toMatchObject({ code: '42501' })
      }
    }
  )
})

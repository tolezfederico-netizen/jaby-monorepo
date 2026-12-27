import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  buildEmailLines,
  buildNotice,
  escapeHtml,
} from '../supabase/functions/notify-new-order/message'
import { cargarUsuarios, como, crearBase, type Rol } from './base'

const URL_FUNCION = 'https://ejemplo.supabase.co/functions/v1/notify-new-order'
const OTRO_ADMIN = '00000000-0000-0000-0000-0000000000ae'
const SIN_PERMISO = ['anon', 'authenticated'] as const

let db: PGlite

beforeAll(async () => {
  db = await crearBase()
  await cargarUsuarios(db)
  await db.exec(`
    insert into auth.users (id) values ('${OTRO_ADMIN}');
    insert into admins (user_id) values ('${OTRO_ADMIN}');
  `)
}, 60_000)

// Con la función preparada y un dispositivo de otro administrador.
beforeEach(async () => {
  await db.exec(`
    delete from orders;
    delete from notification_devices;
    delete from notification_config;
    delete from net.pedidos;
    insert into notification_config (function_url, vapid_keys)
      values ('${URL_FUNCION}', '{"privateKey": "SECRETO"}');
  `)
  await db.query(altaDispositivo('otro', OTRO_ADMIN))
})

afterAll(() => db?.close())

function ejecutar<T>(rol: Rol, sql: string) {
  return como(db, rol, (tx) => tx.query<T>(sql))
}

function altaDispositivo(nombre: string, usuario?: string) {
  return `insert into notification_devices (${usuario ? 'user_id, ' : ''}endpoint, p256dh, auth, name)
    values (${usuario ? `'${usuario}', ` : ''}'https://push.example/${nombre}', 'p', 'a', '${nombre}')`
}

async function reserva(numero: number, { estado = 'pending', hace = '1 minute' } = {}) {
  await db.query(
    `insert into orders (order_number, status, modality, customer_name, created_at)
     values ($1, $2, 'pickup', 'PRIVADO', now() - $3::interval)`,
    [numero, estado, hace]
  )
}

/** Números de las reservas que se llevaría la función. */
async function tomar(rol: Rol = 'service_role') {
  const { rows } = await ejecutar<{ id: string }>(
    rol,
    'select public.claim_orders_to_notify() as id'
  )
  const { rows: numeros } = await db.query<{ n: number }>(
    'select order_number as n from orders where id = any($1) order by 1',
    [rows.map((fila) => fila.id)]
  )
  return numeros.map((fila) => fila.n)
}

/** Lo que corre pg_cron cada minuto. Devuelve las llamadas que hizo. */
async function pasarUnMinuto() {
  await db.exec('delete from net.pedidos; select public.notify_new_orders()')
  return (await db.query('select url, body from net.pedidos')).rows
}

describe('qué reservas se avisan', () => {
  it('las pendientes de la última hora, una sola vez', async () => {
    await reserva(1)
    await reserva(2, { hace: '59 minutes' })
    await reserva(3, { hace: '61 minutes' })
    await reserva(4, { estado: 'confirmed' })
    await reserva(5, { estado: 'cancelled' })
    await reserva(6)
    await db.exec('update orders set is_archived = true where order_number = 6')

    expect(await tomar()).toEqual([1, 2])
    expect(await tomar()).toEqual([])
    await reserva(7)
    expect(await tomar()).toEqual([7])
  })

  it('si el aviso no llegó, la vuelve a tomar pasados dos minutos', async () => {
    await reserva(1)
    await tomar()
    await db.exec(`update order_notifications set claimed_at = now() - interval '1 minute'`)
    expect(await tomar()).toEqual([])
    await db.exec(`update order_notifications set claimed_at = now() - interval '3 minutes'`)
    expect(await tomar()).toEqual([1])
    expect(await tomar()).toEqual([])
  })

  it('una ya avisada no se repite', async () => {
    await reserva(1)
    await tomar()
    await db.exec(`update order_notifications
      set claimed_at = now() - interval '10 minutes', sent_at = now()`)
    expect(await tomar()).toEqual([])
  })

  it('si la confirman antes del reintento, no se avisa', async () => {
    await reserva(1)
    await tomar()
    await db.exec(`
      update order_notifications set claimed_at = now() - interval '3 minutes';
      update orders set status = 'confirmed';
    `)
    expect(await tomar()).toEqual([])
  })

  it('avisar no toca la reserva, y se puede borrar después', async () => {
    await reserva(1)
    const antes = (await db.query('select * from orders')).rows
    await tomar()
    expect((await db.query('select * from orders')).rows).toEqual(antes)
    await db.exec('delete from orders')
    expect((await db.query('select * from order_notifications')).rows).toEqual([])
  })
})

describe('la llamada de cada minuto', () => {
  const LLAMADA = [{ url: URL_FUNCION, body: { action: 'notify' } }]

  it('llama a la función solo si hay algo que avisar', async () => {
    expect(await pasarUnMinuto()).toEqual([])
    await reserva(1)
    expect(await pasarUnMinuto()).toEqual(LLAMADA)
    await tomar()
    expect(await pasarUnMinuto()).toEqual([])
  })

  it('no llama si no hay a quién avisarle; con un email alcanza', async () => {
    await reserva(1)
    await db.exec('delete from notification_devices')
    expect(await pasarUnMinuto()).toEqual([])
    await db.exec(`update notification_config set email = 'local@example.com'`)
    expect(await pasarUnMinuto()).toEqual(LLAMADA)
  })

  it('no llama si la función nunca se preparó', async () => {
    await reserva(1)
    await db.exec('update notification_config set function_url = null')
    expect(await pasarUnMinuto()).toEqual([])
  })
})

describe('permisos', () => {
  it.each(SIN_PERMISO)('%s no ve ni toca nada', async (rol) => {
    for (const sql of [
      'select vapid_keys from notification_config',
      'select * from order_notifications',
      `insert into order_notifications (order_id) values ('${OTRO_ADMIN}')`,
    ]) {
      await expect(ejecutar(rol, sql)).rejects.toThrow(/permission denied/)
    }
  })

  it('anon tampoco llega al email ni a los dispositivos', async () => {
    for (const sql of [
      'select email from notification_config',
      'select * from notification_devices',
      altaDispositivo('intruso', OTRO_ADMIN),
    ]) {
      await expect(ejecutar('anon', sql)).rejects.toThrow(/permission denied/)
    }
  })

  it('con sesión pero sin ser administrador, no hay filas ni altas', async () => {
    const rol = 'authenticated'
    expect((await ejecutar(rol, 'select email from notification_config')).rows).toEqual([])
    expect((await ejecutar(rol, 'select * from notification_devices')).rows).toEqual([])
    const cambio = await ejecutar(rol, `update notification_config set email = 'x@example.com'`)
    expect(cambio.affectedRows).toBe(0)
    await expect(ejecutar(rol, altaDispositivo('intruso'))).rejects.toThrow(
      /row-level security|foreign key/
    )
  })

  it('el administrador cambia el email, pero no lee las claves ni la dirección', async () => {
    const cambiar = (email: string) =>
      ejecutar('admin', `update notification_config set email = ${email}`)
    expect((await cambiar(`'local@example.com'`)).affectedRows).toBe(1)
    expect((await ejecutar('admin', 'select email from notification_config')).rows).toEqual([
      { email: 'local@example.com' },
    ])
    expect((await cambiar('null')).affectedRows).toBe(1)
    await expect(cambiar(`'sin arroba'`)).rejects.toThrow(/check constraint/)

    for (const sql of [
      'select * from notification_config',
      'select vapid_keys from notification_config',
      'select function_url from notification_config',
      `update notification_config set function_url = 'https://otro.example'`,
      `update notification_config set vapid_keys = null`,
      'delete from notification_config',
      'select * from order_notifications',
    ]) {
      await expect(ejecutar('admin', sql)).rejects.toThrow(/permission denied/)
    }
  })

  it('cada administrador maneja solo sus dispositivos', async () => {
    const nombres = async () =>
      (await ejecutar('admin', 'select name from notification_devices')).rows
    expect(await nombres()).toEqual([])
    await ejecutar('admin', altaDispositivo('mío'))
    expect(await nombres()).toEqual([{ name: 'mío' }])
    await expect(ejecutar('admin', altaDispositivo('ajeno', OTRO_ADMIN))).rejects.toThrow(
      /row-level security/
    )
    expect((await ejecutar('admin', 'delete from notification_devices')).affectedRows).toBe(1)
    expect((await db.query('select name from notification_devices')).rows).toEqual([
      { name: 'otro' },
    ])
  })

  it('al sacarle el acceso a un administrador, se van sus dispositivos', async () => {
    await db.transaction(async (tx) => {
      await tx.query('delete from admins where user_id = $1', [OTRO_ADMIN])
      expect((await tx.query('select * from notification_devices')).rows).toEqual([])
      await tx.rollback()
    })
  })

  it.each(['anon', 'authenticated', 'admin'] as const)(
    '%s no puede llamar a las funciones del aviso',
    async (rol) => {
      for (const funcion of ['orders_to_notify', 'claim_orders_to_notify', 'notify_new_orders']) {
        await expect(ejecutar(rol, `select public.${funcion}()`)).rejects.toThrow(
          /permission denied/
        )
      }
    }
  )
})

describe('texto del aviso', () => {
  const retiro = { order_number: 88, total: 12500, modality: 'pickup', units: 3, paid: false }
  const delivery = {
    order_number: 12345,
    total: 1234567.5,
    modality: 'delivery',
    units: 1,
    paid: false,
  }

  it('una reserva: monto, número, cantidad y modalidad', () => {
    expect(buildNotice([retiro])).toEqual({
      title: 'Reserva nueva · $12.500',
      body: '#0088 · 3 productos · Retiro',
      url: '/orders?status=pending',
    })
    expect(buildNotice([delivery])).toMatchObject({
      title: 'Reserva nueva · $1.234.568',
      body: '#12345 · 1 producto · Delivery',
    })
  })

  it('varias van en un solo aviso, con la suma', () => {
    expect(buildNotice([retiro, { ...retiro, total: 500 }])).toMatchObject({
      title: '2 reservas nuevas',
      body: 'Suman $13.000',
    })
  })

  it('el email lleva un renglón por reserva', () => {
    expect(buildEmailLines([retiro, delivery])).toEqual([
      '$12.500 · #0088 · 3 productos · Retiro',
      '$1.234.568 · #12345 · 1 producto · Delivery',
      'Entrá al panel para ver el detalle y responder.',
    ])
  })

  it('aunque le lleguen, no muestra datos del cliente', () => {
    const conDatos = { ...retiro, customer_name: 'PRIVADO', customer_phone: 'PRIVADO' }
    const texto = JSON.stringify([buildNotice([conDatos]), buildEmailLines([conDatos])])
    expect(texto).not.toContain('PRIVADO')
  })

  it('escapa el HTML del email', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;'
    )
  })
})

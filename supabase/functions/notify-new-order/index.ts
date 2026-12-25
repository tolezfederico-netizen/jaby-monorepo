// Avisa al dueño cuando entra una reserva: notificación en sus dispositivos y, si cargó uno, email.
// La llama la base cada minuto si hay algo que avisar (notify_new_orders, tarea 3.1).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.109.0'
import {
  ApplicationServer,
  type ExportedVapidKeys,
  exportApplicationServerKey,
  exportVapidKeys,
  generateVapidKeys,
  importVapidKeys,
  PushMessageError,
  Urgency,
} from 'jsr:@negrel/webpush@0.5.0'
import { buildEmailLines, buildNotice, escapeHtml, type NewOrder, type Notice } from './message.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
// Opcionales: sin RESEND_API_KEY no hay email. RESEND_FROM necesita un dominio propio en Resend; el
// remitente de prueba solo le entrega al dueño de la cuenta.
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? ''
const RESEND_FROM = Deno.env.get('RESEND_FROM') ?? 'onboarding@resend.dev'

const TIMEOUT_MS = 6_000
/** Un celular apagado recibe el aviso si se prende dentro de este plazo. */
const TTL_SECONDS = 12 * 3600
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

interface Device {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** Corta con el código del error, sin datos. */
function check(where: string, error: { code?: string } | null) {
  if (error) throw new Error(`${where}: ${error.code ?? 'sin código'}`)
}

// ── Notificación ─────────────────────────────────────────────────────────────

/** Claves de este proyecto. La primera vez las crea; solo las lee service_role. */
async function getVapidKeys(db: SupabaseClient): Promise<CryptoKeyPair> {
  const read = async () => {
    const { data, error } = await db.from('notification_config').select('vapid_keys').single()
    check('notification_config', error)
    return data?.vapid_keys as ExportedVapidKeys | null
  }

  let keys = await read()
  if (!keys) {
    const created = await exportVapidKeys(await generateVapidKeys({ extractable: true }))
    // Con dos llamadas a la vez gana la primera; por eso se vuelve a leer
    const { error } = await db
      .from('notification_config')
      .update({ vapid_keys: created })
      .eq('singleton', true)
      .is('vapid_keys', null)
    check('notification_config', error)
    keys = await read()
  }
  if (!keys) throw new Error('notification_config: sin claves')
  return await importVapidKeys(keys)
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('sin respuesta a tiempo')), TIMEOUT_MS)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}

/** Devuelve a cuántos dispositivos se pudo mandar. Los que ya no existen se borran. */
async function push(db: SupabaseClient, devices: Device[], notice: Notice): Promise<number> {
  if (devices.length === 0) return 0

  const server = await ApplicationServer.new({
    contactInformation: SUPABASE_URL,
    vapidKeys: await getVapidKeys(db),
  })
  const message = JSON.stringify(notice)

  const results = await Promise.all(
    devices.map(async (device) => {
      try {
        const subscriber = server.subscribe({
          endpoint: device.endpoint,
          keys: { p256dh: device.p256dh, auth: device.auth },
        })
        await withTimeout(
          subscriber.pushTextMessage(message, { urgency: Urgency.High, ttl: TTL_SECONDS })
        )
        await db
          .from('notification_devices')
          .update({ last_sent_at: new Date().toISOString() })
          .eq('id', device.id)
        return true
      } catch (error) {
        const status = error instanceof PushMessageError ? error.response.status : null
        console.warn('[notify-new-order] No se pudo notificar', { device: device.id, status })
        // 404 y 410: se quitó el permiso o se borró el panel de ese dispositivo
        if (status === 404 || status === 410) {
          await db.from('notification_devices').delete().eq('id', device.id)
        }
        return false
      }
    })
  )
  return results.filter(Boolean).length
}

// ── Email ────────────────────────────────────────────────────────────────────

async function sendEmail(
  to: string,
  storeName: string,
  subject: string,
  lines: string[]
): Promise<boolean> {
  if (!RESEND_API_KEY) return false
  const sender = storeName.replace(/["<>\r\n]/g, '').trim()
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: sender ? `"${sender}" <${RESEND_FROM}>` : RESEND_FROM,
        to: [to],
        subject,
        html: lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('\n'),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) console.error('[notify-new-order] Resend', response.status)
    return response.ok
  } catch {
    console.error('[notify-new-order] Resend sin respuesta')
    return false
  }
}

async function getStoreName(db: SupabaseClient): Promise<string> {
  const { data } = await db.from('store_config').select('store_name').limit(1).maybeSingle()
  return data?.store_name ?? ''
}

// ── Acciones ─────────────────────────────────────────────────────────────────

/** Sin autenticación a propósito: solo avisa lo pendiente, una vez, y no devuelve datos. */
async function notify(db: SupabaseClient): Promise<Response> {
  const { data: ids, error: claimError } = await db.rpc('claim_orders_to_notify')
  check('claim_orders_to_notify', claimError)
  if (!ids?.length) return jsonResponse({ ok: true })

  // Solo las columnas del aviso: los datos del cliente ni se leen
  const [ordersRes, itemsRes, devicesRes, configRes] = await Promise.all([
    db
      .from('orders')
      .select('id, order_number, total, modality, payment_status')
      .in('id', ids)
      .order('order_number'),
    db.from('order_items').select('order_id, quantity').in('order_id', ids),
    db.from('notification_devices').select('id, endpoint, p256dh, auth'),
    db.from('notification_config').select('email').single(),
  ])
  check('orders', ordersRes.error)
  check('order_items', itemsRes.error)
  check('notification_devices', devicesRes.error)
  check('notification_config', configRes.error)

  const orders: NewOrder[] = (ordersRes.data ?? []).map((order) => ({
    order_number: order.order_number,
    total: Number(order.total),
    modality: order.modality,
    paid: order.payment_status === 'approved',
    units: (itemsRes.data ?? [])
      .filter((item) => item.order_id === order.id)
      .reduce((sum, item) => sum + item.quantity, 0),
  }))
  if (orders.length === 0) return jsonResponse({ ok: true })

  const notice = buildNotice(orders)
  const email = configRes.data?.email
  const [pushed, emailed] = await Promise.all([
    push(db, devicesRes.data ?? [], notice).catch((error) => {
      console.error('[notify-new-order]', error instanceof Error ? error.message : 'error')
      return 0
    }),
    email && RESEND_API_KEY
      ? sendEmail(email, await getStoreName(db), notice.title, buildEmailLines(orders))
      : false,
  ])

  // Alcanza con que llegue por un canal. Si no llegó por ninguno queda sin marcar, y la base vuelve a
  // intentarlo pasados dos minutos, durante una hora.
  if (pushed > 0 || emailed) {
    const { error } = await db
      .from('order_notifications')
      .update({ sent_at: new Date().toISOString() })
      .in('order_id', ids)
    check('order_notifications', error)
  }
  console.info('[notify-new-order]', { orders: orders.length, pushed, emailed })
  return jsonResponse({ ok: true })
}

/** Deja listo el proyecto y devuelve lo que el admin necesita para activar un dispositivo. */
async function prepare(db: SupabaseClient): Promise<Response> {
  const publicKey = await exportApplicationServerKey(await getVapidKeys(db))
  const { error } = await db
    .from('notification_config')
    .update({ function_url: `${SUPABASE_URL}/functions/v1/notify-new-order` })
    .eq('singleton', true)
  check('notification_config', error)
  return jsonResponse({ public_key: publicKey, email_available: RESEND_API_KEY !== '' })
}

async function testDevice(db: SupabaseClient, id: string, userId: string): Promise<Response> {
  const { data, error } = await db
    .from('notification_devices')
    .select('id, endpoint, p256dh, auth')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle()
  check('notification_devices', error)
  if (!data) return jsonResponse({ error: 'El dispositivo ya no está activado' }, 404)

  const pushed = await push(db, [data], {
    title: 'Aviso de prueba',
    body: 'Así te vamos a avisar cuando entre una reserva.',
    url: '/orders',
  })
  return pushed === 1
    ? jsonResponse({ ok: true })
    : jsonResponse({ error: 'No se pudo enviar el aviso' }, 502)
}

async function testEmail(db: SupabaseClient): Promise<Response> {
  const { data, error } = await db.from('notification_config').select('email').single()
  check('notification_config', error)
  if (!data?.email) return jsonResponse({ error: 'No hay un email cargado' }, 400)

  const sent = await sendEmail(data.email, await getStoreName(db), 'Aviso de prueba', [
    'Así te vamos a avisar cuando entre una reserva.',
  ])
  return sent
    ? jsonResponse({ ok: true })
    : jsonResponse({ error: 'No se pudo enviar el email' }, 502)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'Método no permitido' }, 405)

  let body: { action?: unknown; device_id?: unknown } | null
  try {
    body = await req.json()
  } catch {
    return jsonResponse({ error: 'El body debe ser JSON válido' }, 400)
  }

  const options = { auth: { persistSession: false, autoRefreshToken: false } }
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, options)

  try {
    if (body?.action === 'notify') return await notify(db)

    // El resto, solo administradores. La función va con verify_jwt = false: se controla acá.
    const authHeader = req.headers.get('Authorization') ?? ''
    if (!authHeader) return jsonResponse({ error: 'No autorizado' }, 401)
    const caller = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      ...options,
      global: { headers: { Authorization: authHeader } },
    })
    const { data: userData, error: userError } = await caller.auth.getUser()
    if (userError || !userData?.user) return jsonResponse({ error: 'No autorizado' }, 401)
    const { data: isAdmin, error: adminError } = await caller.rpc('is_admin')
    check('is_admin', adminError)
    if (isAdmin !== true) return jsonResponse({ error: 'No autorizado' }, 403)

    if (body?.action === 'prepare') return await prepare(db)
    if (body?.action === 'test_email') return await testEmail(db)
    if (
      body?.action === 'test_device' &&
      typeof body.device_id === 'string' &&
      UUID_REGEX.test(body.device_id)
    ) {
      return await testDevice(db, body.device_id, userData.user.id)
    }
    return jsonResponse({ error: 'Acción inválida' }, 400)
  } catch (error) {
    console.error('[notify-new-order]', error instanceof Error ? error.message : 'error')
    return jsonResponse({ error: 'No se pudo completar. Intentá de nuevo.' }, 500)
  }
})

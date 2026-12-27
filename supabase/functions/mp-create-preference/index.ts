// Abre el pago online de una reserva y devuelve la dirección de Mercado Pago (tarea 4.3).
// La llama la tienda con el id y el código de la reserva. Los importes salen de la base.
import { createClient } from 'npm:@supabase/supabase-js@2.109.0'
import { buildPreference } from './preference.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
// Los carga cada comercio. SITE_URL es la dirección de la tienda, con https.
const MP_ACCESS_TOKEN = Deno.env.get('MP_ACCESS_TOKEN') ?? ''
const SITE_URL = Deno.env.get('SITE_URL') ?? ''

const TIMEOUT_MS = 10_000
/** Con menos tiempo por delante no se llega a pagar. */
const MIN_TIME_LEFT_MS = 2 * 60_000
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

/** Los mensajes de error se le muestran al cliente. */
function reject(status: number, error: string): Response {
  return jsonResponse({ error }, status)
}

/** Corta con el código del error, sin datos. */
function check(where: string, error: { code?: string } | null) {
  if (error) throw new Error(`${where}: ${error.code ?? 'sin código'}`)
}

/** Crea la preferencia en Mercado Pago. */
async function createPreference(
  preference: Record<string, unknown>
): Promise<{ id: string; init_point: string }> {
  const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(preference),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    throw new Error(`Mercado Pago ${response.status}: ${body?.message ?? 'sin detalle'}`)
  }
  if (typeof body?.id !== 'string' || typeof body?.init_point !== 'string') {
    throw new Error('Mercado Pago: respuesta incompleta')
  }
  return body
}

async function handle(orderId: string, token: string): Promise<Response> {
  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const [orderRes, itemsRes, configRes] = await Promise.all([
    db
      .from('orders')
      .select(
        'id, public_token, status, modality, total, delivery_cost, created_at, payment_expires_at'
      )
      .eq('id', orderId)
      .eq('public_token', token)
      .maybeSingle(),
    db.from('order_items').select('id, product_name, quantity, unit_price').eq('order_id', orderId),
    db
      .from('store_config')
      .select('mercadopago_enabled, mercadopago_delivery_enabled')
      .limit(1)
      .maybeSingle(),
  ])
  check('orders', orderRes.error)
  check('order_items', itemsRes.error)
  check('store_config', configRes.error)

  const order = orderRes.data
  const config = configRes.data
  if (!order) return reject(404, 'No encontramos la reserva.')

  // pending_payment ya implica pago online, sin acreditar y con vencimiento (orders_payment_check)
  if (order.status !== 'pending_payment') {
    return reject(409, 'Esta reserva ya no espera un pago. Actualizá la página para ver cómo está.')
  }
  if (Date.parse(order.payment_expires_at) - Date.now() < MIN_TIME_LEFT_MS) {
    return reject(410, 'Se terminó el tiempo para pagar esta reserva. Hacela de nuevo.')
  }
  if (
    !config?.mercadopago_enabled ||
    (order.modality === 'delivery' && !config.mercadopago_delivery_enabled)
  ) {
    return reject(409, 'El pago online no está disponible en este momento.')
  }

  const preference = buildPreference(order, itemsRes.data ?? [], {
    site: SITE_URL,
    notification: `${SUPABASE_URL}/functions/v1/mp-webhook`,
  })
  if (!preference) {
    console.error('[mp-create-preference] La suma no da el total', { order: order.id })
    return reject(422, 'Esta reserva no se puede pagar online.')
  }

  const { id, init_point } = await createPreference(preference)

  // Es solo para rastrear: si no se guarda, se puede pagar igual
  const { error } = await db.from('orders').update({ mp_preference_id: id }).eq('id', order.id)
  if (error) console.warn('[mp-create-preference] No se guardó la preferencia', error.code)

  return jsonResponse({ payment_url: init_point })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return reject(405, 'Método no permitido')

  const body = await req.json().catch(() => null)
  const { order_id: orderId, token } = body ?? {}
  if (
    typeof orderId !== 'string' ||
    typeof token !== 'string' ||
    !UUID_REGEX.test(orderId) ||
    !UUID_REGEX.test(token)
  ) {
    return reject(400, 'El enlace de la reserva no es válido.')
  }

  try {
    if (!MP_ACCESS_TOKEN) throw new Error('falta MP_ACCESS_TOKEN')
    return await handle(orderId, token)
  } catch (error) {
    console.error('[mp-create-preference]', error instanceof Error ? error.message : 'error')
    return reject(502, 'No pudimos abrir el pago. Intentá de nuevo en un momento.')
  }
})

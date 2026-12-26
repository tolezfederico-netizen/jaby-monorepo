// Recibe los avisos de pago de Mercado Pago (tarea 4.3). El aviso solo dice qué pago mirar: el estado y
// el monto salen de consultarlo, y la reserva la da por pagada register_payment, en la base.
//
// Con 200, Mercado Pago no vuelve a avisar. Con error, reintenta a los 15 minutos y después más
// espaciado: va para todo lo que puede salir bien más tarde.
import { createClient } from 'npm:@supabase/supabase-js@2.109.0'
import { isValidSignature } from './signature.ts'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const MP_ACCESS_TOKEN = Deno.env.get('MP_ACCESS_TOKEN') ?? ''
const MP_WEBHOOK_SECRET = Deno.env.get('MP_WEBHOOK_SECRET') ?? ''

/** Mercado Pago espera hasta 22 segundos. */
const TIMEOUT_MS = 10_000
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Plata que entró y el dueño tiene que resolver (vista payments_to_review). */
const TO_REVIEW = ['late', 'extra', 'amount_mismatch']

function reply(status: number): Response {
  return new Response(null, { status })
}

async function getPayment(id: string): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.mercadopago.com/v1/payments/${id}`, {
    headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`Mercado Pago respondió ${response.status}`)
  const payment = await response.json()
  if (String(payment?.id) !== id) throw new Error('Mercado Pago devolvió otro pago')
  return payment
}

async function registerPayment(paymentId: string): Promise<void> {
  const payment = await getPayment(paymentId)
  const orderId = payment.external_reference

  // La cuenta del comercio también puede cobrar por fuera de la tienda
  if (typeof orderId !== 'string' || !UUID_REGEX.test(orderId)) {
    console.info('[mp-webhook] El pago no es de una reserva', { payment: paymentId })
    return
  }

  const amount = Number(payment.transaction_amount ?? NaN)
  if (typeof payment.status !== 'string' || !Number.isFinite(amount)) {
    throw new Error('Mercado Pago devolvió un pago incompleto')
  }
  if (payment.currency_id !== 'ARS') {
    console.error('[mp-webhook] El pago no está en pesos', { payment: paymentId, order: orderId })
    return
  }

  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: outcome, error } = await db.rpc('register_payment', {
    p_order_id: orderId,
    p_payment_id: paymentId,
    p_status: payment.status,
    p_amount: amount,
    p_detail: typeof payment.status_detail === 'string' ? payment.status_detail : null,
  })
  if (error) throw new Error(`register_payment: ${error.code ?? 'sin código'}`)

  const log = TO_REVIEW.includes(outcome) ? console.warn : console.info
  log('[mp-webhook]', { payment: paymentId, order: orderId, status: payment.status, outcome })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405)

  // Los avisos en el formato viejo (?topic=…&id=…) y los de otros temas no se usan
  const params = new URL(req.url).searchParams
  const paymentId = params.get('data.id') ?? ''
  if (params.get('type') !== 'payment' || !/^\d+$/.test(paymentId)) return reply(200)

  if (!MP_ACCESS_TOKEN || !MP_WEBHOOK_SECRET) {
    console.error('[mp-webhook] Falta MP_ACCESS_TOKEN o MP_WEBHOOK_SECRET')
    return reply(500)
  }

  const isValid = await isValidSignature(
    MP_WEBHOOK_SECRET,
    req.headers.get('x-signature'),
    req.headers.get('x-request-id'),
    paymentId
  )
  if (!isValid) {
    console.warn('[mp-webhook] Firma inválida', { payment: paymentId })
    return reply(401)
  }

  try {
    await registerPayment(paymentId)
    return reply(200)
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'error'
    console.error('[mp-webhook]', { payment: paymentId, reason })
    return reply(500)
  }
})

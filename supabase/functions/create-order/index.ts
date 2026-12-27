import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import { z } from 'https://esm.sh/zod@3.23.0'
import { normalizePhone } from './phone.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

// Límites del pedido: mantener sincronizados con shared/schemas/order.ts
const MAX_ITEM_QUANTITY = 99
const MAX_ORDER_ITEMS = 50

const OrderItemPayloadSchema = z.object({
  product_id: z.string().uuid(),
  product_name: z.string().min(1).max(200),
  quantity: z.number().int().positive().max(MAX_ITEM_QUANTITY),
  unit_price: z.number().nonnegative(),
  subtotal: z.number().nonnegative(),
})

const OrderPayloadSchema = z
  .object({
    modality: z.enum(['pickup', 'delivery']),
    customer_name: z.string().trim().min(1).max(100, 'El nombre es demasiado largo'),
    customer_phone: z
      .string()
      .max(30, 'El número de WhatsApp no es válido')
      // Se guarda siempre como 549 + área + número, se haya mandado como se haya mandado
      .transform((raw, ctx) => {
        const phone = normalizePhone(raw)
        if (phone) return phone
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Revisá el WhatsApp: código de área sin 0 y número sin 15 (ej: 11 y 23456789).',
        })
        return z.NEVER
      }),
    customer_address: z.string().trim().max(200, 'La dirección es demasiado larga').optional(),
    notes: z.string().trim().max(300, 'Las notas son demasiado largas').optional(),
    items: z.array(OrderItemPayloadSchema).min(1).max(MAX_ORDER_ITEMS),
    total: z.number().nonnegative(),
    delivery_cost: z.number().nonnegative().optional(),
    marketing_consent: z.boolean().optional(),
    // Lo exige create_order si puede haber alcohol; no se guarda
    is_adult: z.boolean().optional(),
    // Opcional: una tienda publicada antes de la tarea 2.3 no la manda
    attempt_key: z.string().uuid().optional(),
    // Sin este campo, se paga al retirar o al recibir
    payment_method: z.enum(['on_site', 'mercadopago']).optional(),
  })
  .refine((order) => order.modality !== 'delivery' || !!order.customer_address, {
    message: 'La dirección es obligatoria para el delivery',
    path: ['customer_address'],
  })
  .refine((order) => order.modality !== 'delivery' || /\d/.test(order.customer_address ?? ''), {
    message: 'Ingresá la dirección con la altura (ej: Av. Corrientes 1234)',
    path: ['customer_address'],
  })

function badRequest(error: string) {
  return new Response(JSON.stringify({ error }), {
    status: 400,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    )

    const body = await req.json()
    const parsed = OrderPayloadSchema.safeParse(body)

    if (!parsed.success) {
      return new Response(
        JSON.stringify({
          error: parsed.error.issues[0]?.message ?? 'Payload inválido',
          details: parsed.error.flatten(),
        }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // La base valida (local abierto, productos, delivery, mínimo, límite por teléfono), pone los
    // precios y guarda todo en una transacción. Con una clave de intento repetida, devuelve la reserva
    // que ya había creado.
    const { data: order, error: orderError } = await supabase.rpc('create_order', {
      p_order: parsed.data,
    })

    if (orderError) {
      // P0001: rechazo de create_order, con un mensaje para el cliente
      if (orderError.code === 'P0001') return badRequest(orderError.message)
      throw new Error(`create_order: ${orderError.code} ${orderError.message}`)
    }

    return new Response(JSON.stringify(order), {
      status: 201,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    return new Response(
      JSON.stringify({ error: 'No se pudo registrar la reserva. Intentá de nuevo.' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})

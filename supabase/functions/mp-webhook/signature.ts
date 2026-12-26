// Firma de los avisos de Mercado Pago. La prueba pruebas-sql/mercadopago.test.ts.

/** "ts=1704908010,v1=618c85…" → sus dos valores, o null si falta alguno o no tiene esa forma. */
function parseSignature(header: string): { ts: string; v1: string } | null {
  const values = Object.fromEntries(
    header.split(',').map((part) => part.split('=').map((text) => text.trim()))
  )
  const { ts, v1 } = values
  return /^\d+$/.test(ts ?? '') && /^[0-9a-f]{64}$/i.test(v1 ?? '') ? { ts, v1 } : null
}

/** ¿Lo mandó Mercado Pago? Sin clave cargada, siempre es que no. */
export async function isValidSignature(
  secret: string,
  signatureHeader: string | null,
  requestId: string | null,
  dataId: string
): Promise<boolean> {
  const signature = parseSignature(signatureHeader ?? '')
  if (!secret || !signature) return false

  // Lo que no viene en el aviso no entra en el texto firmado
  const requestPart = requestId ? `request-id:${requestId};` : ''
  const signedText = `id:${dataId};${requestPart}ts:${signature.ts};`

  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  )
  const v1Bytes = Uint8Array.from(signature.v1.match(/../g)!, (hex) => parseInt(hex, 16))
  return crypto.subtle.verify('HMAC', key, v1Bytes, encoder.encode(signedText))
}

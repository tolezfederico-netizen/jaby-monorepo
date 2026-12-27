// Vista previa al compartir. Cloudflare Pages ejecuta este archivo delante de la tienda: WhatsApp
// no corre JavaScript, así que las meta de cada dirección se escriben en el HTML acá, con los datos
// del comercio leídos de Supabase. Usa VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY del proyecto de
// Pages (ve lo mismo que la tienda sin sesión). Ante cualquier falla se sirve la tienda sin cambios.
// Vercel no lo ejecuta.

const PRODUCT_PATH = /^\/producto\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i

async function query(env, path) {
  const response = await fetch(`${env.VITE_SUPABASE_URL}/rest/v1/${path}`, {
    headers: { apikey: env.VITE_SUPABASE_ANON_KEY },
    signal: AbortSignal.timeout(2500),
    cf: { cacheTtl: 300, cacheEverything: true },
  })
  if (!response.ok) throw new Error(`Supabase ${response.status}`)
  return response.json()
}

function shorten(text, max = 160) {
  const clean = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return clean.length <= max ? clean : `${clean.slice(0, max - 1).trimEnd()}…`
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function webImage(url) {
  return typeof url === 'string' && url.startsWith('https://') ? url : null
}

async function getMeta(env, pathname) {
  const [store] = await query(
    env,
    'store_config?select=store_name,logo_url,address,neighborhood,delivery_enabled,show_prices&limit=1'
  )
  if (!store) return null

  const address = [store.address, store.neighborhood].filter(Boolean).join(', ')
  const meta = {
    storeName: store.store_name,
    title: store.store_name,
    description: shorten(
      `Reservá online en ${store.store_name} y retirá en el local${address ? ` (${address})` : ''}${
        store.delivery_enabled ? ', o recibilo en tu domicilio' : ''
      }.`
    ),
    image: webImage(store.logo_url),
    largeImage: false,
    index: !pathname.startsWith('/pedido/'),
  }

  const productId = PRODUCT_PATH.exec(pathname)?.[1]
  if (!productId) return meta

  const [product] = await query(
    env,
    `products?select=name,description,price,image_url&id=eq.${productId}&deleted_at=is.null`
  )
  if (!product) return { ...meta, index: false }

  const price =
    store.show_prices && product.price != null
      ? `$${Number(product.price).toLocaleString('es-AR')}`
      : null
  const image = webImage(product.image_url)

  return {
    ...meta,
    title: `${product.name} | ${store.store_name}`,
    description:
      shorten([price, product.description].filter(Boolean).join(' · ')) || meta.description,
    image: image ?? meta.image,
    largeImage: Boolean(image),
  }
}

function metaTags(meta, url) {
  const tags = [
    ['name', 'description', meta.description],
    ['property', 'og:type', 'website'],
    ['property', 'og:locale', 'es_AR'],
    ['property', 'og:site_name', meta.storeName],
    ['property', 'og:title', meta.title],
    ['property', 'og:description', meta.description],
    ['property', 'og:url', url],
    ['name', 'twitter:card', meta.largeImage ? 'summary_large_image' : 'summary'],
  ]
  if (meta.image) tags.push(['property', 'og:image', meta.image])
  if (!meta.index) tags.push(['name', 'robots', 'noindex'])

  return tags
    .map(([attribute, key, value]) => `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`)
    .join('')
}

export default {
  async fetch(request, env) {
    if (request.method !== 'GET') return env.ASSETS.fetch(request)

    // Sin las cabeceras condicionales: con un 304 no habría HTML donde escribir las meta
    const headers = new Headers(request.headers)
    headers.delete('If-None-Match')
    headers.delete('If-Modified-Since')
    const response = await env.ASSETS.fetch(new Request(request, { headers }))

    if (!response.headers.get('Content-Type')?.includes('text/html')) return response

    try {
      const url = new URL(request.url)
      const meta = await getMeta(env, url.pathname.replace(/\/+$/, '') || '/')
      if (!meta) return response

      // Sin la parte de ?: el código de seguimiento de una reserva no viaja en la vista previa
      const address = url.origin + url.pathname
      const result = new Response(response.body, response)
      result.headers.delete('ETag')

      return new HTMLRewriter()
        .on('title', {
          element: (element) => {
            element.setInnerContent(meta.title)
          },
        })
        .on('head', {
          element: (element) => {
            element.append(metaTags(meta, address), { html: true })
          },
        })
        .transform(result)
    } catch {
      return response
    }
  },
}

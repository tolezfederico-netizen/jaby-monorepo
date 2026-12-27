import { afterEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error sin tipos: es el archivo que ejecuta Cloudflare Pages
import worker from '../../public/_worker.js'

const PRODUCT_ID = '11111111-2222-3333-4444-555555555555'

const store = {
  store_name: 'Almacén "La Esquina"',
  logo_url: 'https://x.supabase.co/logo.png',
  address: 'Calle 1',
  neighborhood: 'Centro',
  delivery_enabled: true,
  show_prices: true,
}

const product = {
  name: 'Yerba <1kg>',
  description: 'Con palo',
  price: 3500,
  image_url: 'https://x.supabase.co/yerba.webp',
}

// Lo mínimo de HTMLRewriter (no existe en Node): junta lo que el worker escribiría
class FakeRewriter {
  private handlers: Record<string, (element: unknown) => void> = {}
  on(selector: string, handler: { element: (element: unknown) => void }) {
    this.handlers[selector] = handler.element
    return this
  }
  transform(response: Response) {
    let title = ''
    let head = ''
    this.handlers.title({ setInnerContent: (text: string) => (title = text) })
    this.handlers.head({ append: (html: string) => (head += html) })
    return new Response(`${title}\n${head}`, response)
  }
}

async function visit(path: string, data: { products?: unknown[]; fails?: boolean } = {}) {
  vi.stubGlobal('HTMLRewriter', FakeRewriter)
  vi.stubGlobal('fetch', async (url: string) => {
    if (data.fails) throw new Error('sin conexión')
    const rows = url.includes('/store_config') ? [store] : (data.products ?? [product])
    return Response.json(rows)
  })
  const env = {
    ASSETS: {
      fetch: async () => new Response('original', { headers: { 'Content-Type': 'text/html' } }),
    },
  }
  const response: Response = await worker.fetch(new Request(`https://tienda.test${path}`), env)
  return response.text()
}

afterEach(() => vi.unstubAllGlobals())

describe('vista previa al compartir', () => {
  it('usa el nombre y el logo del comercio en el inicio', async () => {
    const html = await visit('/')
    expect(html).toContain('og:title" content="Almacén &quot;La Esquina&quot;"')
    expect(html).toContain('og:image" content="https://x.supabase.co/logo.png"')
    expect(html).not.toContain('noindex')
  })

  it('muestra foto, precio y descripción de un producto, escapados', async () => {
    const html = await visit(`/producto/${PRODUCT_ID}`)
    expect(html).toContain('og:title" content="Yerba &lt;1kg&gt; | ')
    expect(html).toContain('content="$3.500 · Con palo"')
    expect(html).toContain('og:image" content="https://x.supabase.co/yerba.webp"')
  })

  it('un producto que no está no se indexa', async () => {
    const html = await visit(`/producto/${PRODUCT_ID}`, { products: [] })
    expect(html).toContain('noindex')
  })

  it('el código de seguimiento no viaja en las meta', async () => {
    const html = await visit('/pedido/abc?t=secreto')
    expect(html).toContain('noindex')
    expect(html).not.toContain('secreto')
  })

  it('si la base falla, sirve la tienda sin cambios', async () => {
    expect(await visit('/', { fails: true })).toBe('original')
  })
})

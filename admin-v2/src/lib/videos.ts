import { detectProvider } from '@jaby/shared'
import type { MediaProvider } from '@jaby/shared'
import type { Review } from './settings'

export const MAX_VIDEOS = 10

export const getProviderName = (provider: MediaProvider) =>
  provider === 'tiktok' ? 'TikTok' : 'Instagram'

/** Sin parámetros de seguimiento (?_r=1&fbclid=..., ?igsh=...). */
export function cleanVideoUrl(url: string): string {
  try {
    const parsed = new URL(url.trim())
    parsed.search = ''
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return url.trim()
  }
}

/** "tiktok.com/@tienda/video/1", para mostrar. */
export function shortVideoUrl(url: string): string {
  try {
    const { hostname, pathname } = new URL(url)
    return (hostname.replace(/^www\./, '') + pathname).replace(/\/$/, '')
  } catch {
    return url
  }
}

export interface VideoDraft {
  url: string
  provider: MediaProvider
  is_active: boolean
}

/** Lo que se guarda, o qué lo frena. `id` es el que se está editando: no cuenta para el tope. */
export function reviewVideo(
  text: string,
  isActive: boolean,
  list: readonly { id: string; provider: MediaProvider }[],
  id?: string
): Review<VideoDraft> {
  const fail = (message: string) => ({ failure: { message, field: 'url' } })
  if (!text.trim()) return fail('Falta el enlace del video.')
  const provider = detectProvider(text.trim())
  if (!provider) return fail('El enlace tiene que ser de TikTok o de Instagram.')
  const others = list.filter((item) => item.id !== id && item.provider === provider)
  if (others.length >= MAX_VIDEOS) {
    return fail(`Ya hay ${MAX_VIDEOS} videos de ${getProviderName(provider)}.`)
  }
  return { changes: { url: cleanVideoUrl(text), provider, is_active: isActive } }
}

/**
 * Sube uno un lugar. Devuelve los que hay que guardar, numerados desde 0: intercambiar los números no
 * alcanza si dos quedaron con el mismo.
 */
export function moveUp(
  list: readonly { id: string; order: number }[],
  index: number
): { id: string; order: number }[] {
  if (index <= 0 || index >= list.length) return []
  const next = [...list]
  ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
  return next.flatMap((item, order) => (item.order === order ? [] : [{ id: item.id, order }]))
}

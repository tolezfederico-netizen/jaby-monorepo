import { describe, expect, it } from 'vitest'
import { cleanVideoUrl, MAX_VIDEOS, moveUp, reviewVideo } from './videos'

const TIKTOK = 'https://www.tiktok.com/@tienda/video/7301234567890123456'
const full = Array.from({ length: MAX_VIDEOS }, (_, i) => ({
  id: String(i),
  provider: 'tiktok' as const,
}))

describe('cleanVideoUrl', () => {
  it('saca los parámetros de seguimiento', () => {
    expect(cleanVideoUrl(` ${TIKTOK}?_r=1&fbclid=x#a `)).toBe(TIKTOK)
  })
})

describe('reviewVideo', () => {
  it('reconoce de dónde es', () => {
    expect(reviewVideo(TIKTOK, true, [])).toEqual({
      changes: { url: TIKTOK, provider: 'tiktok', is_active: true },
    })
  })

  it('rechaza un enlace vacío o de otro sitio', () => {
    expect(reviewVideo(' ', true, [])).toHaveProperty('failure')
    expect(reviewVideo('https://youtube.com/watch?v=1', true, [])).toHaveProperty('failure')
  })

  it('respeta el tope, sin contar el que se edita', () => {
    expect(reviewVideo(TIKTOK, true, full)).toHaveProperty('failure')
    expect(reviewVideo(TIKTOK, true, full, '0')).toHaveProperty('changes')
  })
})

describe('moveUp', () => {
  const list = [
    { id: 'a', order: 0 },
    { id: 'b', order: 1 },
    { id: 'c', order: 2 },
  ]

  it('intercambia con el de arriba', () => {
    expect(moveUp(list, 2)).toEqual([
      { id: 'c', order: 1 },
      { id: 'b', order: 2 },
    ])
  })

  it('ordena aunque dos tengan el mismo número', () => {
    const repeated = [
      { id: 'a', order: 1 },
      { id: 'b', order: 1 },
    ]
    expect(moveUp(repeated, 1)).toEqual([{ id: 'b', order: 0 }])
  })

  it('el primero no sube', () => {
    expect(moveUp(list, 0)).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import { decodePublicKey, getDeviceName } from './notifications'

const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0'

describe('getDeviceName', () => {
  it.each([
    [`Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36`, 'Chrome en Android'],
    [
      `Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 SamsungBrowser/27.0 Chrome/125.0 Mobile Safari/537.36`,
      'Samsung Internet en Android',
    ],
    [`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`, 'Chrome en Windows'],
    [
      `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36 Edg/140.0`,
      'Edge en Windows',
    ],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 'Firefox en Linux'],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.0 Safari/605.1.15',
      'Safari en Mac',
    ],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', 'iPhone'],
    ['otra cosa', 'Dispositivo'],
  ])('%s', (userAgent, name) => {
    expect(getDeviceName(userAgent)).toBe(name)
  })

  it('el iPad se presenta como Mac, con pantalla táctil', () => {
    expect(getDeviceName('Mozilla/5.0 (Macintosh) Version/18.0 Safari/605.1.15', true)).toBe('iPad')
  })
})

describe('decodePublicKey', () => {
  it('entiende base64url', () => {
    expect([...decodePublicKey('-_-_AA')]).toEqual([251, 255, 191, 0])
  })
})

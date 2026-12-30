import { supabase } from './supabase'

// Aviso de reserva nueva en este dispositivo: permiso, suscripción del navegador y su fila en
// notification_devices. Lo manda la Edge Function notify-new-order y lo muestra public/sw.js.

export type NotificationSupport = 'ok' | 'needs_install' | 'unsupported'

/** Recuerda que acá se activaron, para poder decir si dejan de llegar. */
const ACTIVATED_KEY = 'admin-notifications-activated'

function readActivated(): boolean {
  try {
    return localStorage.getItem(ACTIVATED_KEY) === '1'
  } catch {
    return false
  }
}

function writeActivated(activated: boolean) {
  try {
    if (activated) localStorage.setItem(ACTIVATED_KEY, '1')
    else localStorage.removeItem(ACTIVATED_KEY)
  } catch {
    // Sin almacenamiento disponible: el aviso funciona igual, solo no se controla si se corta
  }
}

/** En iPhone y iPad las notificaciones existen recién con el panel en la pantalla de inicio. */
export function getNotificationSupport(): NotificationSupport {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
    return 'ok'
  }
  // El iPad se presenta como Mac: se distingue porque tiene pantalla táctil
  const isIOS =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
  const isInstalled = window.matchMedia('(display-mode: standalone)').matches
  return isIOS && !isInstalled ? 'needs_install' : 'unsupported'
}

/** "Chrome en Android", para reconocerlo en la lista. */
export function getDeviceName(userAgent: string, isTouch = false): string {
  const has = (pattern: RegExp) => pattern.test(userAgent)
  if (has(/iPhone/)) return 'iPhone'
  if (has(/iPad/) || (has(/Macintosh/) && isTouch)) return 'iPad'

  const system = has(/Android/)
    ? 'Android'
    : has(/Windows/)
      ? 'Windows'
      : has(/Macintosh/)
        ? 'Mac'
        : has(/Linux|CrOS/)
          ? 'Linux'
          : ''
  const browser = has(/Edg/)
    ? 'Edge'
    : has(/OPR|Opera/)
      ? 'Opera'
      : has(/SamsungBrowser/)
        ? 'Samsung Internet'
        : has(/Firefox/)
          ? 'Firefox'
          : has(/Chrome/)
            ? 'Chrome'
            : has(/Safari/)
              ? 'Safari'
              : ''
  return browser && system ? `${browser} en ${system}` : browser || system || 'Dispositivo'
}

/** La clave pública llega en base64url y el navegador la pide en bytes. */
export function decodePublicKey(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/')
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
}

async function getSubscription(): Promise<PushSubscription | null> {
  if (getNotificationSupport() !== 'ok') return null
  const registration = await navigator.serviceWorker.getRegistration('/')
  return (await registration?.pushManager.getSubscription()) ?? null
}

/** Dirección de avisos de este navegador, o null si no está activado. */
export async function getCurrentEndpoint(): Promise<string | null> {
  return (await getSubscription())?.endpoint ?? null
}

/**
 * Pide el permiso y activa este dispositivo. Llamarla directo desde el click: iPhone no muestra el
 * permiso si antes se espera otra cosa. Devuelve un mensaje para mostrar, o null si salió bien.
 */
export async function activateThisDevice(publicKey: string): Promise<string | null> {
  const permission = await Notification.requestPermission()
  if (permission === 'denied') {
    return 'Las notificaciones están bloqueadas para el panel. Permitilas desde los ajustes del navegador o del celular y probá de nuevo.'
  }
  if (permission !== 'granted') return 'Falta permitir las notificaciones para activar el aviso.'

  let subscription: PushSubscription | null = null
  try {
    await navigator.serviceWorker.register('/sw.js')
    const registration = await navigator.serviceWorker.ready
    // Siempre una suscripción nueva: la anterior puede ser de otra cuenta o de otra clave
    await (await registration.pushManager.getSubscription())?.unsubscribe()
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodePublicKey(publicKey),
    })
    const { keys } = subscription.toJSON()
    const { error } = await supabase.from('notification_devices').insert({
      endpoint: subscription.endpoint,
      p256dh: keys?.p256dh ?? '',
      auth: keys?.auth ?? '',
      name: getDeviceName(navigator.userAgent, navigator.maxTouchPoints > 1),
    })
    if (error) throw new Error(error.message)
  } catch (error) {
    console.error('[admin] No se pudo activar el aviso:', error)
    await subscription?.unsubscribe().catch(() => {})
    return 'No se pudo activar el aviso en este dispositivo. Probá de nuevo.'
  }
  writeActivated(true)
  return null
}

/** Apaga el aviso acá. No falla: lo que no se pueda borrar lo limpia el próximo envío. */
export async function deactivateThisDevice(): Promise<void> {
  forgetActivation()
  try {
    const subscription = await getSubscription()
    if (!subscription) return
    await subscription.unsubscribe()
    await supabase.from('notification_devices').delete().eq('endpoint', subscription.endpoint)
  } catch (error) {
    console.error('[admin] No se pudo apagar el aviso:', error)
  }
}

export function forgetActivation() {
  writeActivated(false)
}

/** true si acá se habían activado y ya no llegan: se quitó el permiso o se borró el dispositivo. */
export async function areNotificationsBroken(): Promise<boolean> {
  if (!readActivated()) return false
  const endpoint = await getCurrentEndpoint()
  if (!endpoint || Notification.permission !== 'granted') return true
  const { count, error } = await supabase
    .from('notification_devices')
    .select('id', { count: 'exact', head: true })
    .eq('endpoint', endpoint)
  // Con un error de conexión no se sabe: mejor no alarmar
  return !error && count === 0
}

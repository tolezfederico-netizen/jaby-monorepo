// Muestra el aviso de reserva nueva que manda la Edge Function notify-new-order. No guarda nada en
// caché: el panel se carga siempre desde la red.

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('push', (event) => {
  let notice = {}
  try {
    notice = event.data.json() ?? {}
  } catch {
    // Sin datos legibles igual hay que mostrar algo: el navegador lo exige
  }
  event.waitUntil(
    self.registration.showNotification(notice.title || 'Reserva nueva', {
      body: notice.body || 'Entrá al panel para verla.',
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      data: { url: notice.url || '/orders' },
    })
  )
})

// Abre siempre una ventana: navegar la que ya está abierta podría pisar cambios sin guardar
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(event.notification.data.url))
})

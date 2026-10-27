import styles from './Esperas.module.css'

// El producto salta desde el botón "Agregar" hasta el carrito visible y desaparece.
// Llamarla solo cuando el producto se agregó de verdad. Con "reducir movimiento" no hace nada.
export function lanzarAlCarrito(source: HTMLElement, imageUrl?: string | null) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

  const from = source.getBoundingClientRect()

  // El carrito puede aparecer recién después de agregar (barra fija en mobile): esperar un cuadro
  requestAnimationFrame(() => {
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target]'))
      .map((element) => element.getBoundingClientRect())
      .find((rect) => rect.width > 0 && rect.height > 0)

    const startX = from.left + from.width / 2
    const startY = from.top + from.height / 2
    const endX = target ? target.left + target.width / 2 : window.innerWidth / 2
    const endY = target ? target.top + target.height / 2 : window.innerHeight - 32

    const flyer = document.createElement('div')
    flyer.className = imageUrl ? styles.flyer : `${styles.flyer} ${styles.flyerCoin}`
    flyer.setAttribute('aria-hidden', 'true')
    if (imageUrl) {
      const image = document.createElement('img')
      image.src = imageUrl
      image.alt = ''
      flyer.appendChild(image)
    }
    document.body.appendChild(flyer)

    // Salto en arco: sube primero y después cae sobre el carrito
    const peakY = Math.min(startY, endY) - 90
    const midX = startX + (endX - startX) * 0.5
    const animation = flyer.animate(
      [
        { transform: `translate(${startX}px, ${startY}px) scale(0.6)`, opacity: 0 },
        {
          transform: `translate(${startX}px, ${startY - 20}px) scale(1)`,
          opacity: 1,
          offset: 0.12,
        },
        { transform: `translate(${midX}px, ${peakY}px) scale(1.05)`, offset: 0.5 },
        { transform: `translate(${endX}px, ${endY}px) scale(0.35)`, opacity: 0.4 },
      ],
      { duration: 700, easing: 'cubic-bezier(0.45, 0, 0.55, 1)' }
    )
    const cleanup = () => flyer.remove()
    animation.onfinish = cleanup
    animation.oncancel = cleanup
  })
}

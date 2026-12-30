import { useEffect } from 'react'
import { useStoreConfig } from '../hooks/useStoreConfig'

/** Título e ícono de la pestaña, con el nombre y el logo del comercio. */
function StoreBranding() {
  const { data: config } = useStoreConfig()
  const title = config?.store_name && `Admin ${config.store_name}`
  const logoUrl = config?.logo_url

  useEffect(() => {
    if (title) document.title = title
  }, [title])

  useEffect(() => {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (icon) icon.href = logoUrl || '/icon-192.png'
  }, [logoUrl])

  return null
}

export default StoreBranding

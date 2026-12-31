import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import type { ProductType } from '@jaby/shared'
import { formatPrice, searchProducts, toWhatsAppNumber } from '@jaby/shared'
import { useAppStatus } from '../hooks/useAppStatus'
import { useIsHome } from '../hooks/useProductSheet'
import { CATALOG_PATH, IS_CLASSIC } from '../lib/storefront'
import WhatsAppIcon from './WhatsAppIcon'
import { PerroOlfateando } from './animations/Esperas'
import styles from './Header.module.css'

interface HeaderProps {
  products: ProductType[]
  search: string
  onSearchChange: (value: string) => void
  onProductSelect?: (productId: string) => void
  /** El carrito de la computadora, donde la página no tiene uno propio. */
  cart?: ReactNode
}

/** Cómo está el delivery o, si el comercio no lo ofrece, el local. */
function useOpenStatus() {
  const status = useAppStatus()
  if (status.config?.delivery_enabled) {
    return {
      isOpen: status.isDeliveryAvailable,
      label: `Delivery ${status.isDeliveryAvailable ? 'abierto' : 'cerrado'}`,
      closesAt: status.deliveryClosesAt,
      opensAt: status.deliveryOpensAt,
    }
  }
  const isOpen = status.isAppActive && status.isStoreOpen
  return {
    isOpen,
    label: isOpen ? 'Abierto' : 'Cerrado',
    closesAt: null,
    opensAt: status.reopensAt,
  }
}

function Header({ products, search, onSearchChange, onProductSelect, cart }: HeaderProps) {
  const [isScrolled, setIsScrolled] = useState(false)
  const [debouncedSearch, setDebouncedSearch] = useState(search)
  const searchRef = useRef<HTMLDivElement>(null)
  const contactRef = useRef<HTMLDivElement>(null)
  const [isSearchFocused, setIsSearchFocused] = useState(false)
  const [isContactOpen, setIsContactOpen] = useState(false)
  const { config: storeConfig, showPrices } = useAppStatus()
  const storeName = storeConfig?.store_name ?? ''
  const openStatus = useOpenStatus()
  const isHome = useIsHome()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  useEffect(() => {
    let frameId: number | null = null

    const updateScrolledState = () => {
      if (frameId !== null) return
      frameId = window.requestAnimationFrame(() => {
        setIsScrolled(window.scrollY > 10)
        frameId = null
      })
    }

    updateScrolledState()
    window.addEventListener('scroll', updateScrolledState, { passive: true })

    return () => {
      window.removeEventListener('scroll', updateScrolledState)
      if (frameId !== null) window.cancelAnimationFrame(frameId)
    }
  }, [])

  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (contactRef.current && !contactRef.current.contains(event.target as Node)) {
        setIsContactOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsContactOpen(false)
    }

    document.addEventListener('mousedown', handleDocumentClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleDocumentClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  useEffect(() => {
    const timeoutId = window.setTimeout(() => setDebouncedSearch(search), 250)
    return () => window.clearTimeout(timeoutId)
  }, [search])

  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setIsSearchFocused(false)
      }
    }

    document.addEventListener('mousedown', handleDocumentClick)
    return () => document.removeEventListener('mousedown', handleDocumentClick)
  }, [])

  const matches = debouncedSearch.trim() ? searchProducts(products, debouncedSearch) : []
  const matchingProducts = matches.slice(0, 8)
  const showSearchResults = isSearchFocused && search.trim().length > 0

  const scrollToProduct = (productId: string) => {
    onProductSelect?.(productId)
    window.setTimeout(
      () => {
        document.getElementById(`product-${productId}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        })
      },
      onProductSelect ? 50 : 0
    )
    setIsSearchFocused(false)
  }

  // Todos los resultados, en el catálogo y con un enlace que se puede compartir
  const showAllResults = () => {
    const query = search.trim()
    if (!query) return
    navigate(
      { pathname: CATALOG_PATH, search: `?buscar=${encodeURIComponent(query)}` },
      // Buscar de nuevo no suma pasos a "Volver"
      { replace: searchParams.has('buscar') }
    )
    setIsSearchFocused(false)
    searchRef.current?.querySelector('input')?.blur()
    window.scrollTo({ top: 0 })
  }

  const shareCatalog = () => {
    const url = `${window.location.origin}/`
    const text = `Mirá la tienda de ${storeName}: ${url}`
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank')
  }

  const contactWhatsappNumber = storeConfig?.whatsapp_number
  const contactWhatsappDigits = toWhatsAppNumber(contactWhatsappNumber)
  const contactWhatsappUrl = contactWhatsappDigits
    ? `https://wa.me/${contactWhatsappDigits}?text=${encodeURIComponent(`Hola! Quer\u00eda consultar sobre productos de ${storeName}`)}`
    : null
  const instagramUrl = storeConfig?.instagram_url?.trim() || null
  const mapsQuery = [storeConfig?.address, storeConfig?.neighborhood, storeConfig?.municipality]
    .filter(Boolean)
    .join(', ')
  const mapsUrl = mapsQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`
    : null
  const hasContactOptions = Boolean(contactWhatsappUrl || instagramUrl || mapsUrl)

  return (
    <header className={`${styles.header} ${isScrolled ? styles.scrolled : ''}`}>
      <div className={styles.headerInner}>
        <Link to="/" className={styles.storeInfo} aria-label={`${storeName}: ir al inicio`}>
          {storeConfig?.logo_url && (
            <img src={storeConfig.logo_url} alt="" className={styles.logo} />
          )}
          <div className={styles.storeText}>
            <h1 className={styles.storeName}>{storeName}</h1>
            <div className={styles.status}>
              <span
                className={`${styles.statusDot} ${openStatus.isOpen ? styles.statusOpen : styles.statusClosed}`}
              />
              <span className={styles.statusText}>
                {openStatus.label}
                {/* En el celular no entra: está en "Horarios y ubicación" */}
                <span className={styles.statusExtra}>
                  {openStatus.closesAt && ` · cierra ${openStatus.closesAt}`}
                  {openStatus.opensAt && ` · abre ${openStatus.opensAt}`}
                </span>
              </span>
            </div>
          </div>
        </Link>

        <div className={styles.searchArea} ref={searchRef}>
          <div className={styles.searchWrapper}>
            <svg
              className={styles.searchIcon}
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              onFocus={() => setIsSearchFocused(true)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') showAllResults()
                if (event.key === 'Escape') setIsSearchFocused(false)
              }}
              enterKeyHint="search"
              placeholder="Buscar producto..."
              className={styles.searchInput}
              aria-label="Buscar producto"
            />
          </div>

          {showSearchResults && (
            <div className={styles.searchResults} role="listbox">
              {matches.length > 0 && (
                <button type="button" className={styles.allResults} onClick={showAllResults}>
                  {matches.length === 1
                    ? 'Ver el resultado en el catálogo'
                    : `Ver los ${matches.length} resultados`}
                </button>
              )}
              {matchingProducts.length > 0 ? (
                matchingProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    className={styles.resultCard}
                    onClick={() => scrollToProduct(product.id)}
                  >
                    {product.image_url ? (
                      <img src={product.image_url} alt="" className={styles.resultImage} />
                    ) : (
                      <div className={styles.resultImagePlaceholder} />
                    )}
                    <span className={styles.resultInfo}>
                      <span className={styles.resultName}>{product.name}</span>
                      {product.description && (
                        <span className={styles.resultDesc}>{product.description}</span>
                      )}
                      {showPrices && product.price != null && (
                        <span className={styles.resultPrice}>{formatPrice(product.price)}</span>
                      )}
                    </span>
                  </button>
                ))
              ) : (
                <PerroOlfateando compact title="No se encontraron productos" />
              )}
            </div>
          )}
        </div>

        <div className={styles.actions}>
          {cart}
          {/* Contactar y compartir, juntos en un solo menú */}
          <div className={styles.contactMenuWrapper} ref={contactRef}>
            <button
              type="button"
              className={styles.actionButton}
              aria-haspopup="menu"
              aria-expanded={isContactOpen}
              aria-label="Opciones"
              onClick={() => setIsContactOpen((open) => !open)}
            >
              <span className={styles.actionIcon} aria-hidden="true">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </span>
              <span className={styles.actionText}>Opciones</span>
              <svg
                className={`${styles.contactChevron} ${isContactOpen ? styles.contactChevronOpen : ''}`}
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="2.5 4.5 6 8 9.5 4.5" />
              </svg>
            </button>
            {isContactOpen && (
              <div className={styles.contactMenu} role="menu" aria-label="Opciones">
                {hasContactOptions && <p className={styles.contactMenuLabel}>Contactar</p>}
                {contactWhatsappUrl && (
                  <a
                    href={contactWhatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.contactMenuItem}
                    role="menuitem"
                    onClick={() => setIsContactOpen(false)}
                  >
                    <span className={styles.contactMenuIcon} aria-hidden="true">
                      <WhatsAppIcon size={16} />
                    </span>
                    WhatsApp
                  </a>
                )}
                {instagramUrl && (
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.contactMenuItem}
                    role="menuitem"
                    onClick={() => setIsContactOpen(false)}
                  >
                    <span className={styles.contactMenuIcon} aria-hidden="true">
                      IG
                    </span>
                    Instagram
                  </a>
                )}
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.contactMenuItem}
                    role="menuitem"
                    onClick={() => setIsContactOpen(false)}
                  >
                    <span className={styles.contactMenuIcon} aria-hidden="true">
                      MAP
                    </span>
                    Ver ubicación
                  </a>
                )}
                {hasContactOptions && <span className={styles.contactMenuDivider} />}
                <button
                  type="button"
                  className={styles.contactMenuItem}
                  role="menuitem"
                  onClick={() => {
                    setIsContactOpen(false)
                    shareCatalog()
                  }}
                >
                  <span className={styles.contactMenuIcon} aria-hidden="true">
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                    </svg>
                  </span>
                  Compartir la tienda
                </button>
              </div>
            )}
          </div>
          {/* Acceso directo: al catálogo desde la home, y de vuelta al inicio desde el catálogo */}
          {!IS_CLASSIC && (
            <Link
              to={isHome ? CATALOG_PATH : '/'}
              className={`${styles.actionButton} ${styles.catalogButton}`}
            >
              {isHome ? (
                <span className={styles.catalogText}>
                  <span className={styles.catalogVerb}>Ver </span>catálogo
                </span>
              ) : (
                'Inicio'
              )}
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}

export default Header

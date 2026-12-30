import { useState, useEffect, useCallback, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAppStatus } from '../hooks/useAppStatus'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { useBanner } from '../hooks/useBanner'
import { useFeaturedProducts, useProducts } from '../hooks/useProducts'
import { useProductStatus } from '../hooks/useProductStatus'
import { useProductSheet, useSheetLink } from '../hooks/useProductSheet'
import type { useProductActions } from '../hooks/useProductActions'
import { useCart } from '../context/CartContext'
import { getStoreFacts } from '../home/storeTexts'
import { getRelated, getVariants } from '../lib/catalog'
import CoverageZonesModal from './CoverageZonesModal'
import ProductCardSkeleton from './ProductCardSkeleton'
import ProductSheet from './ProductSheet'
import WhatsAppIcon from './WhatsAppIcon'
import { GloboEscribiendo } from './animations/Esperas'
import { lanzarAlCarrito } from './animations/lanzarAlCarrito'
import type { ProductType, WeeklyScheduleType } from '@jaby/shared'
import {
  formatPrice,
  getArgentinaNow,
  getDistanceSale,
  getLastUnitsLabel,
  getMaxQuantity,
  getScheduleLines,
  isSoldOut,
  toWhatsAppNumber,
} from '@jaby/shared'
import styles from '../pages/CatalogPage.module.css'

// Piezas compartidas por la portada animada (/) y el catálogo (/productos, o / en la clásica)

// ─── Banner ───────────────────────────────────────────────────────────────────

export function BannerStrip() {
  const { data: banner } = useBanner()
  if (!banner?.is_active || !banner.text) return null
  return (
    <div className={styles.banner} role="banner">
      {banner.text}
    </div>
  )
}

// ─── Closed Notice ────────────────────────────────────────────────────────────

export function ClosedNotice({ reopensAt }: { reopensAt: string | null }) {
  return (
    <div className={styles.closedNotice} role="status">
      <p className={styles.closedTitle}>Actualmente estamos cerrados</p>
      {reopensAt && <p className={styles.closedSub}>Volvemos a tomar reservas {reopensAt}.</p>}
    </div>
  )
}

// ─── Product Actions ──────────────────────────────────────────────────────────

type ProductActionsProps = Pick<
  ProductCardProps,
  'product' | 'canOrder' | 'availableFrom' | 'onAdded' | 'onShare'
>

/** Compartir y agregar al carrito: van en la tarjeta y en la ficha. */
export function ProductActions({
  product,
  canOrder,
  availableFrom,
  onAdded,
  onShare,
}: ProductActionsProps) {
  const { addItem, items, updateQuantity } = useCart()
  const isAvailable = product.is_active
  const isOutOfStock = isSoldOut(product)
  const quantity = items.find((item) => item.product.id === product.id)?.quantity ?? 0
  const canShowActions = quantity > 0 || isOutOfStock || (isAvailable && canOrder)
  const canIncreaseQuantity =
    canOrder && isAvailable && !availableFrom && quantity < getMaxQuantity(product)

  return !isAvailable && !isOutOfStock ? (
    <span className={styles.unavailableTag}>No disponible</span>
  ) : availableFrom && canOrder && !isOutOfStock && quantity === 0 ? (
    <span className={styles.unavailableTag}>Desde las {availableFrom}</span>
  ) : canShowActions ? (
    <div className={styles.productActions}>
      <button
        type="button"
        className={styles.shareProductButton}
        onClick={(event) => {
          event.stopPropagation()
          onShare(product)
        }}
        aria-label={`Compartir ${product.name}`}
      >
        <WhatsAppIcon size={16} />
      </button>
      {quantity > 0 ? (
        <div
          className={styles.quantityStepper}
          aria-label={`Cantidad de ${product.name}: ${quantity}`}
        >
          <button
            type="button"
            className={styles.quantityButton}
            onClick={() => updateQuantity(product.id, quantity - 1)}
            aria-label={`Quitar una unidad de ${product.name}`}
          >
            −
          </button>
          <span className={styles.quantityValue} aria-live="polite">
            {quantity}
          </span>
          <button
            type="button"
            className={`${styles.quantityButton} ${!canIncreaseQuantity ? styles.quantityButtonDisabled : ''}`}
            onClick={() => {
              if (canIncreaseQuantity) updateQuantity(product.id, quantity + 1)
            }}
            disabled={!canIncreaseQuantity}
            aria-label={
              isOutOfStock ? `${product.name} agotado` : `Agregar una unidad de ${product.name}`
            }
          >
            +
          </button>
        </div>
      ) : (
        <button
          type="button"
          className={`${styles.addButton} ${!canIncreaseQuantity ? styles.addButtonDisabled : ''}`}
          disabled={!canIncreaseQuantity}
          onClick={(event) => {
            if (!canIncreaseQuantity) return
            lanzarAlCarrito(event.currentTarget, product.image_url)
            addItem(product)
            onAdded?.(product.name)
          }}
          aria-label={isOutOfStock ? `${product.name} agotado` : `Agregar ${product.name}`}
        >
          <span className={styles.addButtonLabelMobile}>Agregar</span>
          <svg
            className={styles.addButtonLabelDesktop}
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
      )}
    </div>
  ) : null
}

// ─── Product Card ─────────────────────────────────────────────────────────────

interface ProductCardProps {
  product: ProductType
  showPrice: boolean
  canOrder: boolean
  featured?: boolean
  isNew: boolean
  /** Desde qué hora se puede reservar. Null = ahora. */
  availableFrom: string | null
  cardId?: string
  onAdded?: (productName: string) => void
  isFavorite: boolean
  onToggleFavorite: (productId: string) => void
  onShare: (product: ProductType) => void
}

export function ProductCard({
  product,
  showPrice,
  canOrder,
  featured,
  isNew,
  availableFrom,
  cardId,
  onAdded,
  isFavorite,
  onToggleFavorite,
  onShare,
}: ProductCardProps) {
  const isAvailable = product.is_active
  const { data: config } = useStoreConfig()
  const isOutOfStock = isSoldOut(product)
  const lastUnits = config ? getLastUnitsLabel(product, config.low_stock_threshold) : null
  const sheetLink = useSheetLink(product.id)

  return (
    <div
      id={cardId}
      className={`${styles.productCard} ${!isAvailable ? styles.productCardUnavailable : ''} ${isOutOfStock ? styles.productCardOutOfStock : ''} ${featured ? styles.featuredCard : ''}`}
    >
      <button
        type="button"
        className={`${styles.favoriteButton} ${isFavorite ? styles.favoriteButtonActive : ''}`}
        onClick={(event) => {
          event.stopPropagation()
          onToggleFavorite(product.id)
        }}
        aria-label={
          isFavorite ? `Quitar ${product.name} de favoritos` : `Agregar ${product.name} a favoritos`
        }
        aria-pressed={isFavorite}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill={isFavorite ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z" />
        </svg>
      </button>
      {product.image_url && (
        <Link
          {...sheetLink}
          className={styles.productImageWrapper}
          tabIndex={-1}
          aria-hidden="true"
        >
          <img src={product.image_url} alt="" className={styles.productImage} loading="lazy" />
          {isOutOfStock && <span className={styles.stockBadge}>Agotado</span>}
        </Link>
      )}
      <div className={styles.productInfo}>
        {isOutOfStock && !product.image_url && <span className={styles.stockTag}>Agotado</span>}
        <span className={styles.productName}>
          {isNew && <span className={styles.newBadge}>Nuevo</span>}
          <Link {...sheetLink} className={styles.productLink}>
            {product.name}
          </Link>
        </span>
        {product.description && <span className={styles.productDesc}>{product.description}</span>}
        {isAvailable && lastUnits && <span className={styles.lastUnits}>{lastUnits}</span>}
        <div className={styles.productFooter}>
          {showPrice && product.price != null && (
            <span className={styles.productPrice}>{formatPrice(product.price)}</span>
          )}
          <ProductActions
            product={product}
            canOrder={canOrder}
            availableFrom={availableFrom}
            onAdded={onAdded}
            onShare={onShare}
          />
        </div>
      </div>
    </div>
  )
}

// ─── Cart Desktop Button ──────────────────────────────────────────────────────

export function CartDesktopButton({
  isBumped,
  hideWhenEmpty,
}: {
  isBumped: boolean
  hideWhenEmpty?: boolean
}) {
  const { totalItems, totalPrice } = useCart()
  const { showPrices } = useAppStatus()
  const navigate = useNavigate()

  if (hideWhenEmpty && totalItems === 0) return null

  return (
    <button
      data-cart-target
      className={`${styles.cartDesktopBtn} ${totalItems > 0 ? styles.cartDesktopBtnActive : ''} ${isBumped ? styles.cartDesktopBump : ''}`}
      onClick={() => totalItems > 0 && navigate('/checkout')}
      disabled={totalItems === 0}
      aria-label="Ver carrito"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
      </svg>
      {totalItems > 0 && <span className={styles.cartDesktopBadge}>{totalItems}</span>}
      {showPrices && totalItems > 0 && (
        <span className={styles.cartDesktopPrice}>{formatPrice(totalPrice)}</span>
      )}
    </button>
  )
}

// ─── Store Info Banner ─────────────────────────────────────────────────────────

function InfoIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

const PinIcon = () => (
  <InfoIcon>
    <path d="M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11z" />
    <circle cx="12" cy="10" r="2.5" />
  </InfoIcon>
)

const ScooterIcon = () => (
  <InfoIcon>
    <circle cx="5.5" cy="18" r="2.8" />
    <circle cx="18.5" cy="18" r="2.8" />
    <rect x="2.5" y="6" width="9" height="6.5" rx="1" />
    <path d="M8.3 18h4.7l2.2-9.5" />
    <path d="M13.6 8.5h4.4" />
  </InfoIcon>
)

const StoreIcon = () => (
  <InfoIcon>
    <path d="M4 9l1.5-5h13L20 9" />
    <path d="M4 9a2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0 2.5 2.5 0 0 0 5 0" />
    <path d="M5 11.5V20h14v-8.5" />
    <path d="M10 20v-5h4v5" />
  </InfoIcon>
)

function ScheduleLines({ schedule }: { schedule: WeeklyScheduleType }) {
  return getScheduleLines(schedule).map(({ days, hours }) => (
    <span key={days} className={styles.storeInfoSub}>
      {days}: {hours}
    </span>
  ))
}

export function StoreInfoBanner() {
  const { data: config } = useStoreConfig()
  const { isDeliveryAvailable, deliveryOpensAt, deliveryClosesAt } = useAppStatus()
  const [showCoverageZones, setShowCoverageZones] = useState(false)
  // En mobile el bloque arranca plegado; en desktop siempre se ve abierto
  const [expanded, setExpanded] = useState(false)

  const address = config?.address ?? ''
  const neighborhood = config?.neighborhood ?? ''
  const municipality = config?.municipality ?? ''
  const whatsappDigits = toWhatsAppNumber(config?.whatsapp_number)
  const whatsappUrl = whatsappDigits ? `https://wa.me/${whatsappDigits}` : null

  const mapsQuery = [address, neighborhood, municipality].filter(Boolean).join(', ')
  const mapsUrl = mapsQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`
    : '#'
  const mapsEmbedSrc = mapsQuery
    ? `https://maps.google.com/maps?q=${encodeURIComponent(mapsQuery)}&output=embed&z=15`
    : ''

  return (
    <div className={`${styles.storeInfoBanner} ${expanded ? '' : styles.storeInfoCollapsed}`}>
      <button
        type="button"
        className={styles.storeInfoToggle}
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
      >
        <span className={styles.storeInfoIcon}>
          <PinIcon />
        </span>
        <span className={styles.storeInfoToggleText}>
          <span className={styles.storeInfoLabel}>Horarios y ubicación</span>
          {config?.delivery_enabled && (
            <span className={styles.storeInfoSub}>
              Delivery{' '}
              <span
                className={
                  isDeliveryAvailable ? styles.storeInfoStatusOpen : styles.storeInfoStatusClosed
                }
              >
                {isDeliveryAvailable ? 'abierto ahora' : 'cerrado ahora'}
              </span>
            </span>
          )}
        </span>
        <svg
          className={`${styles.storeInfoChevron} ${expanded ? styles.storeInfoChevronOpen : ''}`}
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      <div className={styles.storeInfoGrid}>
        <div className={styles.storeInfoItems}>
          <div className={styles.storeInfoItem}>
            <span className={styles.storeInfoIcon}>
              <PinIcon />
            </span>
            <div className={styles.storeInfoText}>
              <span className={styles.storeInfoLabel}>{address}</span>
              {(neighborhood || municipality) && (
                <span className={styles.storeInfoSub}>
                  {[neighborhood, municipality].filter(Boolean).join(', ')}
                </span>
              )}
            </div>
          </div>

          {config?.delivery_enabled && (
            <div className={styles.storeInfoItem}>
              <span className={styles.storeInfoIcon}>
                <ScooterIcon />
              </span>
              <div className={styles.storeInfoText}>
                <div className={styles.storeInfoTitleRow}>
                  <span className={styles.storeInfoLabel}>Delivery</span>
                  {config.delivery_coverage_zones.length > 0 && (
                    <button
                      type="button"
                      className={styles.coverageZonesButton}
                      onClick={() => setShowCoverageZones(true)}
                    >
                      Ver zonas de cobertura
                    </button>
                  )}
                </div>
                <ScheduleLines schedule={config.delivery_schedule} />
                <span className={styles.storeInfoSub}>
                  <span
                    className={
                      isDeliveryAvailable
                        ? styles.storeInfoStatusOpen
                        : styles.storeInfoStatusClosed
                    }
                  >
                    {isDeliveryAvailable ? 'Abierto ahora' : 'Cerrado ahora'}
                  </span>
                  {deliveryClosesAt && ` · cierra ${deliveryClosesAt}`}
                  {deliveryOpensAt && ` · abre ${deliveryOpensAt}`}
                </span>
              </div>
            </div>
          )}

          <div className={styles.storeInfoItem}>
            <span className={styles.storeInfoIcon}>
              <StoreIcon />
            </span>
            <div className={styles.storeInfoText}>
              <span className={styles.storeInfoLabel}>Retiro en local</span>
              {config && <ScheduleLines schedule={config.business_schedule} />}
              <span className={styles.storeInfoSub}>Sin costo adicional</span>
            </div>
          </div>

          <div className={styles.storeInfoItem}>
            {whatsappUrl ? (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.storeInfoWhatsapp}
              >
                Escribinos por WhatsApp
                <WhatsAppIcon size={18} />
              </a>
            ) : (
              <span className={styles.storeInfoLabel}>WhatsApp no configurado</span>
            )}
          </div>
        </div>

        {mapsEmbedSrc && (
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.storeInfoMapLink}
          >
            <iframe
              title="Ubicación del local"
              src={mapsEmbedSrc}
              className={styles.storeInfoMap}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
            <div className={styles.storeInfoMapOverlay}>
              <span>Abrir en Maps ↗</span>
            </div>
          </a>
        )}
      </div>
      {showCoverageZones && config && (
        <CoverageZonesModal
          zones={config.delivery_coverage_zones}
          deliveryCost={config.delivery_cost}
          minimumOrder={config.delivery_minimum_order}
          whatsappUrl={whatsappUrl}
          onClose={() => setShowCoverageZones(false)}
        />
      )}
    </div>
  )
}

// ─── Scroll To Top ────────────────────────────────────────────────────────────

export function ScrollToTopBtn() {
  const { totalItems } = useCart()
  const [visible, setVisible] = useState(false)

  const handleScroll = useCallback(() => {
    setVisible(window.scrollY > 300)
  }, [])

  useEffect(() => {
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [handleScroll])

  if (!visible) return null

  return (
    <button
      className={`${styles.scrollToTop} ${totalItems > 0 ? styles.scrollToTopRaised : ''}`}
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      aria-label="Volver al inicio"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="18 15 12 9 6 15" />
      </svg>
    </button>
  )
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

export function ProductSkeletonGrid({ count = 8 }: { count?: number }) {
  return (
    <div className={styles.productsGrid} aria-label="Cargando productos" aria-busy="true">
      {Array.from({ length: count }, (_, index) => (
        <ProductCardSkeleton key={index} />
      ))}
    </div>
  )
}

export function CatalogLoadingState() {
  return (
    <div className={styles.loadingScreen}>
      <div className={styles.loadingContent}>
        <GloboEscribiendo />
        <div className={styles.loadingHeader} />
        <ProductSkeletonGrid count={12} />
      </div>
    </div>
  )
}

// ─── Botón de arrepentimiento ─────────────────────────────────────────────────

/** A simple vista desde que se entra (Disposición 954/2025). */
export function WithdrawalLink() {
  const { data: config } = useStoreConfig()
  if (!getDistanceSale(config).applies) return null

  return (
    <Link to="/arrepentimiento" className={styles.withdrawalLink}>
      Botón de arrepentimiento
    </Link>
  )
}

// ─── Aviso de producto agregado ───────────────────────────────────────────────

export function CartToast({ message, secondary }: { message: string; secondary: string | null }) {
  return (
    <div className={styles.cartToast} role="status">
      <span className={styles.cartToastIcon}>✓</span>
      <span className={styles.cartToastContent}>
        <span>{message}</span>
        {secondary && <span className={styles.cartToastSecondary}>{secondary}</span>}
      </span>
    </div>
  )
}

// ─── Destacados ───────────────────────────────────────────────────────────────

type CardActions = Pick<
  ReturnType<typeof useProductActions>,
  'favoriteIds' | 'handleProductAdded' | 'handleToggleFavorite' | 'handleShareProduct'
>

/** Null si no hay ninguno. */
export function FeaturedProducts({
  favoriteIds,
  handleProductAdded,
  handleToggleFavorite,
  handleShareProduct,
}: CardActions) {
  const { isAppActive, isStoreOpen, showPrices } = useAppStatus()
  const { data: featured, isLoading } = useFeaturedProducts()
  const { newProductIds, getAvailableFrom } = useProductStatus()
  if (!isLoading && !featured?.length) return null

  return (
    <section className={`${styles.section} ${styles.featuredSection}`}>
      <h2 className={styles.sectionTitle}>Destacados</h2>
      {isLoading ? (
        <div
          className={styles.featuredGrid}
          aria-label="Cargando productos destacados"
          aria-busy="true"
        >
          {Array.from({ length: 3 }, (_, index) => (
            <ProductCardSkeleton key={index} />
          ))}
        </div>
      ) : (
        <div className={styles.featuredGrid}>
          {featured?.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              showPrice={showPrices}
              canOrder={isAppActive && isStoreOpen}
              featured
              isNew={newProductIds.has(product.id)}
              availableFrom={getAvailableFrom(product)}
              onAdded={handleProductAdded}
              isFavorite={favoriteIds.includes(product.id)}
              onToggleFavorite={handleToggleFavorite}
              onShare={handleShareProduct}
            />
          ))}
        </div>
      )}
    </section>
  )
}

// ─── Ficha del producto de la dirección ───────────────────────────────────────

export function OpenProductSheet({
  handleProductAdded,
  handleShareProduct,
}: Pick<CardActions, 'handleProductAdded' | 'handleShareProduct'>) {
  const { isAppActive, isStoreOpen, showPrices, config } = useAppStatus()
  const { data: allProducts, isLoading } = useProducts()
  const { getAvailableFrom } = useProductStatus()
  const { sheetId, closeSheet } = useProductSheet()
  if (!sheetId || isLoading) return null

  const product = allProducts?.find(({ id }) => id === sheetId) ?? null
  return (
    <ProductSheet
      product={product}
      showPrice={showPrices}
      lastUnits={
        product?.is_active && config ? getLastUnitsLabel(product, config.low_stock_threshold) : null
      }
      variants={product ? getVariants(product, allProducts ?? []) : []}
      related={product ? getRelated(product, allProducts ?? []) : []}
      facts={config ? getStoreFacts(config, getArgentinaNow()) : []}
      onClose={closeSheet}
    >
      {product && (
        <ProductActions
          product={product}
          canOrder={isAppActive && isStoreOpen}
          availableFrom={getAvailableFrom(product)}
          onAdded={handleProductAdded}
          onShare={handleShareProduct}
        />
      )}
    </ProductSheet>
  )
}

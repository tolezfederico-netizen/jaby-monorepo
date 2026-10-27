import { useState, useRef, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAppStatus } from '../hooks/useAppStatus'
import { useProducts, useFeaturedProducts, useProductsRealtime } from '../hooks/useProducts'
import { useCategories } from '../hooks/useCategories'
import { useProductActions } from '../hooks/useProductActions'
import Footer from '../components/Footer'
import StickyCartBar from '../components/StickyCartBar'
import Header from '../components/Header'
import WhatsAppFloatButton from '../components/WhatsAppFloatButton'
import ProductCardSkeleton from '../components/ProductCardSkeleton'
import {
  BannerStrip,
  CartToast,
  CatalogLoadingState,
  ProductCard,
  ScrollToTopBtn,
  StoreInfoBanner,
} from '../components/CatalogParts'
import HomeScene from '../home/HomeScene'
import { formatHour } from '../lib/formatHour'
import styles from './CatalogPage.module.css'

// ─── Page ─────────────────────────────────────────────────────────────────────

// La home (/): la escena del barrio que explica cómo se reserva, con los destacados.
// El catálogo completo vive aparte, en /productos.
function HomePage() {
  useProductsRealtime()
  const navigate = useNavigate()
  const {
    isAppActive,
    isStoreOpen,
    isDeliveryAvailable,
    reopenTime,
    showPrices,
    config,
    isLoading,
  } = useAppStatus()
  const { data: categories } = useCategories()
  const { data: featured, isLoading: featuredLoading } = useFeaturedProducts()
  const { data: allProducts } = useProducts()
  const {
    favoriteIds,
    toastProduct,
    toastSecondary,
    handleProductAdded,
    handleToggleFavorite,
    handleShareProduct,
  } = useProductActions(showPrices)
  const [search, setSearch] = useState('')
  const sceneEndRef = useRef<HTMLDivElement>(null)

  // Desde la escena: al catálogo, filtrado por la categoría elegida (null = todas)
  const goToCatalog = (categoryId: string | null) => {
    navigate(categoryId ? `/productos?categoria=${encodeURIComponent(categoryId)}` : '/productos')
  }

  // El recorrido guiado termina con el final de la escena a la vista
  const getSceneEnd = useCallback(() => {
    const end = sceneEndRef.current
    if (!end) return 0
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight
    const target = window.scrollY + end.getBoundingClientRect().top - window.innerHeight
    return Math.max(0, Math.min(maxScroll, target))
  }, [])

  const canOrder = isAppActive && isStoreOpen

  const featuredSection =
    featuredLoading || (featured && featured.length > 0) ? (
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Destacados</h2>
        {featuredLoading ? (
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
            {featured?.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                showPrice={showPrices}
                canOrder={canOrder}
                featured
                onAdded={handleProductAdded}
                isFavorite={favoriteIds.includes(p.id)}
                onToggleFavorite={handleToggleFavorite}
                onShare={handleShareProduct}
              />
            ))}
          </div>
        )}
      </section>
    ) : null

  // Estantes del hero: primero los destacados, después el resto (sin repetir y con stock)
  const shelfProducts = [...(featured ?? []), ...(allProducts ?? [])].filter(
    (product, index, list) =>
      product.is_active &&
      !product.is_out_of_stock &&
      list.findIndex((other) => other.id === product.id) === index
  )

  if (isLoading) {
    return <CatalogLoadingState />
  }

  return (
    <>
      <Header
        storeName={config?.store_name ?? 'Antojos Ya'}
        whatsappNumber={config?.whatsapp_number}
        isDeliveryAvailable={isDeliveryAvailable}
        deliveryHoursOpen={config?.delivery_hours_open}
        deliveryHoursClose={config?.delivery_hours_close}
        products={allProducts ?? []}
        showPrices={showPrices}
        search={search}
        onSearchChange={setSearch}
        onProductSelect={(productId) =>
          navigate(`/productos?producto=${encodeURIComponent(productId)}`)
        }
      />
      <HomeScene
        storeName={config?.store_name ?? ''}
        isOpen={canOrder}
        reopenTime={!isStoreOpen ? reopenTime : null}
        hasDelivery={config?.delivery_enabled ?? false}
        showPrices={showPrices}
        businessHours={
          config
            ? `${formatHour(config.business_hours_open)} a ${formatHour(config.business_hours_close)}`
            : null
        }
        deliveryHours={
          config?.delivery_enabled
            ? `${formatHour(config.delivery_hours_open)} a ${formatHour(config.delivery_hours_close)}`
            : null
        }
        products={shelfProducts}
        categories={categories ?? []}
        banner={<BannerStrip />}
        featured={featuredSection}
        storeInfo={<StoreInfoBanner />}
        onShop={goToCatalog}
        getCatalogTop={getSceneEnd}
      />
      <div ref={sceneEndRef} />
      <StickyCartBar />
      {toastProduct && <CartToast message={toastProduct} secondary={toastSecondary} />}
      <Footer />
      <WhatsAppFloatButton
        whatsappNumber={config?.whatsapp_number}
        storeName={config?.store_name}
      />
      <ScrollToTopBtn />
    </>
  )
}

export default HomePage

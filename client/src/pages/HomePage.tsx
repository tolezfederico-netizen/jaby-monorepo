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
import {
  BannerStrip,
  CartDesktopButton,
  CartToast,
  CatalogLoadingState,
  FeaturedProducts,
  OpenProductSheet,
  ScrollToTopBtn,
  StoreInfoBanner,
} from '../components/CatalogParts'
import HomeScene from '../home/HomeScene'
import { getSampleProducts } from '../home/storeTexts'
import { CATALOG_PATH } from '../lib/storefront'
import CatalogPage from './CatalogPage'

// ─── Page ─────────────────────────────────────────────────────────────────────

// La portada animada (/): la escena del barrio que explica cómo se reserva, con los destacados.
// El catálogo completo vive aparte, en /productos.
function HomePage() {
  useProductsRealtime()
  const navigate = useNavigate()
  const { isAppActive, isStoreOpen, reopensAt, showPrices, config, isLoading } = useAppStatus()
  const { data: categories } = useCategories()
  const { data: featured, isLoading: featuredLoading } = useFeaturedProducts()
  const { data: allProducts } = useProducts()
  const productActions = useProductActions(showPrices)
  const [search, setSearch] = useState('')
  const sceneEndRef = useRef<HTMLDivElement>(null)

  // Desde la escena: al catálogo, filtrado por la categoría elegida (null = todas)
  const goToCatalog = (categoryId: string | null) => {
    navigate(
      categoryId ? `${CATALOG_PATH}?categoria=${encodeURIComponent(categoryId)}` : CATALOG_PATH
    )
  }

  // El recorrido guiado termina con el final de la escena a la vista
  const getSceneEnd = useCallback(() => {
    const end = sceneEndRef.current
    if (!end) return 0
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight
    const target = window.scrollY + end.getBoundingClientRect().top - window.innerHeight
    return Math.max(0, Math.min(maxScroll, target))
  }, [])

  if (isLoading) return <CatalogLoadingState />
  // Sin la configuración, la escena no sabe qué contar
  if (!config) return <CatalogPage />

  return (
    <>
      <Header
        products={allProducts ?? []}
        search={search}
        onSearchChange={setSearch}
        cart={<CartDesktopButton isBumped={productActions.cartBumped} hideWhenEmpty />}
        onProductSelect={(productId) =>
          navigate(`/producto/${productId}`, { state: { sheetOver: 'home' } })
        }
      />
      <HomeScene
        config={config}
        isOpen={isAppActive && isStoreOpen}
        reopensAt={reopensAt}
        sampleProducts={getSampleProducts(
          [...(featured ?? []), ...(allProducts ?? []).filter((product) => !product.is_featured)],
          categories ?? []
        )}
        categories={categories ?? []}
        banner={<BannerStrip />}
        featured={
          featuredLoading || featured?.length ? <FeaturedProducts {...productActions} /> : null
        }
        storeInfo={<StoreInfoBanner />}
        onShop={goToCatalog}
        getCatalogTop={getSceneEnd}
      />
      <div ref={sceneEndRef} />
      <StickyCartBar />
      {productActions.toastProduct && (
        <CartToast
          message={productActions.toastProduct}
          secondary={productActions.toastSecondary}
        />
      )}
      <OpenProductSheet
        handleProductAdded={productActions.handleProductAdded}
        handleShareProduct={productActions.handleShareProduct}
      />
      <Footer />
      <WhatsAppFloatButton whatsappNumber={config.whatsapp_number} storeName={config.store_name} />
      <ScrollToTopBtn />
    </>
  )
}

export default HomePage

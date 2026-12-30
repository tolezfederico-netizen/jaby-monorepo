import { useState } from 'react'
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
  CartDesktopButton,
  CartToast,
  CatalogLoadingState,
  FeaturedProducts,
  OpenProductSheet,
  ScrollToTopBtn,
} from '../components/CatalogParts'
import HomeScene from '../home/HomeScene'
import { getSampleProducts } from '../home/storeTexts'
import { CATALOG_PATH } from '../lib/storefront'
import CatalogPage from './CatalogPage'

// ─── Page ─────────────────────────────────────────────────────────────────────

// La portada animada (/): el local ahora, los destacados y la escena que explica cómo se reserva.
// El catálogo completo vive aparte, en /productos.
function HomePage() {
  useProductsRealtime()
  const navigate = useNavigate()
  const { showPrices, config, isLoading } = useAppStatus()
  const { data: categories } = useCategories()
  const { data: featured, isLoading: featuredLoading } = useFeaturedProducts()
  const { data: allProducts } = useProducts()
  const productActions = useProductActions(showPrices)
  const [search, setSearch] = useState('')

  // Desde la escena: al catálogo, filtrado por la categoría elegida (null = todas)
  const goToCatalog = (categoryId: string | null) => {
    navigate(
      categoryId ? `${CATALOG_PATH}?categoria=${encodeURIComponent(categoryId)}` : CATALOG_PATH
    )
  }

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
        sampleProducts={getSampleProducts(
          [...(featured ?? []), ...(allProducts ?? []).filter((product) => !product.is_featured)],
          categories ?? []
        )}
        categories={categories ?? []}
        featured={
          featuredLoading || featured?.length ? <FeaturedProducts {...productActions} /> : null
        }
        onShop={goToCatalog}
      />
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

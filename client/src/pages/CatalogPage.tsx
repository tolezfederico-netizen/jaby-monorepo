import { useState, useRef, useEffect, useCallback } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAppStatus } from '../hooks/useAppStatus'
import { useProducts, useProductsRealtime } from '../hooks/useProducts'
import { useCategories } from '../hooks/useCategories'
import { useProductActions } from '../hooks/useProductActions'
import { useCart } from '../context/CartContext'
import Footer from '../components/Footer'
import StickyCartBar from '../components/StickyCartBar'
import Header from '../components/Header'
import WhatsAppFloatButton from '../components/WhatsAppFloatButton'
import LastOrderSummary from '../components/LastOrderSummary'
import {
  BannerStrip,
  CartDesktopButton,
  CartToast,
  CatalogLoadingState,
  ClosedNotice,
  ProductCard,
  ProductSkeletonGrid,
  ScrollToTopBtn,
} from '../components/CatalogParts'
import { MacetaCorazon, PerroOlfateando } from '../components/animations/Esperas'
import styles from './CatalogPage.module.css'

// Filtro de favoritos en la URL (?categoria=favoritos)
const FAVORITES_FILTER = 'favoritos'
// Productos que se muestran de entrada y en cada "Ver más"
const PAGE_SIZE = 24

// ─── Page ─────────────────────────────────────────────────────────────────────

// El catálogo completo (/productos). La categoría va en la URL para poder compartir el link
// y volver atrás; ?producto=<id> (desde el buscador de la home) lleva a esa tarjeta.
function CatalogPage() {
  useProductsRealtime()
  const {
    isAppActive,
    isStoreOpen,
    isDeliveryAvailable,
    reopenTime,
    showPrices,
    config,
    isLoading,
  } = useAppStatus()
  const { data: categories, isLoading: categoriesLoading } = useCategories()
  const { data: allProducts, isLoading: productsLoading } = useProducts()
  const { addItem } = useCart()
  const {
    favoriteIds,
    toastProduct,
    toastSecondary,
    cartBumped,
    showCartFeedback,
    handleProductAdded,
    handleToggleFavorite,
    handleShareProduct,
  } = useProductActions(showPrices)

  const [searchParams, setSearchParams] = useSearchParams()
  const selectedCategory = searchParams.get('categoria')
  const targetProductId = searchParams.get('producto')
  const [search, setSearch] = useState('')
  // Cuántos se muestran, por filtro: al cambiar de categoría se vuelve a la primera tanda
  const [visible, setVisible] = useState({ category: selectedCategory, count: PAGE_SIZE })
  const visibleCount = visible.category === selectedCategory ? visible.count : PAGE_SIZE
  const categoryScrollRef = useRef<HTMLDivElement>(null)
  const catalogSectionRef = useRef<HTMLElement>(null)

  const handleRepeatedOrder = (productCount: number) => {
    showCartFeedback(
      `${productCount} ${productCount === 1 ? 'producto agregado' : 'productos agregados'}`
    )
  }

  // En desktop la barra de categorias queda arriba: al elegir una, llevar al inicio del catalogo
  const selectCategory = (value: string | null) => {
    setSearchParams(value ? { categoria: value } : {})
    setVisible({ category: value, count: PAGE_SIZE })
    if (!window.matchMedia('(min-width: 768px)').matches) return

    window.setTimeout(() => {
      const section = catalogSectionRef.current
      if (!section) return
      const target = window.scrollY + section.getBoundingClientRect().top - 120
      if (Math.abs(target - window.scrollY) > 8) {
        window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' })
      }
    }, 60)
  }

  // Un producto elegido en el buscador tiene que estar en la tanda visible de "Todos"
  const revealProduct = useCallback(
    (productId: string) => {
      const index = (allProducts ?? []).findIndex((product) => product.id === productId)
      const count = Math.max(PAGE_SIZE, Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE)
      setVisible({ category: null, count })
    },
    [allProducts]
  )

  const handleProductSelect = (productId: string) => {
    if (selectedCategory) setSearchParams({})
    revealProduct(productId)
  }

  // Llegada desde la home con ?producto=<id>: mostrarlo, llevar hasta su tarjeta y limpiar la URL
  useEffect(() => {
    if (!targetProductId || !allProducts) return
    revealProduct(targetProductId)
    setSearchParams({}, { replace: true })
    window.setTimeout(() => {
      document.getElementById(`product-${targetProductId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    }, 50)
  }, [targetProductId, allProducts, revealProduct, setSearchParams])

  const scrollCategories = (direction: 'left' | 'right') => {
    if (categoryScrollRef.current) {
      categoryScrollRef.current.scrollBy({
        left: direction === 'right' ? 150 : -150,
        behavior: 'smooth',
      })
    }
  }

  const products = allProducts?.filter((product) =>
    selectedCategory === FAVORITES_FILTER
      ? favoriteIds.includes(product.id)
      : selectedCategory === null || product.category_id === selectedCategory
  )
  const shownProducts = products?.slice(0, visibleCount)
  const remainingCount = (products?.length ?? 0) - visibleCount
  const availableFavoriteProducts = (allProducts ?? []).filter(
    (product) => favoriteIds.includes(product.id) && product.is_active && !product.is_out_of_stock
  )

  const handleAddAllFavorites = () => {
    const skippedCount = favoriteIds.length - availableFavoriteProducts.length

    if (availableFavoriteProducts.length === 0) {
      showCartFeedback('No hay favoritos disponibles para agregar')
      return
    }

    availableFavoriteProducts.forEach((product) => addItem(product))
    showCartFeedback(
      `${availableFavoriteProducts.length} ${availableFavoriteProducts.length === 1 ? 'producto agregado' : 'productos agregados'}`,
      skippedCount > 0
        ? `${skippedCount} favorito${skippedCount === 1 ? '' : 's'} no disponible${skippedCount === 1 ? '' : 's'}`
        : undefined
    )
  }

  const canOrder = isAppActive && isStoreOpen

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
        onProductSelect={handleProductSelect}
      />
      <div className={styles.page}>
        <BannerStrip />

        {/* Aviso de cierre */}
        {(!isAppActive || !isStoreOpen) && (
          <ClosedNotice reopenTime={!isStoreOpen ? reopenTime : null} />
        )}

        {/* Filtros */}
        <div className={styles.filters}>
          <div className={styles.categoryFiltersWrapper}>
            <button
              className={styles.categoryScrollBtn}
              onClick={() => scrollCategories('left')}
              aria-label="Scroll izquierda"
            >
              ‹
            </button>
            <div className={styles.categoryFilters} ref={categoryScrollRef}>
              <button
                className={`${styles.categoryBtn} ${selectedCategory === null ? styles.categoryBtnActive : ''}`}
                onClick={() => selectCategory(null)}
              >
                Todos
              </button>
              <button
                className={`${styles.categoryBtn} ${selectedCategory === FAVORITES_FILTER ? styles.categoryBtnActive : ''}`}
                onClick={() => selectCategory(FAVORITES_FILTER)}
              >
                <span aria-hidden="true">♥</span> Favoritos
              </button>
              {categoriesLoading
                ? Array.from({ length: 4 }, (_, index) => (
                    <span key={index} className={styles.categorySkeleton} />
                  ))
                : categories?.map((cat) => (
                    <button
                      key={cat.id}
                      className={`${styles.categoryBtn} ${selectedCategory === cat.id ? styles.categoryBtnActive : ''}`}
                      onClick={() => selectCategory(cat.id)}
                    >
                      {cat.name}
                    </button>
                  ))}
            </div>
            <button
              className={styles.categoryScrollBtn}
              onClick={() => scrollCategories('right')}
              aria-label="Scroll derecha"
            >
              ›
            </button>
          </div>
          <CartDesktopButton isBumped={cartBumped} />
          <LastOrderSummary onRepeatSuccess={handleRepeatedOrder} />
        </div>

        {/* Catálogo */}
        <section className={styles.section} ref={catalogSectionRef}>
          {selectedCategory === FAVORITES_FILTER ? (
            <div className={styles.sectionHeadingRow}>
              <h2 className={styles.sectionTitle}>Favoritos</h2>
              {availableFavoriteProducts.length > 0 && (
                <button
                  type="button"
                  className={styles.addAllFavoritesButton}
                  onClick={handleAddAllFavorites}
                >
                  Agregar todos al carrito
                </button>
              )}
            </div>
          ) : selectedCategory && categories ? (
            <h2 className={styles.sectionTitle}>
              {categories.find((c) => c.id === selectedCategory)?.name}
            </h2>
          ) : null}
          {productsLoading ? (
            <ProductSkeletonGrid />
          ) : !shownProducts?.length ? (
            selectedCategory === FAVORITES_FILTER ? (
              <MacetaCorazon
                title="Todavía no tenés favoritos"
                text="Tocá el corazón en un producto para guardarlo acá."
              />
            ) : (
              <PerroOlfateando
                title="No hay productos disponibles"
                text={selectedCategory ? 'Probá con otra categoría.' : undefined}
              />
            )
          ) : (
            <>
              <div className={styles.productsGrid}>
                {shownProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    showPrice={showPrices}
                    canOrder={canOrder}
                    cardId={`product-${p.id}`}
                    onAdded={handleProductAdded}
                    isFavorite={favoriteIds.includes(p.id)}
                    onToggleFavorite={handleToggleFavorite}
                    onShare={handleShareProduct}
                  />
                ))}
              </div>
              {remainingCount > 0 && (
                <button
                  type="button"
                  className={styles.loadMoreButton}
                  onClick={() =>
                    setVisible({ category: selectedCategory, count: visibleCount + PAGE_SIZE })
                  }
                >
                  Ver más productos ({remainingCount})
                </button>
              )}
            </>
          )}
        </section>

        <StickyCartBar />
      </div>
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

export default CatalogPage

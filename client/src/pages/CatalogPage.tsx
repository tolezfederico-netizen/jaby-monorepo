import { useState, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAppStatus } from '../hooks/useAppStatus'
import { useProducts, useProductsRealtime } from '../hooks/useProducts'
import { useCategories } from '../hooks/useCategories'
import { useProductActions } from '../hooks/useProductActions'
import { useProductStatus } from '../hooks/useProductStatus'
import { useCart } from '../context/CartContext'
import Footer from '../components/Footer'
import MediaContentCarousel from '../components/MediaContentCarousel'
import StickyCartBar from '../components/StickyCartBar'
import Header from '../components/Header'
import WhatsAppFloatButton from '../components/WhatsAppFloatButton'
import LastOrderSummary from '../components/LastOrderSummary'
import OrderInProgress from '../components/OrderInProgress'
import {
  BannerStrip,
  CartDesktopButton,
  CartToast,
  CatalogLoadingState,
  ClosedNotice,
  FeaturedProducts,
  OpenProductSheet,
  ProductCard,
  ProductSkeletonGrid,
  ScrollToTopBtn,
  WithdrawalLink,
} from '../components/CatalogParts'
import { MacetaCorazon, PerroOlfateando } from '../components/animations/Esperas'
import { IS_CLASSIC } from '../lib/storefront'
import StoreData from '../home/StoreData'
import StoreHero from '../home/StoreHero'
import { getMaxQuantity, searchProducts } from '@jaby/shared'
import { getBrands, isSortOrder, sortProducts } from '../lib/catalog'
import styles from './CatalogPage.module.css'

// Filtro de favoritos en la dirección (?categoria=favoritos)
const FAVORITES_FILTER = 'favoritos'
// Productos que se muestran de entrada y en cada "Ver más"
const PAGE_SIZE = 24
// Con más productos que estos, o dos marcas, se ofrece ordenar y filtrar
const TOOLS_FROM = 9

// ─── Page ─────────────────────────────────────────────────────────────────────

// El catálogo completo. La categoría va en la dirección, para compartir el enlace y volver atrás.
// En la portada clásica es también el inicio: suma la presentación, los destacados, la información
// y los videos, que en la animada están en la portada.
function CatalogPage() {
  useProductsRealtime()
  const { isAppActive, isStoreOpen, reopensAt, showPrices, config, isLoading } = useAppStatus()
  const { data: categories, isLoading: categoriesLoading } = useCategories()
  const { data: allProducts, isLoading: productsLoading } = useProducts()
  const { newProductIds, getAvailableFrom } = useProductStatus()
  const { addItem, items: cartItems } = useCart()
  const productActions = useProductActions(showPrices)
  const {
    favoriteIds,
    toastProduct,
    toastSecondary,
    cartBumped,
    showCartFeedback,
    handleProductAdded,
    handleToggleFavorite,
    handleShareProduct,
  } = productActions

  const [searchParams, setSearchParams] = useSearchParams()
  const selectedCategory = searchParams.get('categoria')
  // ?buscar= (lo que se buscó), ?orden= y ?marca=
  const query = searchParams.get('buscar')?.trim() ?? ''
  const orderParam = searchParams.get('orden')
  const brandParam = searchParams.get('marca')
  const filterKey = [selectedCategory, query, orderParam, brandParam].join('|')
  const [search, setSearch] = useState(query)
  // El buscador sigue a la dirección (volver atrás, enlace directo)
  const [searchedQuery, setSearchedQuery] = useState(query)
  if (query !== searchedQuery) {
    setSearchedQuery(query)
    setSearch(query)
  }
  // Cuántos se muestran, por filtro: al cambiar se vuelve a la primera tanda
  const [visible, setVisible] = useState({ key: filterKey, count: PAGE_SIZE })
  const visibleCount = visible.key === filterKey ? visible.count : PAGE_SIZE
  const categoryScrollRef = useRef<HTMLDivElement>(null)
  const catalogSectionRef = useRef<HTMLElement>(null)

  const handleRepeatedOrder = (productCount: number) => {
    showCartFeedback(
      `${productCount} ${productCount === 1 ? 'producto agregado' : 'productos agregados'}`
    )
  }

  // En desktop la barra de categorias queda arriba: al elegir una, llevar al inicio del catalogo
  const selectCategory = (value: string | null) => {
    // El orden se mantiene; la marca y la búsqueda son de lo que se estaba viendo
    setSearchParams({
      ...(value ? { categoria: value } : {}),
      ...(orderParam ? { orden: orderParam } : {}),
    })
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

  // El producto elegido en el buscador tiene que estar en la tanda visible de "Todos"
  const handleProductSelect = (productId: string) => {
    if (filterKey !== '|||') setSearchParams({})
    const index = (allProducts ?? []).findIndex((product) => product.id === productId)
    const count = Math.max(PAGE_SIZE, Math.ceil((index + 1) / PAGE_SIZE) * PAGE_SIZE)
    setVisible({ key: '|||', count })
  }

  const setFilter = (name: 'orden' | 'marca', value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(name, value)
    else next.delete(name)
    setSearchParams(next, { replace: true })
  }

  const clearSearch = () => {
    const next = new URLSearchParams(searchParams)
    next.delete('buscar')
    setSearchParams(next, { replace: true })
    setSearch('')
  }

  const handleSearchChange = (value: string) => {
    setSearch(value)
    if (!value && query) clearSearch()
  }

  const scrollCategories = (direction: 'left' | 'right') => {
    if (categoryScrollRef.current) {
      categoryScrollRef.current.scrollBy({
        left: direction === 'right' ? 150 : -150,
        behavior: 'smooth',
      })
    }
  }

  // La búsqueda es en todo el catálogo
  const listed = query
    ? searchProducts(allProducts ?? [], query)
    : (allProducts ?? []).filter((product) =>
        selectedCategory === FAVORITES_FILTER
          ? favoriteIds.includes(product.id)
          : selectedCategory === null || product.category_id === selectedCategory
      )
  const brands = getBrands(listed)
  const brand = brandParam && brands.includes(brandParam) ? brandParam : null
  const order =
    isSortOrder(orderParam) && (showPrices || orderParam === 'novedades') ? orderParam : null
  const products = sortProducts(
    brand ? listed.filter((product) => product.brand === brand) : listed,
    order
  )
  const showTools = listed.length >= TOOLS_FROM || brands.length > 1
  const shownProducts = products.slice(0, visibleCount)
  const remainingCount = products.length - visibleCount
  const availableFavoriteProducts = (allProducts ?? []).filter(
    (product) =>
      favoriteIds.includes(product.id) &&
      product.is_active &&
      (cartItems.find((item) => item.product.id === product.id)?.quantity ?? 0) <
        getMaxQuantity(product) &&
      !getAvailableFrom(product)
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

  // Buscando, los resultados van arriba de todo
  const showHero = IS_CLASSIC && !query && config !== null

  if (isLoading) {
    return <CatalogLoadingState />
  }

  return (
    <>
      <Header
        products={allProducts ?? []}
        search={search}
        onSearchChange={handleSearchChange}
        onProductSelect={handleProductSelect}
      />
      <div className={styles.page}>
        {/* Banner promocional (antes quedaba oculto detras del header fijo) */}
        <BannerStrip />
        <OrderInProgress />

        {showHero ? (
          <StoreHero
            onShop={() => catalogSectionRef.current?.scrollIntoView({ behavior: 'smooth' })}
          />
        ) : (
          <>
            {/* Aviso de cierre */}
            {!(isAppActive && isStoreOpen) && <ClosedNotice reopensAt={reopensAt} />}
            <WithdrawalLink />
          </>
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
                className={`${styles.categoryBtn} ${selectedCategory === null && !query ? styles.categoryBtnActive : ''}`}
                onClick={() => selectCategory(null)}
              >
                Todos
              </button>
              <button
                className={`${styles.categoryBtn} ${selectedCategory === FAVORITES_FILTER && !query ? styles.categoryBtnActive : ''}`}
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
                      className={`${styles.categoryBtn} ${selectedCategory === cat.id && !query ? styles.categoryBtnActive : ''}`}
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

        {showHero && selectedCategory === null && <FeaturedProducts {...productActions} />}

        {/* Catálogo */}
        <section className={styles.section} ref={catalogSectionRef}>
          {query ? (
            <div className={styles.sectionHeadingRow}>
              <h2 className={styles.sectionTitle}>Resultados para “{query}”</h2>
              <button type="button" className={styles.addAllFavoritesButton} onClick={clearSearch}>
                Quitar búsqueda
              </button>
            </div>
          ) : selectedCategory === FAVORITES_FILTER ? (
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
          {!productsLoading && showTools && (
            <div className={styles.tools}>
              <span className={styles.toolsCount} role="status">
                {products.length} {products.length === 1 ? 'producto' : 'productos'}
              </span>
              <select
                className={styles.toolsSelect}
                value={order ?? ''}
                onChange={(event) => setFilter('orden', event.target.value)}
                aria-label="Ordenar"
              >
                <option value="">Ordenar</option>
                {showPrices && <option value="precio">Menor precio</option>}
                {showPrices && <option value="precio-desc">Mayor precio</option>}
                <option value="novedades">Novedades</option>
              </select>
              {brands.length > 1 && (
                <select
                  className={styles.toolsSelect}
                  value={brand ?? ''}
                  onChange={(event) => setFilter('marca', event.target.value)}
                  aria-label="Filtrar por marca"
                >
                  <option value="">Marcas</option>
                  {brands.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
          {productsLoading ? (
            <ProductSkeletonGrid />
          ) : !shownProducts.length ? (
            query ? (
              <PerroOlfateando
                title="No encontramos ese producto"
                text="Probá con otra palabra o mirá las categorías."
              />
            ) : selectedCategory === FAVORITES_FILTER ? (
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
                    isNew={newProductIds.has(p.id)}
                    availableFrom={getAvailableFrom(p)}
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
                  onClick={() => setVisible({ key: filterKey, count: visibleCount + PAGE_SIZE })}
                >
                  Ver más productos ({remainingCount})
                </button>
              )}
            </>
          )}
        </section>

        {showHero && <StoreData />}

        <StickyCartBar />
      </div>
      {toastProduct && <CartToast message={toastProduct} secondary={toastSecondary} />}
      <OpenProductSheet
        handleProductAdded={handleProductAdded}
        handleShareProduct={handleShareProduct}
      />
      {IS_CLASSIC && <MediaContentCarousel />}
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

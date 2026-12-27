import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import StorePage from './pages/StorePage'
import CheckoutPage from './pages/CheckoutPage'
import OrderTrackingPage from './pages/OrderTrackingPage'
import PrivacyPage from './pages/PrivacyPage'
import TermsPage from './pages/TermsPage'
import WithdrawalPage from './pages/WithdrawalPage'
import NotFoundPage from './pages/NotFoundPage'
import { IS_CLASSIC } from './lib/storefront'

function ScrollToTop() {
  const { pathname } = useLocation()

  const previous = useRef(pathname)

  useEffect(() => {
    // Abrir o cerrar la ficha de un producto no mueve la página de atrás
    const sheet = [pathname, previous.current].some((path) => path.startsWith('/producto/'))
    previous.current = pathname
    if (!sheet) window.scrollTo(0, 0)
  }, [pathname])

  return <Outlet />
}

function CatalogRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

export const router = createBrowserRouter([
  {
    element: <ScrollToTop />,
    children: [
      {
        // Una sola página para las tres: al abrir la ficha, la de atrás no se vuelve a montar
        element: <StorePage />,
        children: [
          { path: '/', element: null },
          { path: '/producto/:id', element: null },
          ...(IS_CLASSIC ? [] : [{ path: '/productos', element: null }]),
        ],
      },
      // En la clásica, los enlaces al catálogo de la animada siguen andando
      ...(IS_CLASSIC ? [{ path: '/productos', element: <CatalogRedirect /> }] : []),
      {
        path: '/checkout',
        element: <CheckoutPage />,
      },
      {
        path: '/pedido/:id',
        element: <OrderTrackingPage />,
      },
      {
        path: '/privacidad',
        element: <PrivacyPage />,
      },
      {
        path: '/terminos',
        element: <TermsPage />,
      },
      {
        path: '/arrepentimiento',
        element: <WithdrawalPage />,
      },
      {
        path: '*',
        element: <NotFoundPage />,
      },
    ],
  },
])

import { createBrowserRouter, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import CatalogPage from './pages/CatalogPage'
import CheckoutPage from './pages/CheckoutPage'
import OrderTrackingPage from './pages/OrderTrackingPage'
import PrivacyPage from './pages/PrivacyPage'
import TermsPage from './pages/TermsPage'
import WithdrawalPage from './pages/WithdrawalPage'
import NotFoundPage from './pages/NotFoundPage'

function ScrollToTop() {
  const { pathname } = useLocation()

  const previous = useRef(pathname)

  useEffect(() => {
    // Abrir o cerrar la ficha de un producto no mueve el catálogo
    const sheet = [pathname, previous.current].some((path) => path.startsWith('/producto/'))
    previous.current = pathname
    if (!sheet) window.scrollTo(0, 0)
  }, [pathname])

  return <Outlet />
}

export const router = createBrowserRouter([
  {
    element: <ScrollToTop />,
    children: [
      {
        path: '/',
        element: <CatalogPage />,
        // La ficha la dibuja el catálogo, que así no se vuelve a montar
        children: [{ path: 'producto/:id', element: null }],
      },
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

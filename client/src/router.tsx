import { createBrowserRouter, Outlet, useLocation } from 'react-router-dom'
import { useEffect } from 'react'
import CatalogPage from './pages/CatalogPage'
import CheckoutPage from './pages/CheckoutPage'
import OrderTrackingPage from './pages/OrderTrackingPage'
import PrivacyPage from './pages/PrivacyPage'
import TermsPage from './pages/TermsPage'
import WithdrawalPage from './pages/WithdrawalPage'
import NotFoundPage from './pages/NotFoundPage'

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo(0, 0)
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

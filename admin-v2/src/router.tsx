import { createBrowserRouter, Navigate } from 'react-router-dom'
import LoginPage from './pages/LoginPage'
import NotFoundPage from './pages/NotFoundPage'
import ProtectedRoute from './components/ProtectedRoute'
import AdminLayout from './components/AdminLayout'

// Cada sección se carga recién al entrar, para no bajar todo el admin (y xlsx) de una
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({
  Component: (await load()).default,
})

export const router = createBrowserRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <AdminLayout />
      </ProtectedRoute>
    ),
    children: [
      {
        index: true,
        lazy: page(() => import('./pages/HomePage')),
      },
      {
        path: 'orders',
        lazy: page(() => import('./pages/OrdersPage')),
      },
      {
        path: 'orders/listas',
        lazy: page(() => import('./pages/ReadyOrdersPage')),
      },
      {
        path: 'orders/historial',
        lazy: page(() => import('./pages/OrderHistoryPage')),
      },
      {
        path: 'orders/:id',
        lazy: page(() => import('./pages/OrderPage')),
      },
      {
        path: 'categories',
        lazy: page(() => import('./pages/CategoriesPage')),
      },
      {
        path: 'products',
        lazy: page(() => import('./pages/ProductsPage')),
      },
      {
        path: 'products/nuevo',
        lazy: page(() => import('./pages/ProductPage')),
      },
      {
        path: 'products/:id',
        lazy: page(() => import('./pages/ProductPage')),
      },
      {
        path: 'stock',
        lazy: page(() => import('./pages/StockPage')),
      },
      {
        path: 'stock/movimientos',
        lazy: page(() => import('./pages/StockMovementsPage')),
      },
      {
        path: 'precios',
        lazy: page(() => import('./pages/PricesPage')),
      },
      {
        path: 'precios/historial',
        lazy: page(() => import('./pages/PriceHistoryPage')),
      },
      {
        path: 'vidriera',
        lazy: page(() => import('./pages/ShowcasePage')),
      },
      {
        path: 'customers',
        lazy: page(() => import('./pages/CustomersPage')),
      },
      {
        path: 'customers/:id',
        lazy: page(() => import('./pages/CustomerPage')),
      },
      {
        path: 'reportes',
        lazy: page(() => import('./pages/ReportsPage')),
      },
      {
        path: 'settings',
        lazy: page(() => import('./pages/SettingsSchedulesPage')),
      },
      {
        path: 'settings/delivery',
        lazy: page(() => import('./pages/SettingsDeliveryPage')),
      },
      {
        path: 'settings/avisos',
        lazy: page(() => import('./pages/SettingsNotificationsPage')),
      },
      {
        path: 'settings/datos',
        lazy: page(() => import('./pages/SettingsStorePage')),
      },
      {
        path: 'arrepentimientos',
        lazy: page(() => import('./pages/WithdrawalsPage')),
      },
      {
        // La dirección de antes
        path: 'contenido-multimedia',
        element: <Navigate to="/vidriera" replace />,
      },
    ],
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
])

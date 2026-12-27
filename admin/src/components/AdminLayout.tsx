import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { getDistanceSale } from '@jaby/shared'
import { useAuth } from '../hooks/useAuth'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { useWithdrawals } from '../hooks/useWithdrawals'
import {
  CategoriesIcon,
  CustomersIcon,
  DashboardIcon,
  MediaIcon,
  OrdersIcon,
  ProductsIcon,
  ReportsIcon,
  SettingsIcon,
  WithdrawalIcon,
} from './icons'
import styles from './AdminLayout.module.css'

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', exact: true, Icon: DashboardIcon },
  { to: '/orders', label: 'Reservas', exact: false, Icon: OrdersIcon },
  { to: '/products', label: 'Productos', exact: false, Icon: ProductsIcon },
  { to: '/categories', label: 'Categorías', exact: false, Icon: CategoriesIcon },
  { to: '/contenido-multimedia', label: 'Contenido Multimedia', exact: false, Icon: MediaIcon },
  { to: '/customers', label: 'Clientes', exact: false, Icon: CustomersIcon },
  { to: '/arrepentimientos', label: 'Arrepentimientos', exact: false, Icon: WithdrawalIcon },
  { to: '/reportes', label: 'Reportes', exact: false, Icon: ReportsIcon },
  { to: '/settings', label: 'Configuración', exact: false, Icon: SettingsIcon },
] as const

function AdminLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { data: config } = useStoreConfig()
  const { data: withdrawals } = useWithdrawals()
  // Solo para quien vende a distancia, o si ya llegó alguna
  const showWithdrawals = getDistanceSale(config).applies || !!withdrawals?.length
  const navItems = NAV_ITEMS.filter((item) => item.to !== '/arrepentimientos' || showWithdrawals)

  const handleSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className={styles.shell}>
      <div className={styles.mobileBar} aria-hidden="true" />
      <button
        className={styles.hamburger}
        onClick={() => setIsSidebarOpen(true)}
        aria-label="Abrir menú"
      >
        ☰
      </button>

      {isSidebarOpen && <div className={styles.overlay} onClick={() => setIsSidebarOpen(false)} />}

      <aside className={`${styles.sidebar} ${isSidebarOpen ? styles.sidebarOpen : ''}`}>
        <div className={styles.brand}>
          <span className={styles.brandName}>{config?.store_name || 'Tienda'}</span>
          <span className={styles.brandLabel}>Admin</span>
        </div>

        <nav className={styles.nav}>
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              className={({ isActive }) =>
                `${styles.navItem} ${isActive ? styles.navItemActive : ''}`
              }
              onClick={() => setIsSidebarOpen(false)}
            >
              <item.Icon size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className={styles.footer}>
          <span className={styles.userEmail}>{user?.email}</span>
          <button className={styles.signOutButton} onClick={handleSignOut}>
            Salir
          </button>
        </div>
      </aside>

      <main className={styles.main}>
        <Outlet />
      </main>
    </div>
  )
}

export default AdminLayout

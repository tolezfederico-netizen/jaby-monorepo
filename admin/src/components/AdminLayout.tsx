import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useWaitingOrdersCount } from '../hooks/useOrders'
import { useStoreConfig } from '../hooks/useStoreConfig'
import {
  BAR_SECTIONS,
  CUSTOMERS,
  getSection,
  MENU,
  MORE_SECTIONS,
  ORDERS,
  PRICES,
  PRODUCTS,
  REPORTS,
  STOCK,
  type Section,
} from '../lib/sections'
import { hasUnsavedChanges, leaveSafely } from '../lib/unsavedChanges'
import MoreSheet from './MoreSheet'
import SectionHeader from './SectionHeader'
import StoreState from './StoreState'
import styles from './AdminLayout.module.css'

const WITH_HEADER = [ORDERS, STOCK, PRODUCTS, PRICES, CUSTOMERS, REPORTS]

function AdminLayout() {
  const [isMoreOpen, setIsMoreOpen] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)
  const { pathname } = useLocation()
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { data: config } = useStoreConfig()
  const { data: waitingCount = 0 } = useWaitingOrdersCount()

  const closeMore = useCallback(() => setIsMoreOpen(false), [])

  const current = getSection(pathname)
  const signOutNow = async () => {
    setSignOutFailed(false)
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch {
      setSignOutFailed(true)
    }
  }

  const handleSignOut = () => {
    // La pregunta quedaría tapada por la ventana "Más"
    if (hasUnsavedChanges()) closeMore()
    leaveSafely(() => void signOutNow())
  }

  const renderLink = (section: Section, className: string, children?: ReactNode) => (
    <Link
      key={section.to}
      to={section.to}
      className={`${className} ${section === current ? styles.active : ''}`}
      aria-current={section === current ? 'page' : undefined}
      onClick={closeMore}
    >
      {section.label}
      {children}
    </Link>
  )

  // Lo que va en la sección Reservas: las nuevas más las que hay que preparar
  const renderCount = (section: Section) =>
    section.to === '/orders' &&
    waitingCount > 0 && (
      <span className={styles.count}>
        {waitingCount}
        <span className={styles.srOnly}> por atender</span>
      </span>
    )

  const account = (
    <div className={styles.account}>
      {config && <StoreState config={config} />}
      <span className={styles.userEmail}>{user?.email}</span>
      <button type="button" className={styles.signOut} onClick={handleSignOut}>
        Cerrar sesión
      </button>
      {signOutFailed && (
        <p className={styles.signOutError} role="alert">
          No se pudo cerrar la sesión. Revisá la conexión.
        </p>
      )}
    </div>
  )

  return (
    <div className={styles.shell}>
      <aside className={styles.menu}>
        <p className={styles.storeName}>{config?.store_name || 'Tienda'}</p>
        <nav className={styles.groups} aria-label="Secciones">
          {MENU.map((group) => (
            <div key={group.label}>
              <p className={styles.groupLabel}>{group.label}</p>
              {group.sections.map((section) =>
                renderLink(section, styles.menuLink, renderCount(section))
              )}
            </div>
          ))}
        </nav>
        {account}
      </aside>

      <main className={styles.main}>
        <div className={styles.content}>
          {/* Inicio y las ya rehechas tienen su propio encabezado */}
          {current && current.to !== '/' && !WITH_HEADER.includes(current) && (
            <SectionHeader title={current.label} tabs={current.tabs} />
          )}
          <Outlet />
        </div>
      </main>

      <nav className={styles.bar} aria-label="Secciones">
        {BAR_SECTIONS.map((section) => renderLink(section, styles.barLink, renderCount(section)))}
        <button
          type="button"
          className={`${styles.barLink} ${
            current && MORE_SECTIONS.includes(current) ? styles.active : ''
          }`}
          aria-haspopup="dialog"
          onClick={() => setIsMoreOpen(true)}
        >
          Más
        </button>
      </nav>

      {isMoreOpen && (
        <MoreSheet onClose={closeMore}>
          <nav aria-label="Más secciones">
            {MORE_SECTIONS.map((section) => renderLink(section, styles.moreLink))}
          </nav>
          {account}
        </MoreSheet>
      )}

      <ScrollRestoration />
    </div>
  )
}

export default AdminLayout

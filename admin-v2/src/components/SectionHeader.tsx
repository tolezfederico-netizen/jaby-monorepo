import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import type { Tab } from '../lib/sections'
import styles from './SectionHeader.module.css'

interface SectionHeaderProps {
  title: string
  tabs?: readonly (Tab & { count?: number })[]
  /** Una línea debajo del título. */
  summary?: string
  /** A la derecha del título; en el celular, debajo. */
  aside?: ReactNode
}

/** Título de la sección y, si tiene más de una pantalla, sus pestañas. */
function SectionHeader({ title, tabs = [], summary, aside }: SectionHeaderProps) {
  const nav = useRef<HTMLElement>(null)
  const { pathname } = useLocation()
  const tabCount = tabs.length

  // En el celular puede haber quedado fuera de la vista
  useEffect(() => {
    const active = nav.current?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav.current && active) {
      nav.current.scrollLeft = active.offsetLeft - nav.current.offsetLeft - 48
    }
  }, [pathname, tabCount])

  return (
    <header className={styles.header}>
      <div className={styles.top}>
        <div>
          <h1 className={styles.title}>{title}</h1>
          {summary && <p className={styles.summary}>{summary}</p>}
        </div>
        {aside}
      </div>
      {tabs.length > 1 && (
        <nav ref={nav} className={styles.tabs} aria-label={title}>
          {tabs.map((tab) => (
            <NavLink
              key={tab.to}
              to={tab.to}
              end
              className={({ isActive }) => `${styles.tab} ${isActive ? styles.tabActive : ''}`}
            >
              {tab.label}
              {!!tab.count && <span className={styles.count}>{tab.count}</span>}
            </NavLink>
          ))}
        </nav>
      )}
    </header>
  )
}

export default SectionHeader

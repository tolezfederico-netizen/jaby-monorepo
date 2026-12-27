import { Link } from 'react-router-dom'
import { formatCuit, getDistanceSale } from '@jaby/shared'
import { useCategories } from '../hooks/useCategories'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { sellsAlcohol } from '../lib/alcohol'
import styles from './Footer.module.css'

function Footer() {
  const { data: config } = useStoreConfig()
  const { data: categories, isLoading: categoriesLoading } = useCategories()
  const owner = [
    config?.legal_name,
    config?.tax_id && `CUIT ${formatCuit(config.tax_id)}`,
    config?.legal_address,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <div className={styles.footerTop}>
          <div className={styles.brand}>
            <p className={styles.brandName}>{config?.store_name}</p>
            <p className={styles.creditText}>{'©'} 2026 · Creado por Garel</p>
          </div>
          <nav className={styles.links} aria-label="Información legal">
            {getDistanceSale(config).applies && (
              <Link to="/arrepentimiento" className={`${styles.footerLink} ${styles.withdrawal}`}>
                Botón de arrepentimiento
              </Link>
            )}
            <Link to="/terminos" className={styles.footerLink}>
              Términos y condiciones
            </Link>
            <Link to="/privacidad" className={styles.footerLink}>
              Política de privacidad
            </Link>
          </nav>
        </div>
        {owner && <p className={styles.owner}>{owner}</p>}
        {!categoriesLoading && sellsAlcohol(categories) && (
          <p className={styles.legalNotice}>
            <span className={styles.ageBadge} aria-hidden="true">
              +18
            </span>
            <span>
              Beber con moderación. Prohibida la venta de bebidas alcohólicas a menores de 18 años.
            </span>
          </p>
        )}
      </div>
    </footer>
  )
}

export default Footer

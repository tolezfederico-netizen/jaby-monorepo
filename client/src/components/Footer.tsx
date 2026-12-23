import { Link } from 'react-router-dom'
import styles from './Footer.module.css'

function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerInner}>
        <div className={styles.footerTop}>
          <div className={styles.brand}>
            <p className={styles.brandName}>Antojos Ya</p>
            <p className={styles.creditText}>{'©'} 2026 · Creado por Garel</p>
          </div>
          <nav className={styles.links} aria-label="Información legal">
            <Link to="/terminos" className={styles.footerLink}>
              Términos y condiciones
            </Link>
            <Link to="/privacidad" className={styles.footerLink}>
              Política de privacidad
            </Link>
          </nav>
        </div>
        <p className={styles.legalNotice}>
          <span className={styles.ageBadge} aria-hidden="true">
            +18
          </span>
          <span>
            Beber con moderación. Prohibida la venta de bebidas alcohólicas a menores de 18 años.
          </span>
        </p>
      </div>
    </footer>
  )
}

export default Footer

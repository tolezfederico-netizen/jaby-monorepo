import { Link } from 'react-router-dom'
import styles from './Footer.module.css'

function Footer() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerBottom}>
        <div className={styles.credits}>
          <p className={styles.creditText}>Creado por Garel</p>
          <Link to="/privacidad" className={styles.creditLink}>
            Política de privacidad
          </Link>
          <Link to="/terminos" className={styles.creditLink}>
            Términos y condiciones
          </Link>
          <p className={styles.creditText}>{'\u00A9'} 2026 Antojos Ya</p>
        </div>
        <p className={styles.creditText}>
          Beber con moderación. Prohibida la venta de bebidas alcohólicas a menores de 18 años.
        </p>
      </div>
    </footer>
  )
}

export default Footer

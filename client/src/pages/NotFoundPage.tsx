import { Link } from 'react-router-dom'
import Footer from '../components/Footer'
import styles from '../components/animations/Esperas.module.css'

// 404: un cartel de "Calle sin salida" que se mece en la esquina
function NotFoundPage() {
  return (
    <div className={styles.notFound} data-anim>
      <main className={styles.notFoundMain}>
        <svg className={styles.notFoundArt} viewBox="0 0 220 200" aria-hidden="true">
          <rect className={styles.nfPole} x="105" y="20" width="10" height="174" rx="3" />
          <g className={styles.nfSignGroup}>
            <rect className={styles.nfSign} x="40" y="24" width="140" height="120" rx="12" />
            <rect className={styles.nfSymbol} x="102" y="58" width="16" height="52" />
            <rect className={styles.nfStop} x="78" y="44" width="64" height="16" rx="3" />
            <text className={styles.nfText} x="110" y="132">
              CALLE SIN SALIDA
            </text>
          </g>
          <path className={styles.nfGround} d="M20 194 H200" />
        </svg>
        <h1 className={styles.notFoundTitle}>Por acá no se llega</h1>
        <p className={styles.notFoundText}>
          La página que buscás no existe o se mudó. Volvé a la cuadra y seguí eligiendo.
        </p>
        <Link to="/" className={styles.notFoundButton}>
          Volver a la tienda
        </Link>
      </main>
      <Footer />
    </div>
  )
}

export default NotFoundPage

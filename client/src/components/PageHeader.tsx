import { useNavigate } from 'react-router-dom'
import styles from './PageHeader.module.css'

function PageHeader({ title }: { title: string }) {
  const navigate = useNavigate()
  return (
    <div className={styles.pageHeader}>
      <button className={styles.backLink} onClick={() => navigate('/')}>
        <span aria-hidden="true">←</span> Volver
      </button>
      <h1 className={styles.title}>{title}</h1>
      <img src="/logo.png" alt="Logo" className={styles.headerLogo} />
    </div>
  )
}

export default PageHeader

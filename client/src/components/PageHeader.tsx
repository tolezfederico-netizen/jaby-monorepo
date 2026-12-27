import { useNavigate } from 'react-router-dom'
import { useStoreConfig } from '../hooks/useStoreConfig'
import styles from './PageHeader.module.css'

/** `backTo`: a dónde lleva "Volver". */
function PageHeader({ title, backTo = '/' }: { title: string; backTo?: string }) {
  const navigate = useNavigate()
  const { data: config } = useStoreConfig()
  return (
    <div className={styles.pageHeader}>
      <button className={styles.backLink} onClick={() => navigate(backTo)}>
        <span aria-hidden="true">←</span> Volver
      </button>
      <h1 className={styles.title}>{title}</h1>
      {config?.logo_url && <img src={config.logo_url} alt="" className={styles.headerLogo} />}
    </div>
  )
}

export default PageHeader

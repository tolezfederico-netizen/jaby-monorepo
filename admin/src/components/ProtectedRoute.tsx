import { Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useIsAdmin } from '../hooks/useIsAdmin'
import styles from './ProtectedRoute.module.css'

interface ProtectedRouteProps {
  children: React.ReactNode
}

// Es solo la pantalla: lo que protege los datos son las policies de la base, con is_admin().
function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, isLoading } = useAuth()
  const { data: isAdmin, isError, isFetching, refetch } = useIsAdmin(user?.id)

  if (isLoading) return null

  if (!user) return <Navigate to="/login" replace />

  if (isAdmin === true) return <>{children}</>

  // LoginPage avisa y cierra la sesión
  if (isAdmin === false) return <Navigate to="/login" replace state={{ accessDenied: true }} />

  // Un corte de conexión no saca a nadie del panel
  if (isError) {
    return (
      <div className={styles.wrapper} role="alert">
        <p>No pudimos verificar tu acceso. Revisá la conexión e intentá de nuevo.</p>
        <button className={styles.button} onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? 'Verificando...' : 'Reintentar'}
        </button>
      </div>
    )
  }

  return (
    <div className={styles.wrapper} role="status">
      <p>Verificando acceso...</p>
    </div>
  )
}

export default ProtectedRoute

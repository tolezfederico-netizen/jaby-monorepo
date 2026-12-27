import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { supabase } from '../lib/supabase'
import styles from './LoginPage.module.css'

function LoginPage() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const { data: config } = useStoreConfig()
  // Lo pone ProtectedRoute cuando la cuenta tiene sesión pero no es administradora
  const accessDenied = useLocation().state?.accessDenied === true

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(
    accessDenied ? 'Esta cuenta no tiene acceso al panel.' : null
  )
  const [isLoading, setIsLoading] = useState(false)

  // Solo en este dispositivo: la cuenta puede tener sesión en otro lado
  useEffect(() => {
    if (accessDenied) void supabase.auth.signOut({ scope: 'local' })
  }, [accessDenied])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setIsLoading(true)

    try {
      await signIn(email, password)
      navigate('/', { replace: true })
    } catch (err) {
      setError('Credenciales incorrectas. Verificá el email y la contraseña.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className={styles.wrapper}>
      <div className={styles.card}>
        <h1 className={styles.title}>{config?.store_name || 'Tienda'}</h1>
        <p className={styles.subtitle}>Panel de administración</p>

        <form onSubmit={handleSubmit} className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="email" className={styles.label}>
              Email
            </label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={styles.input}
              placeholder="admin@tutienda.com"
              autoComplete="email"
              required
              disabled={isLoading}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="password" className={styles.label}>
              Contraseña
            </label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={styles.input}
              placeholder="••••••••"
              autoComplete="current-password"
              required
              disabled={isLoading}
            />
          </div>

          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            className={styles.button}
            disabled={isLoading || !email || !password}
          >
            {isLoading ? 'Ingresando...' : 'Ingresar'}
          </button>
        </form>
      </div>
    </div>
  )
}

export default LoginPage

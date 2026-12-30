import { useState } from 'react'
import { useSetLogo } from '../hooks/useLogo'
import ConfirmModal from './ConfirmModal'
import buttons from '../styles/buttons.module.css'
import styles from './LogoField.module.css'

/** Logo de la tienda. Se guarda solo, sin esperar al botón del formulario. */
function LogoField({ logoUrl }: { logoUrl: string | null }) {
  const setLogo = useSetLogo()
  const [isRemoving, setIsRemoving] = useState(false)
  const busy = setLogo.isPending

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    // Para poder elegir otra vez el mismo archivo
    e.target.value = ''
    if (file) setLogo.mutate({ file, previousUrl: logoUrl })
  }

  return (
    <div className={styles.field}>
      <div className={styles.row}>
        <div className={styles.preview}>
          {logoUrl ? <img src={logoUrl} alt="Logo actual" /> : <span>Sin logo</span>}
        </div>
        <div className={styles.actions}>
          <label className={`${buttons.button} ${busy ? styles.disabled : ''}`}>
            {busy ? 'Guardando...' : logoUrl ? 'Cambiar logo' : 'Subir logo'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className={styles.fileInput}
              onChange={handleFile}
              disabled={busy}
            />
          </label>
          {logoUrl && (
            <button
              type="button"
              className={`${buttons.button} ${buttons.danger}`}
              onClick={() => setIsRemoving(true)}
              disabled={busy}
            >
              Quitar
            </button>
          )}
        </div>
      </div>
      {setLogo.isError ? (
        <span className={styles.error} role="alert">
          No se pudo guardar el logo. Probá de nuevo.
        </span>
      ) : (
        <span className={styles.hint}>
          Mejor en PNG con fondo transparente. Sin logo, la tienda muestra solo el nombre.
        </span>
      )}

      {isRemoving && (
        <ConfirmModal
          title="Quitar logo"
          message="¿Quitar el logo de la tienda?"
          confirmLabel="Quitar"
          isDanger={true}
          onConfirm={() => {
            setIsRemoving(false)
            setLogo.mutate({ file: null, previousUrl: logoUrl })
          }}
          onCancel={() => setIsRemoving(false)}
        />
      )}
    </div>
  )
}

export default LogoField

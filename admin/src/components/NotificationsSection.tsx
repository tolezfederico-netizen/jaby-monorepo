import { useEffect, useRef, useState } from 'react'
import type { NotificationDeviceType } from '@jaby/shared'
import { useQueryClient } from '@tanstack/react-query'
import { useNotificationSettings } from '../hooks/useNotifications'
import {
  activateThisDevice,
  deactivateThisDevice,
  getNotificationSupport,
} from '../lib/notifications'
import { supabase } from '../lib/supabase'
import ConfirmModal from './ConfirmModal'
import { AlertIcon, BellIcon, CheckCircleIcon } from './icons'
// Es una sección más de Configuración: usa sus mismos estilos
import page from '../pages/SettingsPage.module.css'
import styles from './NotificationsSection.module.css'

const UNSUPPORTED_HELP = {
  needs_install:
    'En iPhone y iPad primero agregá el panel a la pantalla de inicio: en Safari tocá Compartir y después "Agregar a inicio". Abrilo desde ese ícono, ingresá y volvé a esta pantalla.',
  unsupported:
    'Este navegador no recibe notificaciones. Probá con Chrome o Edge actualizados, o desde el celular.',
}

// La misma regla que controla la base (notification_config.email)
const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i

/** Cada cambio se aplica en el momento: no hay botón de guardar. */
function NotificationsSection() {
  const queryClient = useQueryClient()
  const { data: settings, isLoading, isError, refetch } = useNotificationSettings()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [deviceToRemove, setDeviceToRemove] = useState<NotificationDeviceType | null>(null)
  const sectionRef = useRef<HTMLElement>(null)
  const support = getNotificationSupport()
  const savedEmail = settings?.email

  useEffect(() => {
    if (savedEmail !== undefined) setEmail(savedEmail)
  }, [savedEmail])

  // Se llega con #avisos desde el inicio. Recién con todo cargado se sabe dónde queda la sección.
  useEffect(() => {
    if (!isLoading && window.location.hash === '#avisos') sectionRef.current?.scrollIntoView()
  }, [isLoading])

  /** `action` devuelve un mensaje de error, o null si salió bien. */
  const run = async (action: () => Promise<string | null>, successMessage: string) => {
    setBusy(true)
    setError(null)
    setSuccess(null)
    const failure = await action().catch(() => 'Algo salió mal. Intentá de nuevo.')
    await refetch()
    void queryClient.invalidateQueries({ queryKey: ['admin', 'notifications', 'broken'] })
    setBusy(false)
    if (failure) setError(failure)
    else setSuccess(successMessage)
  }

  const sendTest = async (body: Record<string, string>, failure: string) => {
    const { error: sendError } = await supabase.functions.invoke('notify-new-order', { body })
    return sendError ? failure : null
  }

  const handleActivate = () => {
    if (!settings) return
    void run(
      () => activateThisDevice(settings.publicKey),
      'Listo: este dispositivo ya recibe los avisos. Tocá "Probar" para ver uno.'
    )
  }

  const handleTestDevice = (device: NotificationDeviceType) =>
    run(
      () =>
        sendTest(
          { action: 'test_device', device_id: device.id },
          'No se pudo enviar el aviso de prueba. Si se repite, quitá el dispositivo y activalo de nuevo.'
        ),
      'Aviso de prueba enviado. Tiene que llegar en unos segundos.'
    )

  const handleRemove = () => {
    const device = deviceToRemove
    if (!device) return
    setDeviceToRemove(null)
    void run(async () => {
      if (device.id === settings?.thisDeviceId) await deactivateThisDevice()
      const { error: deleteError } = await supabase
        .from('notification_devices')
        .delete()
        .eq('id', device.id)
      return deleteError ? 'No se pudo quitar el dispositivo. Intentá de nuevo.' : null
    }, 'Dispositivo quitado.')
  }

  const trimmedEmail = email.trim()

  const handleSaveEmail = (e: React.FormEvent) => {
    e.preventDefault()
    if (trimmedEmail && !EMAIL_REGEX.test(trimmedEmail)) {
      setSuccess(null)
      setError('Revisá el email: no parece válido.')
      return
    }
    void run(
      async () => {
        const { data, error: saveError } = await supabase
          .from('notification_config')
          .update({ email: trimmedEmail || null })
          .eq('singleton', true)
          .select('email')
        return saveError || data.length !== 1
          ? 'No se pudo guardar el email. Intentá de nuevo.'
          : null
      },
      trimmedEmail ? 'Email guardado.' : 'Ya no se manda el email.'
    )
  }

  const handleTestEmail = () =>
    run(
      () => sendTest({ action: 'test_email' }, 'No se pudo enviar el email de prueba.'),
      'Email de prueba enviado. Si no lo ves, fijate en spam.'
    )

  return (
    <section
      ref={sectionRef}
      id="avisos"
      className={`${page.section} ${page.sectionWide} ${styles.section}`}
    >
      <header className={`${page.sectionHeader} ${page.headerCenter}`}>
        <span className={page.sectionIcon}>
          <BellIcon size={20} />
        </span>
        <div>
          <h2 className={page.sectionTitle}>Aviso de reserva nueva</h2>
          <p className={page.sectionDesc}>
            Te llega una notificación aunque tengas el panel cerrado. Puede tardar hasta un minuto.
          </p>
        </div>
      </header>

      <div className={`${page.formBody} ${styles.body}`}>
        {isLoading && <p className={page.hint}>Cargando...</p>}

        {!settings && isError && (
          <>
            <span className={page.errorText} role="alert">
              <AlertIcon size={16} />
              No se pudieron cargar los avisos.
            </span>
            <button type="button" className={styles.secondaryButton} onClick={() => refetch()}>
              Reintentar
            </button>
          </>
        )}

        {settings && (
          <>
            {settings.devices.length > 0 && (
              <ul className={styles.devices}>
                {settings.devices.map((device) => (
                  <li key={device.id} className={styles.device}>
                    <span className={styles.deviceInfo}>
                      <strong>
                        {device.name}
                        {device.id === settings.thisDeviceId && ' (este dispositivo)'}
                      </strong>
                      <small>
                        Activado el {new Date(device.created_at).toLocaleDateString('es-AR')}
                      </small>
                    </span>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      onClick={() => handleTestDevice(device)}
                      disabled={busy}
                    >
                      Probar
                    </button>
                    <button
                      type="button"
                      className={styles.removeButton}
                      onClick={() => setDeviceToRemove(device)}
                      disabled={busy}
                    >
                      Quitar
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {!settings.thisDeviceId &&
              (support === 'ok' ? (
                <button
                  type="button"
                  className={page.saveButton}
                  onClick={handleActivate}
                  disabled={busy}
                >
                  {busy ? 'Un momento...' : 'Avisarme en este dispositivo'}
                </button>
              ) : (
                <p className={styles.help}>{UNSUPPORTED_HELP[support]}</p>
              ))}

            {settings.emailAvailable && (
              <form onSubmit={handleSaveEmail} className={`${page.field} ${styles.email}`}>
                <label className={page.label} htmlFor="notification-email">
                  También por email (opcional)
                </label>
                <div className={styles.emailRow}>
                  <input
                    id="notification-email"
                    type="text"
                    inputMode="email"
                    autoComplete="email"
                    maxLength={254}
                    className={page.input}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Ej: vos@gmail.com"
                    disabled={busy}
                  />
                  {trimmedEmail !== settings.email ? (
                    <button type="submit" className={styles.secondaryButton} disabled={busy}>
                      Guardar
                    </button>
                  ) : (
                    settings.email && (
                      <button
                        type="button"
                        className={styles.secondaryButton}
                        onClick={handleTestEmail}
                        disabled={busy}
                      >
                        Probar
                      </button>
                    )
                  )}
                </div>
                <span className={page.hint}>
                  Sirve de respaldo si la notificación no llega. Dejalo vacío para no recibirlo.
                </span>
              </form>
            )}

            <div className={page.status} aria-live="polite">
              {error && (
                <span className={page.errorText}>
                  <AlertIcon size={16} />
                  {error}
                </span>
              )}
              {success && (
                <span className={page.successText}>
                  <CheckCircleIcon size={16} />
                  {success}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {deviceToRemove && (
        <ConfirmModal
          title="Quitar dispositivo"
          message={
            deviceToRemove.id === settings?.thisDeviceId
              ? 'Este dispositivo no va a recibir más avisos de reservas nuevas.'
              : `"${deviceToRemove.name}" no va a recibir más avisos de reservas nuevas.`
          }
          confirmLabel="Quitar"
          isDanger={true}
          onConfirm={handleRemove}
          onCancel={() => setDeviceToRemove(null)}
        />
      )}
    </section>
  )
}

export default NotificationsSection

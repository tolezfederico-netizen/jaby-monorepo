import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { NotificationDeviceType, StoreConfigType } from '@jaby/shared'
import { Block, BlockForm, EditButton, Field, Value } from '../components/Block'
import ConfigGate from '../components/ConfigGate'
import ConfirmModal from '../components/ConfirmModal'
import LoadError from '../components/LoadError'
import { useDraft } from '../hooks/useDraft'
import { useEditing, type Editing } from '../hooks/useEditing'
import { useNotificationSettings } from '../hooks/useNotifications'
import { useUpdateStoreConfig } from '../hooks/useStoreConfig'
import { useToast } from '../hooks/useToast'
import {
  activateThisDevice,
  deactivateThisDevice,
  getNotificationSupport,
} from '../lib/notifications'
import { reviewNotificationEmail, reviewThreshold } from '../lib/settings'
import { supabase } from '../lib/supabase'
import block from '../components/Block.module.css'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'

const UNSUPPORTED_HELP = {
  needs_install:
    'En iPhone y iPad primero agregá el panel a la pantalla de inicio: en Safari tocá Compartir y después "Agregar a inicio". Abrilo desde ese ícono, ingresá y volvé a esta pantalla.',
  unsupported:
    'Este navegador no recibe notificaciones. Probá con Chrome o Edge actualizados, o desde el celular.',
}

function SettingsNotificationsPage() {
  const { editing, dialog } = useEditing()

  return (
    <>
      <NewOrderBlocks editing={editing} />
      <ConfigGate>
        {(config) => (
          <Block title="Stock bajo" help="Solo para los productos con stock cargado.">
            {editing.openId === 'threshold' ? (
              <ThresholdForm config={config} editing={editing} />
            ) : (
              <Value
                actions={
                  <EditButton editing={editing} id="threshold" of="el aviso de stock bajo" />
                }
              >
                <strong>
                  {config.low_stock_threshold === 1
                    ? 'Cuando queda 1'
                    : `Cuando quedan ${config.low_stock_threshold} o menos`}
                </strong>
                <p className={block.soft}>
                  El inicio te avisa y la tienda muestra “Últimas unidades”.
                </p>
              </Value>
            )}
          </Block>
        )}
      </ConfigGate>
      {dialog}
    </>
  )
}

/** Los avisos de una reserva nueva: por dispositivo y por email. */
function NewOrderBlocks({ editing }: { editing: Editing }) {
  const queryClient = useQueryClient()
  const showToast = useToast()
  const { data: settings, isError, refetch } = useNotificationSettings()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ in: 'devices' | 'email'; message: string } | null>(null)
  const [deviceToRemove, setDeviceToRemove] = useState<NotificationDeviceType | null>(null)
  const support = getNotificationSupport()

  /** `action` devuelve un mensaje de error, o null si salió bien. */
  const run = async (
    where: 'devices' | 'email',
    action: () => Promise<string | null>,
    success: string
  ) => {
    setBusy(true)
    setError(null)
    const failure = await action().catch(() => 'Algo salió mal. Intentá de nuevo.')
    await refetch()
    void queryClient.invalidateQueries({ queryKey: ['admin', 'notifications', 'broken'] })
    setBusy(false)
    if (failure) setError({ in: where, message: failure })
    else showToast(success)
  }

  const sendTest = async (body: Record<string, string>, failure: string) => {
    const { error: sendError } = await supabase.functions.invoke('notify-new-order', { body })
    return sendError ? failure : null
  }

  const handleActivate = () => {
    if (!settings) return
    void run(
      'devices',
      () => activateThisDevice(settings.publicKey),
      'Listo: este dispositivo ya recibe los avisos.'
    )
  }

  const handleTestDevice = (device: NotificationDeviceType) =>
    run(
      'devices',
      () =>
        sendTest(
          { action: 'test_device', device_id: device.id },
          'No se pudo enviar el aviso de prueba. Si se repite, quitá el dispositivo y activalo de nuevo.'
        ),
      'Aviso de prueba enviado. Llega en unos segundos.'
    )

  const handleRemove = () => {
    const device = deviceToRemove
    if (!device) return
    setDeviceToRemove(null)
    void run(
      'devices',
      async () => {
        if (device.id === settings?.thisDeviceId) await deactivateThisDevice()
        const { error: deleteError } = await supabase
          .from('notification_devices')
          .delete()
          .eq('id', device.id)
        return deleteError ? 'No se pudo quitar el dispositivo. Intentá de nuevo.' : null
      },
      'Dispositivo quitado.'
    )
  }

  const handleTestEmail = () =>
    run(
      'email',
      () => sendTest({ action: 'test_email' }, 'No se pudo enviar el email de prueba.'),
      'Email de prueba enviado. Si no lo ves, fijate en spam.'
    )

  const saveEmail = async ({ email }: { email: string | null }) => {
    const { data, error: saveError } = await supabase
      .from('notification_config')
      .update({ email })
      .eq('singleton', true)
      .select('email')
    if (saveError || data.length !== 1) throw new Error('No se guardó el email')
    await refetch()
  }

  const renderError = (where: 'devices' | 'email') =>
    error?.in === where && (
      <p className={fields.error} role="alert">
        {error.message}
      </p>
    )

  return (
    <>
      <Block
        title="Reserva nueva"
        help="Una notificación en el celular o la compu, aunque tengas el panel cerrado. Puede tardar un minuto."
      >
        {settings ? (
          <>
            {settings.devices.map((device) => (
              <div key={device.id} className={block.item}>
                <Value
                  actions={
                    <>
                      <button
                        type="button"
                        className={buttons.button}
                        aria-label={`Probar ${device.name}`}
                        onClick={() => void handleTestDevice(device)}
                        disabled={busy}
                      >
                        Probar
                      </button>
                      <button
                        type="button"
                        className={`${buttons.button} ${buttons.danger}`}
                        aria-label={`Quitar ${device.name}`}
                        onClick={() => setDeviceToRemove(device)}
                        disabled={busy}
                      >
                        Quitar
                      </button>
                    </>
                  }
                >
                  <strong>
                    {device.name}
                    {device.id === settings.thisDeviceId && ' (este dispositivo)'}
                  </strong>
                  <p className={block.soft}>
                    Activado el {new Date(device.created_at).toLocaleDateString('es-AR')}
                  </p>
                </Value>
              </div>
            ))}
            {!settings.thisDeviceId && (
              <div className={block.item}>
                {support === 'ok' ? (
                  <button
                    type="button"
                    className={`${buttons.button} ${buttons.primary}`}
                    onClick={handleActivate}
                    disabled={busy}
                  >
                    {busy ? 'Un momento...' : 'Avisarme en este dispositivo'}
                  </button>
                ) : (
                  <p className={block.soft}>{UNSUPPORTED_HELP[support]}</p>
                )}
              </div>
            )}
            {renderError('devices')}
          </>
        ) : isError ? (
          <LoadError message="No se pudieron cargar los avisos." onRetry={() => void refetch()} />
        ) : (
          <p role="status">Cargando...</p>
        )}
      </Block>

      {settings?.emailAvailable && (
        <Block title="También por email" help="De respaldo, por si la notificación no llega.">
          {editing.openId === 'email' ? (
            <EmailForm email={settings.email} editing={editing} onSave={saveEmail} />
          ) : (
            <Value
              actions={
                <>
                  {settings.email && (
                    <button
                      type="button"
                      className={buttons.button}
                      aria-label="Probar el email"
                      onClick={() => void handleTestEmail()}
                      disabled={busy}
                    >
                      Probar
                    </button>
                  )}
                  <EditButton editing={editing} id="email" of="el email" />
                </>
              }
            >
              <strong>{settings.email || 'No se manda'}</strong>
            </Value>
          )}
          {renderError('email')}
        </Block>
      )}

      {deviceToRemove && (
        <ConfirmModal
          title="Quitar dispositivo"
          message={
            deviceToRemove.id === settings?.thisDeviceId
              ? 'Este dispositivo no va a recibir más avisos de reservas nuevas.'
              : `"${deviceToRemove.name}" no va a recibir más avisos de reservas nuevas.`
          }
          confirmLabel="Quitar"
          isDanger
          onConfirm={handleRemove}
          onCancel={() => setDeviceToRemove(null)}
        />
      )}
    </>
  )
}

interface EmailFormProps {
  email: string
  editing: Editing
  onSave: (changes: { email: string | null }) => Promise<void>
}

function EmailForm({ email, editing, onSave }: EmailFormProps) {
  const { draft, change, isDirty } = useDraft({ email })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewNotificationEmail(draft)}
      onSave={onSave}
    >
      <Field
        label="Email"
        name="email"
        inputMode="email"
        autoComplete="email"
        maxLength={254}
        placeholder="Ej: vos@gmail.com"
        help="Dejalo vacío para no recibirlo."
        value={draft.email}
        onChange={(next) => change({ email: next })}
      />
    </BlockForm>
  )
}

function ThresholdForm({ config, editing }: { config: StoreConfigType; editing: Editing }) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({ threshold: String(config.low_stock_threshold) })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewThreshold(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <div className={block.pairShort}>
        <Field
          label="Avisar cuando queden"
          name="threshold"
          type="number"
          min="1"
          max="99"
          help="Con esa cantidad o menos."
          value={draft.threshold}
          onChange={(threshold) => change({ threshold })}
        />
      </div>
    </BlockForm>
  )
}

export default SettingsNotificationsPage

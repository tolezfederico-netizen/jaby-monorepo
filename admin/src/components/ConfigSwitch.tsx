import { useState } from 'react'
import { useUpdateStoreConfig } from '../hooks/useStoreConfig'
import { useToast } from '../hooks/useToast'
import fields from '../styles/fields.module.css'
import Switch from './Switch'

interface ConfigSwitchProps {
  field: 'delivery_enabled' | 'show_prices'
  isOn: boolean
  /** Para el lector de pantalla: qué prende. */
  label: string
  /** Qué pasó al prenderlo y al apagarlo. */
  messages: { on: string; off: string }
  /** Por qué no se puede prender todavía. */
  blocked?: string
}

/** Un sí o no de la configuración: se guarda al tocarlo. */
function ConfigSwitch({ field, isOn, label, messages, blocked }: ConfigSwitchProps) {
  const updateConfig = useUpdateStoreConfig()
  const showToast = useToast()
  const [error, setError] = useState<string | null>(null)

  const handleChange = async () => {
    if (!isOn && blocked) {
      setError(blocked)
      return
    }
    setError(null)
    try {
      await updateConfig.mutateAsync({ [field]: !isOn })
      showToast(isOn ? messages.off : messages.on)
    } catch {
      setError('No se pudo guardar. Revisá la conexión e intentá de nuevo.')
    }
  }

  return (
    <>
      <Switch
        isOn={isOn}
        text={isOn ? 'Prendido' : 'Apagado'}
        label={label}
        disabled={updateConfig.isPending}
        onChange={() => void handleChange()}
      />
      {error && (
        <p className={fields.error} role="alert">
          {error}
        </p>
      )}
    </>
  )
}

export default ConfigSwitch

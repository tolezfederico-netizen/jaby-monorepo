import type { StoreConfigType } from '@jaby/shared'
import { getArgentinaNow } from '@jaby/shared'
import { useSetDeliveryPaused } from '../hooks/useStoreConfig'
import { useToast } from '../hooks/useToast'
import { getCutText } from '../lib/storeState'
import buttons from '../styles/buttons.module.css'

/** Cortar el delivery por hoy, o reponerlo. No toca si el comercio ofrece delivery. */
function DeliveryCutButton({ config }: { config: StoreConfigType }) {
  const setPaused = useSetDeliveryPaused()
  const showToast = useToast()
  const isCut = getCutText(config, getArgentinaNow()) !== null

  const handleClick = async () => {
    try {
      const delivery_paused_until = await setPaused.mutateAsync(!isCut)
      showToast(
        getCutText({ ...config, delivery_paused_until }, getArgentinaNow()) ??
          'Volvió el delivery, en su horario de siempre.',
        { isLong: !isCut }
      )
    } catch (error) {
      showToast((error as Error).message, { isLong: true })
    }
  }

  return (
    <button
      type="button"
      className={buttons.button}
      onClick={() => void handleClick()}
      disabled={setPaused.isPending}
    >
      {setPaused.isPending
        ? 'Guardando...'
        : isCut
          ? 'Volver a hacer delivery'
          : 'Cortar el delivery por hoy'}
    </button>
  )
}

export default DeliveryCutButton

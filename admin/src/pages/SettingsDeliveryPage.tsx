import type { KeyboardEvent } from 'react'
import type { StoreConfigType } from '@jaby/shared'
import { Block, BlockForm, EditButton, Field, Value } from '../components/Block'
import ConfigGate from '../components/ConfigGate'
import ConfigSwitch from '../components/ConfigSwitch'
import DeliveryCutButton from '../components/DeliveryCutButton'
import { CloseIcon } from '../components/icons'
import ScheduleEditor from '../components/ScheduleEditor'
import ScheduleLines from '../components/ScheduleLines'
import { useArgentinaNow } from '../hooks/useArgentinaNow'
import { useDraft } from '../hooks/useDraft'
import { useEditing, type Editing } from '../hooks/useEditing'
import { useUpdateStoreConfig } from '../hooks/useStoreConfig'
import { formatPrice } from '../lib/prices'
import {
  addZone,
  canEnableDelivery,
  reviewDeliveryCosts,
  reviewDeliverySchedule,
  reviewZones,
} from '../lib/settings'
import { getCutText } from '../lib/storeState'
import block from '../components/Block.module.css'
import buttons from '../styles/buttons.module.css'
import fields from '../styles/fields.module.css'

interface PartProps {
  config: StoreConfigType
  editing: Editing
}

function SettingsDeliveryPage() {
  const { editing, dialog } = useEditing()
  const now = useArgentinaNow()

  return (
    <ConfigGate>
      {(config) => {
        const isEnabled = config.delivery_enabled
        const cost = config.delivery_cost
        const minimum = config.delivery_minimum_order
        const zones = config.delivery_coverage_zones
        return (
          <>
            <Block title="Envío a domicilio" help="Además del retiro en el local.">
              <ConfigSwitch
                field="delivery_enabled"
                isOn={isEnabled}
                label="Ofrecer envío a domicilio"
                messages={{
                  on: 'La tienda ya ofrece delivery.',
                  off: 'La tienda ofrece solo retiro.',
                }}
                blocked={
                  canEnableDelivery(config.delivery_schedule)
                    ? undefined
                    : 'Primero cargá el horario de delivery, acá abajo.'
                }
              />
              <p className={block.soft}>
                {isEnabled
                  ? 'El cliente elige entre retirar y recibir en su casa.'
                  : 'La tienda solo ofrece retiro. Podés dejar lo demás cargado para después.'}
              </p>
            </Block>

            {isEnabled && (
              <Block title="Por hoy" help="Si hoy no llegás con los envíos. Vuelve solo.">
                <Value actions={<DeliveryCutButton config={config} />}>
                  {getCutText(config, now) ?? 'El delivery sigue su horario.'}
                </Value>
              </Block>
            )}

            <Block
              title="Horario de delivery"
              help="El local también tiene que estar abierto en ese horario."
            >
              {editing.openId === 'hours' ? (
                <HoursForm config={config} editing={editing} />
              ) : (
                <Value
                  actions={<EditButton editing={editing} id="hours" of="el horario de delivery" />}
                >
                  <ScheduleLines schedule={config.delivery_schedule} />
                </Value>
              )}
            </Block>

            <Block title="Costo y mínimo" help="El costo se suma al total de la reserva.">
              {editing.openId === 'costs' ? (
                <CostsForm config={config} editing={editing} />
              ) : (
                <Value
                  actions={<EditButton editing={editing} id="costs" of="el costo y el mínimo" />}
                >
                  <dl className={block.lines}>
                    <div>
                      <dt>Envío</dt>
                      <dd>{cost === 0 ? 'Gratis' : formatPrice(cost)}</dd>
                    </div>
                    <div>
                      <dt>Mínimo</dt>
                      <dd>{minimum === 0 ? 'Sin mínimo' : formatPrice(minimum)}</dd>
                    </div>
                  </dl>
                </Value>
              )}
            </Block>

            <Block title="Zonas" help="Hasta dónde llegás.">
              {editing.openId === 'zones' ? (
                <ZonesForm config={config} editing={editing} />
              ) : (
                <Value actions={<EditButton editing={editing} id="zones" of="las zonas" />}>
                  {zones.length === 0 ? (
                    <>
                      <strong>Sin zonas cargadas</strong>
                      <p className={block.soft}>Se envía a cualquier zona.</p>
                    </>
                  ) : (
                    zones.join(', ')
                  )}
                </Value>
              )}
            </Block>
            {dialog}
          </>
        )
      }}
    </ConfigGate>
  )
}

function HoursForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({ schedule: config.delivery_schedule })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewDeliverySchedule(draft.schedule, config.delivery_enabled)}
      onSave={updateConfig.mutateAsync}
    >
      <ScheduleEditor
        name="Horario de delivery"
        schedule={draft.schedule}
        onChange={(schedule) => change({ schedule })}
        disabled={updateConfig.isPending}
      />
    </BlockForm>
  )
}

function CostsForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({
    cost: String(config.delivery_cost),
    minimum: String(config.delivery_minimum_order),
  })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewDeliveryCosts(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <div className={block.pairShort}>
        <Field
          label="Costo de envío"
          name="cost"
          type="number"
          min="0"
          step="any"
          help="Con 0, es gratis."
          value={draft.cost}
          onChange={(cost) => change({ cost })}
        />
        <Field
          label="Monto mínimo"
          name="minimum"
          type="number"
          min="0"
          step="any"
          help="Con 0, no hay mínimo."
          value={draft.minimum}
          onChange={(minimum) => change({ minimum })}
        />
      </div>
    </BlockForm>
  )
}

function ZonesForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({ zones: config.delivery_coverage_zones, text: '' })
  const added = addZone(draft.zones, draft.text)

  const handleAdd = () => {
    if (added) change({ zones: added, text: '' })
  }

  // Enter suma la zona en vez de guardar todo
  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || !added) return
    event.preventDefault()
    handleAdd()
  }

  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewZones(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <div onKeyDown={handleKeyDown}>
        <Field
          label="Agregar una zona"
          name="zone"
          placeholder="Ej: Banfield"
          autoComplete="off"
          enterKeyHint="done"
          value={draft.text}
          onChange={(text) => change({ text })}
        />
      </div>
      <button
        type="button"
        className={`${buttons.button} ${block.plain} ${block.start}`}
        onClick={handleAdd}
        disabled={!added}
      >
        Agregar
      </button>
      {draft.zones.length > 0 && (
        <ul className={block.tags}>
          {draft.zones.map((zone) => (
            <li key={zone} className={block.tag}>
              {zone}
              <button
                type="button"
                onClick={() => change({ zones: draft.zones.filter((item) => item !== zone) })}
                aria-label={`Quitar ${zone}`}
              >
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className={fields.help}>Sin ninguna zona, se envía a cualquier lado.</p>
    </BlockForm>
  )
}

export default SettingsDeliveryPage

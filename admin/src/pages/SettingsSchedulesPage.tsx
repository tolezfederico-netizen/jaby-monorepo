import { Link, Navigate, useLocation } from 'react-router-dom'
import type { StoreConfigType } from '@jaby/shared'
import { Block, BlockForm, EditButton, Field, Value } from '../components/Block'
import ConfigGate from '../components/ConfigGate'
import ScheduleEditor from '../components/ScheduleEditor'
import ScheduleLines from '../components/ScheduleLines'
import Switch from '../components/Switch'
import { useCategories } from '../hooks/useCategories'
import { useDraft } from '../hooks/useDraft'
import { useEditing, type Editing } from '../hooks/useEditing'
import { useUpdateStoreConfig } from '../hooks/useStoreConfig'
import { reviewAlcohol, reviewBusinessSchedule, toAlcoholHours } from '../lib/settings'
import fields from '../styles/fields.module.css'
import block from '../components/Block.module.css'

interface PartProps {
  config: StoreConfigType
  editing: Editing
}

function SettingsSchedulesPage() {
  const { editing, dialog } = useEditing()
  const { data: categories } = useCategories()
  // Un comercio sin alcohol no necesita este bloque
  const sellsAlcohol = categories?.some((c) => (c.age_restriction ?? 'alcohol') === 'alcohol')
  const undefinedCount = categories?.filter((c) => !c.age_restriction).length ?? 0

  const { hash } = useLocation()

  // La dirección que usa el admin de antes
  if (hash === '#avisos') return <Navigate to="/settings/avisos" replace />

  return (
    <ConfigGate>
      {(config) => (
        <>
          <Block title="Horario de atención" help="Fuera de este horario no entran reservas.">
            {editing.openId === 'hours' ? (
              <HoursForm config={config} editing={editing} />
            ) : (
              <Value
                actions={<EditButton editing={editing} id="hours" of="el horario de atención" />}
              >
                <ScheduleLines schedule={config.business_schedule} />
              </Value>
            )}
          </Block>

          {sellsAlcohol && (
            <Block
              title="Venta de alcohol"
              help="Fuera de este horario no se pueden reservar bebidas alcohólicas."
            >
              {undefinedCount > 0 && (
                <p className={block.soft}>
                  Se aplica solo a las categorías marcadas con alcohol.{' '}
                  {undefinedCount === 1 ? 'Hay 1 sin definir' : `Hay ${undefinedCount} sin definir`}
                  : <Link to="/categories">revisar Categorías</Link>.
                </p>
              )}
              {editing.openId === 'alcohol' ? (
                <AlcoholForm config={config} editing={editing} />
              ) : (
                <Value
                  actions={
                    <EditButton
                      editing={editing}
                      id="alcohol"
                      of="el horario de venta de alcohol"
                    />
                  }
                >
                  <dl className={block.lines}>
                    <AlcoholLine
                      label="Retiro"
                      open={config.alcohol_pickup_open}
                      close={config.alcohol_pickup_close}
                    />
                    <AlcoholLine
                      label="Delivery"
                      open={config.alcohol_delivery_open}
                      close={config.alcohol_delivery_close}
                    />
                  </dl>
                </Value>
              )}
            </Block>
          )}
          {dialog}
        </>
      )}
    </ConfigGate>
  )
}

function HoursForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({ schedule: config.business_schedule })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewBusinessSchedule(draft.schedule)}
      onSave={updateConfig.mutateAsync}
    >
      <p className={fields.help}>
        Si cerrás después de la medianoche, cargalo en el día en que abrís: viernes de 20:00 a
        02:00.
      </p>
      <ScheduleEditor
        name="Horario de atención"
        schedule={draft.schedule}
        onChange={(schedule) => change({ schedule })}
        disabled={updateConfig.isPending}
      />
    </BlockForm>
  )
}

interface AlcoholLineProps {
  label: string
  open?: string | null
  close?: string | null
}

function AlcoholLine({ label, open, close }: AlcoholLineProps) {
  const hours = toAlcoholHours(open, close)
  return (
    <div>
      <dt>{label}</dt>
      <dd>{hours.isLimited ? `De ${hours.open} a ${hours.close}` : 'Sin límite de horario'}</dd>
    </div>
  )
}

const MODALITIES = [
  { key: 'pickup', title: 'Limitar el retiro en el local' },
  { key: 'delivery', title: 'Limitar el delivery' },
] as const

function AlcoholForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({
    pickup: toAlcoholHours(config.alcohol_pickup_open, config.alcohol_pickup_close),
    delivery: toAlcoholHours(config.alcohol_delivery_open, config.alcohol_delivery_close),
  })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewAlcohol(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <p className={fields.help}>
        El horario permitido depende de tu localidad y puede cambiar en verano: confirmalo en tu
        municipio.
      </p>
      {MODALITIES.map(({ key, title }) => {
        const hours = draft[key]
        return (
          <div key={key}>
            <Switch
              isOn={hours.isLimited}
              text={title}
              onChange={() => change({ [key]: { ...hours, isLimited: !hours.isLimited } })}
            />
            {hours.isLimited && (
              <div className={block.pairShort}>
                <Field
                  label="Desde"
                  name={`${key}-open`}
                  type="time"
                  required
                  value={hours.open}
                  onChange={(open) => change({ [key]: { ...hours, open } })}
                />
                <Field
                  label="Hasta"
                  name={`${key}-close`}
                  type="time"
                  required
                  value={hours.close}
                  onChange={(close) => change({ [key]: { ...hours, close } })}
                />
              </div>
            )}
          </div>
        )
      })}
    </BlockForm>
  )
}

export default SettingsSchedulesPage

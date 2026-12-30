import type { BannerUpdateType } from '@jaby/shared'
import { useBanner, useUpdateBanner } from '../hooks/useBanner'
import { useDraft } from '../hooks/useDraft'
import type { Editing } from '../hooks/useEditing'
import { BANNER_MAX_LENGTH, reviewBanner } from '../lib/settings'
import { Block, BlockForm, EditButton, Field, Value } from './Block'
import LoadError from './LoadError'
import Switch from './Switch'
import fields from '../styles/fields.module.css'
import block from './Block.module.css'
import styles from './BannerBlock.module.css'

/** El mensaje destacado de la tienda. */
function BannerBlock({ editing }: { editing: Editing }) {
  const { data: banner, isError, refetch } = useBanner()

  return (
    <Block title="Banner" help="Un mensaje destacado arriba del catálogo.">
      {banner === undefined ? (
        isError ? (
          <LoadError message="No se pudo cargar el banner." onRetry={() => void refetch()} />
        ) : (
          <p role="status">Cargando...</p>
        )
      ) : editing.openId === 'banner' ? (
        <BannerForm
          initial={{ text: banner?.text ?? '', is_active: banner?.is_active ?? false }}
          editing={editing}
        />
      ) : (
        <Value actions={<EditButton editing={editing} id="banner" of="el banner" />}>
          {banner?.text ? (
            <>
              <Preview text={banner.text} isActive={banner.is_active} />
              <p className={block.soft}>
                {banner.is_active ? 'Los clientes lo están viendo.' : 'Apagado: no se ve.'}
              </p>
            </>
          ) : (
            <>
              <strong>Sin mensaje</strong>
              <p className={block.soft}>Los clientes no ven ningún banner.</p>
            </>
          )}
        </Value>
      )}
    </Block>
  )
}

function Preview({ text, isActive }: { text: string; isActive: boolean }) {
  return <div className={`${styles.preview} ${isActive ? '' : styles.off}`}>{text}</div>
}

interface BannerFormProps {
  initial: { text: string; is_active: boolean }
  editing: Editing
}

function BannerForm({ initial, editing }: BannerFormProps) {
  const updateBanner = useUpdateBanner()
  const { draft, change, isDirty } = useDraft(initial)
  const text = draft.text.trim()
  return (
    <BlockForm<BannerUpdateType>
      editing={editing}
      isDirty={isDirty}
      review={() => reviewBanner(draft)}
      onSave={updateBanner.mutateAsync}
    >
      <Field
        label="Mensaje"
        name="text"
        maxLength={BANNER_MAX_LENGTH}
        placeholder="Ej: ¡2x1 solo por hoy!"
        help={`${draft.text.length}/${BANNER_MAX_LENGTH} caracteres`}
        value={draft.text}
        onChange={(next) => change({ text: next })}
      />
      <Switch
        isOn={draft.is_active}
        text="Mostrarlo en la tienda"
        onChange={() => change({ is_active: !draft.is_active })}
      />
      <div className={fields.field}>
        <span className={fields.label}>Así se ve en la tienda</span>
        <Preview
          text={text || 'Tu mensaje va a aparecer acá'}
          isActive={draft.is_active && !!text}
        />
      </div>
    </BlockForm>
  )
}

export default BannerBlock

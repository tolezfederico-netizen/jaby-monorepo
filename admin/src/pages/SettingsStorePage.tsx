import { formatCuit, formatPhone, getDistanceSale } from '@jaby/shared'
import type { StoreConfigType } from '@jaby/shared'
import { Block, BlockForm, EditButton, Field, Value } from '../components/Block'
import ConfigGate from '../components/ConfigGate'
import ConfigSwitch from '../components/ConfigSwitch'
import LogoField from '../components/LogoField'
import { useDraft } from '../hooks/useDraft'
import { useEditing, type Editing } from '../hooks/useEditing'
import { useUpdateStoreConfig } from '../hooks/useStoreConfig'
import { reviewContact, reviewName, reviewOwner, reviewSocial } from '../lib/settings'
import block from '../components/Block.module.css'

interface PartProps {
  config: StoreConfigType
  editing: Editing
}

function SettingsStorePage() {
  const { editing, dialog } = useEditing()

  return (
    <ConfigGate>
      {(config) => {
        const place = [config.neighborhood, config.municipality].filter(Boolean).join(', ')
        const hasOwner = config.legal_name || config.tax_id || config.legal_address
        const isOwnerMissing =
          getDistanceSale(config).applies &&
          !(config.legal_name && config.tax_id && config.legal_address)
        return (
          <>
            <Block title="Nombre" help="El que ven los clientes en la tienda.">
              {editing.openId === 'name' ? (
                <NameForm config={config} editing={editing} />
              ) : (
                <Value actions={<EditButton editing={editing} id="name" of="el nombre" />}>
                  <strong>{config.store_name}</strong>
                </Value>
              )}
            </Block>

            <Block title="Logo" help="Se guarda apenas elegís el archivo.">
              <LogoField logoUrl={config.logo_url ?? null} />
            </Block>

            <Block title="Contacto" help="A dónde te escriben y dónde retiran.">
              {editing.openId === 'contact' ? (
                <ContactForm config={config} editing={editing} />
              ) : (
                <Value actions={<EditButton editing={editing} id="contact" of="el contacto" />}>
                  <strong>{formatPhone(config.whatsapp_number)}</strong>
                  <p>{config.address}</p>
                  {place && <p className={block.soft}>{place}</p>}
                </Value>
              )}
            </Block>

            <Block title="Redes" help="Son opcionales.">
              {editing.openId === 'social' ? (
                <SocialForm config={config} editing={editing} />
              ) : (
                <Value actions={<EditButton editing={editing} id="social" of="las redes" />}>
                  <dl className={block.lines}>
                    <div>
                      <dt>Instagram</dt>
                      <dd>{config.instagram_url || 'Sin cargar'}</dd>
                    </div>
                    <div>
                      <dt>TikTok</dt>
                      <dd>{config.tiktok_username || 'Sin cargar'}</dd>
                    </div>
                  </dl>
                </Value>
              )}
            </Block>

            <Block title="Precios a la vista" help="Si se muestran en la tienda.">
              <ConfigSwitch
                field="show_prices"
                isOn={config.show_prices}
                label="Mostrar los precios en la tienda"
                messages={{
                  on: 'La tienda muestra los precios.',
                  off: 'La tienda ya no muestra los precios.',
                }}
              />
              <p className={block.soft}>
                {config.show_prices
                  ? 'Los clientes ven los precios.'
                  : 'Los clientes no ven los precios.'}
              </p>
            </Block>

            <Block title="Datos del titular" help="Van al pie de la tienda y en los Términos.">
              {isOwnerMissing && (
                <>
                  <span className={block.pending}>Falta completar</span>
                  <p className={block.soft}>
                    Con delivery o pago online, la ley pide mostrar razón social, CUIT y domicilio.
                  </p>
                </>
              )}
              {editing.openId === 'owner' ? (
                <OwnerForm config={config} editing={editing} />
              ) : (
                <Value
                  actions={<EditButton editing={editing} id="owner" of="los datos del titular" />}
                >
                  {hasOwner || config.contact_email ? (
                    <>
                      <strong>{config.legal_name || 'Sin razón social'}</strong>
                      <p>{config.tax_id ? `CUIT ${formatCuit(config.tax_id)}` : 'Sin CUIT'}</p>
                      <p>{config.legal_address || 'Sin domicilio'}</p>
                      <p>{config.contact_email}</p>
                    </>
                  ) : (
                    <strong>Sin cargar</strong>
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

function NameForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({ store_name: config.store_name })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewName(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <Field
        label="Nombre del local"
        name="store_name"
        value={draft.store_name}
        onChange={(store_name) => change({ store_name })}
      />
    </BlockForm>
  )
}

function ContactForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({
    whatsapp_number: formatPhone(config.whatsapp_number),
    address: config.address,
    neighborhood: config.neighborhood ?? '',
    municipality: config.municipality ?? '',
  })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewContact(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <div className={block.pair}>
        <Field
          label="WhatsApp"
          name="whatsapp_number"
          inputMode="tel"
          placeholder="11 2345-6789"
          value={draft.whatsapp_number}
          onChange={(whatsapp_number) => change({ whatsapp_number })}
        />
        <Field
          label="Dirección"
          name="address"
          value={draft.address}
          onChange={(address) => change({ address })}
        />
        <Field
          label="Barrio (opcional)"
          name="neighborhood"
          value={draft.neighborhood}
          onChange={(neighborhood) => change({ neighborhood })}
        />
        <Field
          label="Municipio (opcional)"
          name="municipality"
          value={draft.municipality}
          onChange={(municipality) => change({ municipality })}
        />
      </div>
    </BlockForm>
  )
}

function SocialForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({
    instagram: config.instagram_url ?? '',
    tiktok: config.tiktok_username ?? '',
  })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewSocial(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <div className={block.pair}>
        <Field
          label="Instagram (opcional)"
          name="instagram"
          autoCapitalize="none"
          placeholder="@tulocal"
          help="El usuario o el enlace."
          value={draft.instagram}
          onChange={(instagram) => change({ instagram })}
        />
        <Field
          label="TikTok (opcional)"
          name="tiktok"
          autoCapitalize="none"
          placeholder="@tulocal"
          value={draft.tiktok}
          onChange={(tiktok) => change({ tiktok })}
        />
      </div>
    </BlockForm>
  )
}

function OwnerForm({ config, editing }: PartProps) {
  const updateConfig = useUpdateStoreConfig()
  const { draft, change, isDirty } = useDraft({
    legal_name: config.legal_name ?? '',
    tax_id: config.tax_id ? formatCuit(config.tax_id) : '',
    legal_address: config.legal_address ?? '',
    contact_email: config.contact_email ?? '',
  })
  return (
    <BlockForm
      editing={editing}
      isDirty={isDirty}
      review={() => reviewOwner(draft)}
      onSave={updateConfig.mutateAsync}
    >
      <div className={block.pair}>
        <Field
          label="Nombre o razón social"
          name="legal_name"
          maxLength={160}
          value={draft.legal_name}
          onChange={(legal_name) => change({ legal_name })}
        />
        <Field
          label="CUIT"
          name="tax_id"
          inputMode="numeric"
          placeholder="20-12345678-9"
          maxLength={15}
          value={draft.tax_id}
          onChange={(tax_id) => change({ tax_id })}
        />
        <Field
          label="Domicilio"
          name="legal_address"
          maxLength={200}
          value={draft.legal_address}
          onChange={(legal_address) => change({ legal_address })}
        />
        <Field
          label="Correo de atención (opcional)"
          name="contact_email"
          type="email"
          maxLength={254}
          value={draft.contact_email}
          onChange={(contact_email) => change({ contact_email })}
        />
      </div>
    </BlockForm>
  )
}

export default SettingsStorePage

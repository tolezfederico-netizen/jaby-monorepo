import { formatCuit } from '@jaby/shared'

interface Owner {
  legal_name?: string | null
  tax_id?: string | null
  legal_address?: string | null
  contact_email?: string | null
}

/** Quién está detrás de la tienda. Sin datos cargados en Configuración, no muestra nada. */
function OwnerData({ config }: { config: Owner | null | undefined }) {
  if (!config?.legal_name && !config?.tax_id && !config?.legal_address) return null

  return (
    <ul>
      {config.legal_name && <li>Titular: {config.legal_name}</li>}
      {config.tax_id && <li>CUIT: {formatCuit(config.tax_id)}</li>}
      {config.legal_address && <li>Domicilio: {config.legal_address}</li>}
      {config.contact_email && (
        <li>
          Correo de atención: <a href={`mailto:${config.contact_email}`}>{config.contact_email}</a>
        </li>
      )}
    </ul>
  )
}

export default OwnerData

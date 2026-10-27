import { Link, useNavigate } from 'react-router-dom'
import { toWhatsAppNumber } from '@jaby/shared'
import { useStoreConfig } from '../hooks/useStoreConfig'
import Footer from '../components/Footer'
import styles from './PrivacyPage.module.css'

// Modelo de reserva: el sitio no vende ni cobra; la compraventa se celebra con el pago y la entrega
function TermsPage() {
  const navigate = useNavigate()
  const { data: config } = useStoreConfig()
  const storeName = config?.store_name || 'Antojos Ya'
  const hasDelivery = config?.delivery_enabled ?? false
  const whatsapp = toWhatsAppNumber(config?.whatsapp_number)
  const contactUrl = whatsapp ? `https://wa.me/${whatsapp}` : null

  return (
    <>
      <div className={styles.page}>
        <button className={styles.backLink} onClick={() => navigate(-1)}>
          <span aria-hidden="true">←</span> Volver
        </button>
        <h1 className={styles.title}>Términos y condiciones</h1>
        <p className={styles.updated}>Última actualización: octubre de 2026</p>

        <h2>Qué es este sitio</h2>
        <p>
          Este sitio es el catálogo de {storeName} (el "Local"). Sirve para armar una reserva de
          productos y enviársela al Local por WhatsApp. En el sitio no se venden productos ni se
          cobra: no hay pagos online.
        </p>

        <h2>La reserva</h2>
        <ul>
          <li>
            La reserva es una solicitud para que el Local te separe los productos. No te obliga a
            pagar ni a retirarlos.
          </li>
          <li>
            El Local confirma la reserva por WhatsApp. Hasta esa confirmación, la reserva puede no
            estar disponible.
          </li>
          <li>
            La compraventa se celebra recién con el pago y la entrega, con los productos a la vista:
            en el Local si elegís retirar
            {hasDelivery ? ', o en tu domicilio si elegís delivery' : ''}.
          </li>
          <li>Si no vas a retirarla, avisanos por WhatsApp: cancelarla no tiene costo.</li>
        </ul>

        <h2>Precios y disponibilidad</h2>
        <ul>
          <li>Las reservas están sujetas a la disponibilidad de stock del Local.</li>
          <li>
            Los precios publicados son los vigentes al momento de la reserva y se mantienen hasta el
            retiro o la entrega acordados con el Local.
          </li>
          <li>
            Si un precio publicado tiene un error evidente (por ejemplo, un cero de menos), ese
            precio no obliga al Local. Te lo vamos a avisar antes del pago y vas a poder cancelar la
            reserva sin costo.
          </li>
          <li>
            Si un producto se agotó, te avisamos por WhatsApp y podés cambiarlo o quitarlo de la
            reserva.
          </li>
        </ul>

        {hasDelivery && (
          <>
            <h2>Delivery</h2>
            <p>
              El delivery está disponible en las zonas, horarios y condiciones (costo de envío y
              monto mínimo) que informa el sitio al momento de la reserva. El pago se hace al
              recibir los productos, que podés revisar antes de pagar.
            </p>
          </>
        )}

        <h2>Bebidas alcohólicas</h2>
        <p>
          La venta de bebidas alcohólicas a menores de 18 años está prohibida (Ley N° 24.788). Para
          reservar tenés que declarar que sos mayor de edad, y al momento del retiro
          {hasDelivery ? ' o de la entrega' : ''} se puede pedir tu documento. No se entregan
          bebidas alcohólicas a menores de 18 años.
        </p>

        <h2>Datos personales</h2>
        <p>
          Cómo usamos los datos que nos dejás al reservar está explicado en la{' '}
          <Link to="/privacidad">Política de privacidad</Link>.
        </p>

        <h2>Contacto</h2>
        <p>
          Por cualquier consulta sobre una reserva
          {contactUrl ? (
            <>
              , escribinos por{' '}
              <a href={contactUrl} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
            </>
          ) : (
            ', comunicate con el Local'
          )}
          {config?.address ? ` o acercate a ${config.address}` : ''}.
        </p>

        <h2>Cambios en estos términos</h2>
        <p>
          El Local puede actualizar estos términos. A cada reserva se le aplican los vigentes al
          momento de enviarla.
        </p>
      </div>
      <Footer />
    </>
  )
}

export default TermsPage

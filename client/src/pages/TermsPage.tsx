import { Link, useNavigate } from 'react-router-dom'
import { getDistanceSale, toWhatsAppNumber } from '@jaby/shared'
import { useCategories } from '../hooks/useCategories'
import { useStoreConfig } from '../hooks/useStoreConfig'
import { getAlcoholHours, sellsAlcohol } from '../lib/alcohol'
import { isOnlinePaymentAvailable } from '../lib/onlinePayment'
import Footer from '../components/Footer'
import OwnerData from '../components/OwnerData'
import styles from './PrivacyPage.module.css'

// El texto depende de lo que tenga activo el comercio (pago online y delivery): revisar las cuatro
// combinaciones al cambiarlo. Es un borrador hasta la revisión legal (docs/CONSULTA-LEGAL.md).
// Lo de mayores de 18 depende de cómo estén marcadas las categorías (lib/alcohol.ts).
// Sin pago online ni delivery, el sitio solo toma reservas: la compraventa se celebra en el local.
function TermsPage() {
  const navigate = useNavigate()
  const { data: config, isLoading: configLoading } = useStoreConfig()
  const { data: categories, isLoading: categoriesLoading } = useCategories()
  const isLoading = configLoading || categoriesLoading
  const storeName = config?.store_name || 'el comercio'
  const hasDelivery = config?.delivery_enabled ?? false
  const paysOnline = isOnlinePaymentAvailable(config, 'pickup')
  const paysDeliveryOnline = hasDelivery && isOnlinePaymentAvailable(config, 'delivery')
  const sale = getDistanceSale(config)
  const alcoholHours = [
    { label: 'retiro', hours: getAlcoholHours(config, 'pickup') },
    { label: 'delivery', hours: hasDelivery ? getAlcoholHours(config, 'delivery') : null },
  ]
    .filter(({ hours }) => hours)
    .map(({ label, hours }) => `para ${label}, de ${hours?.open} a ${hours?.close}`)
    .join('; ')
  const whatsapp = toWhatsAppNumber(config?.whatsapp_number)
  const contactUrl = whatsapp ? `https://wa.me/${whatsapp}` : null

  return (
    <>
      <div className={styles.page}>
        <button className={styles.backLink} onClick={() => navigate(-1)}>
          <span aria-hidden="true">←</span> Volver
        </button>
        <h1 className={styles.title}>Términos y condiciones</h1>
        <p className={styles.updated}>Última actualización: diciembre de 2026</p>

        {isLoading ? (
          <p role="status">Cargando…</p>
        ) : (
          <>
            <h2>Qué es este sitio</h2>
            <p>
              Este sitio es el catálogo de {storeName} (el "Local"). Sirve para armar una reserva de
              productos
              {paysOnline
                ? ' y enviársela al Local. Podés pagarla en el momento con Mercado Pago o pagarla después.'
                : ' y enviársela al Local por WhatsApp. En el sitio no se cobra: no hay pagos online.'}
            </p>
            <OwnerData config={config} />

            <h2>La reserva</h2>
            <ul>
              <li>
                {paysOnline
                  ? 'Si elegís pagar después, la reserva es una solicitud para que el Local te separe los productos. No te obliga a pagar ni a retirarlos.'
                  : 'La reserva es una solicitud para que el Local te separe los productos. No te obliga a pagar ni a retirarlos.'}
              </li>
              <li>
                El Local confirma la reserva por WhatsApp. Hasta esa confirmación, la reserva puede
                no estar disponible.
              </li>
              <li>
                {paysOnline ? 'Sin pago online, la' : 'La'} compraventa se celebra recién con el
                pago y la entrega, con los productos a la vista: en el Local si elegís retirar
                {hasDelivery ? ', o en tu domicilio si elegís delivery' : ''}.
              </li>
              <li>
                Si no pagaste y no vas a {hasDelivery ? 'retirarla o recibirla' : 'retirarla'},
                avisanos por WhatsApp: cancelarla no tiene costo.
              </li>
            </ul>

            {paysOnline && (
              <>
                <h2>Pago online con Mercado Pago</h2>
                <ul>
                  <li>
                    El pago se hace en Mercado Pago, en pesos argentinos y con los medios que la
                    plataforma ofrezca. El Local no recibe ni guarda los datos de tu tarjeta.
                  </li>
                  <li>
                    Tenés 15 minutos desde que enviás la reserva para pagar. Si no pagás a tiempo,
                    se cancela sola.
                  </li>
                  <li>
                    La compra se hace a distancia cuando se acredita el pago, y queda sujeta a que
                    el Local confirme que puede cumplirla. Si no puede (por ejemplo, porque un
                    producto se agotó), la cancela y te devuelve todo lo que pagaste.
                  </li>
                  <li>
                    Si el pago se acredita cuando la reserva ya se canceló, el Local se comunica con
                    vos para devolverte el dinero o resolverlo como acuerden.
                  </li>
                </ul>
              </>
            )}

            {hasDelivery && (
              <>
                <h2>Delivery</h2>
                <p>
                  El delivery está disponible en las zonas, horarios y condiciones (costo de envío y
                  monto mínimo) que informa el sitio al momento de la reserva.{' '}
                  {paysDeliveryOnline
                    ? 'Podés pagarlo online o al recibir los productos.'
                    : 'El pago se hace al recibir los productos, que podés revisar antes de pagar.'}
                </p>
              </>
            )}

            <h2>Precios y disponibilidad</h2>
            <ul>
              <li>Las reservas están sujetas a la disponibilidad de stock del Local.</li>
              <li>
                Los precios publicados son los vigentes al momento de la reserva y se mantienen
                hasta el retiro o la entrega acordados con el Local.
              </li>
              <li>
                Si un precio publicado tiene un error evidente (por ejemplo, un cero de menos), ese
                precio no obliga al Local. Te lo vamos a avisar antes
                {paysOnline
                  ? ' de entregarte los productos y vas a poder cancelar la reserva sin costo, con devolución de lo que hayas pagado.'
                  : ' del pago y vas a poder cancelar la reserva sin costo.'}
              </li>
              <li>
                Si un producto se agotó, te avisamos por WhatsApp y podés cambiarlo o quitarlo de la
                reserva.
              </li>
            </ul>

            {sale.applies && (
              <>
                <h2>Derecho de arrepentimiento</h2>
                <p>
                  {sale.scope}, podés arrepentirte de la compra dentro de los 10 días corridos desde
                  que {sale.receives} los productos o desde que se celebró el contrato, lo último
                  que ocurra, sin dar explicaciones y sin costo (artículo 34 de la Ley 24.240 y
                  artículos 1110 a 1116 del Código Civil y Comercial).
                </p>
                <ul>
                  <li>
                    Usá el <Link to="/arrepentimiento">Botón de arrepentimiento</Link>. No hace
                    falta que te registres ni que hagas otro trámite: en el momento recibís un
                    código que identifica tu solicitud.
                  </li>
                  <li>
                    El Local se comunica con vos por WhatsApp para coordinar la devolución. Tenés
                    que poner los productos a su disposición, y los gastos de devolverlos corren por
                    su cuenta.
                  </li>
                  <li>
                    Te devuelven lo que hayas pagado, incluido el envío, por el mismo medio de pago
                    o por el que acuerden.
                  </li>
                  <li>
                    No alcanza a lo que ya se usó o consumió, a los productos que se echan a perder
                    con rapidez ni a las demás excepciones que fija la ley.
                  </li>
                </ul>
              </>
            )}

            {sellsAlcohol(categories) && (
              <>
                <h2>Bebidas alcohólicas</h2>
                <p>
                  La venta de bebidas alcohólicas a menores de 18 años está prohibida (Ley N°
                  24.788). Para reservarlas tenés que declarar que sos mayor de edad, y al momento
                  del retiro
                  {hasDelivery ? ' o de la entrega' : ''} se puede pedir tu documento. No se
                  entregan bebidas alcohólicas a menores de 18 años.
                  {alcoholHours && ` Se pueden reservar en este horario: ${alcoholHours}.`}
                </p>
              </>
            )}

            {categories?.some((category) => category.age_restriction === 'adults') && (
              <>
                <h2>Otros productos para mayores de 18</h2>
                <p>
                  Hay otros productos, como los cigarrillos, que se venden solo a mayores de 18
                  años. Para reservarlos tenés que declarar que sos mayor de edad, y al entregarlos
                  se puede pedir tu documento.
                </p>
              </>
            )}

            <h2>Datos personales</h2>
            <p>
              Cómo usamos los datos que nos dejás al reservar está explicado en la{' '}
              <Link to="/privacidad">Política de privacidad</Link>.
            </p>

            <h2>Consultas y reclamos</h2>
            <p>
              Por cualquier consulta o reclamo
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
              {config?.contact_email ? `, a ${config.contact_email}` : ''}
              {config?.address ? ` o acercate a ${config.address}` : ''}. También podés acudir a la
              autoridad de Defensa del Consumidor de tu jurisdicción.
            </p>

            <h2>Cambios en estos términos</h2>
            <p>
              El Local puede actualizar estos términos. A cada reserva se le aplican los vigentes al
              momento de enviarla.
            </p>
          </>
        )}
      </div>
      <Footer />
    </>
  )
}

export default TermsPage

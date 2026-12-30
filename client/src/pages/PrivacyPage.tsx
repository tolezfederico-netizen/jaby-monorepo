import { Link, useNavigate } from 'react-router-dom'
import { getDistanceSale, toWhatsAppNumber } from '@jaby/shared'
import { useStoreConfig } from '../hooks/useStoreConfig'
import Footer from '../components/Footer'
import OwnerData from '../components/OwnerData'
import { isOnlinePaymentAvailable } from '../lib/onlinePayment'
import styles from './PrivacyPage.module.css'

function PrivacyPage() {
  const navigate = useNavigate()
  const { data: config } = useStoreConfig()
  const storeName = config?.store_name || 'el comercio'
  const whatsapp = toWhatsAppNumber(config?.whatsapp_number)
  const contactUrl = whatsapp ? `https://wa.me/${whatsapp}` : null
  const paysOnline = isOnlinePaymentAvailable(config, 'pickup')
  const hasWithdrawal = getDistanceSale(config).applies

  return (
    <>
      <div className={styles.page}>
        <button className={styles.backLink} onClick={() => navigate(-1)}>
          <span aria-hidden="true">←</span> Volver
        </button>
        <h1 className={styles.title}>Política de privacidad</h1>
        <p className={styles.updated}>Última actualización: diciembre de 2026</p>

        <h2>Quién es el responsable</h2>
        <p>
          {storeName} (el "Local") es responsable del tratamiento de los datos personales que se
          recolectan en este sitio.{' '}
          {contactUrl && (
            <>
              Podés contactarnos por{' '}
              <a href={contactUrl} target="_blank" rel="noopener noreferrer">
                WhatsApp
              </a>
              .
            </>
          )}
        </p>
        <OwnerData config={config} />

        <h2>Qué datos recolectamos</h2>
        <p>
          Al enviar una reserva te pedimos tu nombre, tu número de WhatsApp y, si elegís delivery,
          tu dirección. También guardamos el contenido de la reserva, la modalidad elegida y las
          notas que quieras agregar. Los datos del carrito, tus favoritos y el resumen de tu última
          reserva se guardan solo en tu dispositivo.
        </p>
        <p>
          Si marcás "Recordar mis datos en este dispositivo",{' '}
          {config?.delivery_enabled
            ? 'tu nombre, tu WhatsApp y tu dirección'
            : 'tu nombre y tu WhatsApp'}{' '}
          quedan guardados solo en ese dispositivo para completar tu próxima reserva. Cualquiera que
          lo use los puede ver: no lo marques en uno compartido. Los borrás cuando quieras desde la
          pantalla para confirmar una reserva.
        </p>
        <p>
          Cada reserva tiene un enlace propio para seguir su estado. Quien tenga ese enlace puede
          ver el estado, los productos y el total, pero no tu nombre, tu teléfono, tu dirección ni
          tus notas.
        </p>

        {hasWithdrawal && (
          <p>
            Si usás el <Link to="/arrepentimiento">Botón de arrepentimiento</Link>, guardamos tu
            nombre, tu número de WhatsApp, el número de reserva que indiques y la fecha.
          </p>
        )}
        {paysOnline && (
          <p>
            Si pagás online, el pago lo hace Mercado Pago: nosotros guardamos el importe, la fecha y
            el número de operación, nunca los datos de tu tarjeta.
          </p>
        )}

        <h2>Para qué los usamos</h2>
        <ul>
          <li>Gestionar, preparar y entregar tu reserva, y contactarte por ella.</li>
          <li>Llevar un registro de clientes y reservas del Local.</li>
          <li>
            Solo si lo aceptás de forma expresa y opcional al enviar la reserva: enviarte novedades
            y promociones por WhatsApp.
          </li>
        </ul>
        <p>No vendemos tus datos ni los cedemos a terceros con fines propios de ellos.</p>

        <h2>Con quién se comparten</h2>
        <p>
          Usamos proveedores tecnológicos para operar el sitio (alojamiento y base de datos) y
          WhatsApp para comunicarnos con vos. Estos proveedores tratan los datos solo para
          prestarnos el servicio.
          {paysOnline &&
            ' A Mercado Pago le enviamos los productos y los importes de la reserva, no tu nombre, tu teléfono, tu dirección ni tus notas; los datos que cargues allí los trata según sus propias políticas.'}
        </p>

        <h2>Cuánto tiempo los conservamos</h2>
        <p>
          Conservamos tus datos mientras sean necesarios para las finalidades indicadas o hasta que
          pidas su eliminación.
        </p>
        <p>
          Si pedís que los eliminemos, borramos tu ficha de cliente y tu nombre, teléfono, dirección
          y notas de tus reservas. De cada reserva queda solo el registro de fecha, productos y
          montos, sin tus datos. Si tenés una reserva en curso o un pedido de arrepentimiento sin
          resolver, lo hacemos cuando termine. Las copias de seguridad anteriores pueden
          conservarlos hasta que se reemplazan; solo se usan para recuperar el sistema ante una
          falla.
        </p>

        <h2>Tus derechos</h2>
        <p>
          Podés acceder a tus datos, rectificarlos o actualizarlos, y solicitar su supresión, así
          como retirar en cualquier momento el consentimiento para recibir promociones. Escribinos
          {contactUrl ? ' por WhatsApp' : ''} indicando el teléfono con el que hiciste la reserva.
        </p>

        <div className={styles.legal}>
          El titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los
          mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un
          interés legítimo al efecto, conforme lo establecido en el artículo 14, inciso 3 de la Ley
          N° 25.326. La Agencia de Acceso a la Información Pública, en su carácter de Órgano de
          Control de la Ley N° 25.326, tiene la atribución de atender las denuncias y reclamos que
          se interpongan con relación al incumplimiento de las normas sobre protección de datos
          personales.
        </div>
      </div>
      <Footer />
    </>
  )
}

export default PrivacyPage

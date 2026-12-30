# Pago online: definiciones (tarea 4.1)

Lo que hay que saber antes de programar la 4.2 a la 4.7. Documentación de Mercado Pago leída el 25/12/2026. Las preguntas para el abogado están en [CONSULTA-LEGAL.md](CONSULTA-LEGAL.md).

## Se usa la API de preferencias, como en Grow

Mercado Pago ofrece hoy Checkout Pro de dos maneras: con la API de preferencias (`/checkout/preferences`, la de Grow) y con la API de órdenes (`/v1/orders`). Se sigue con **preferencias**:

- Está probada de punta a punta en Grow: pago, abandono, vencimiento y reembolso.
- No tiene aviso de baja ni fecha en las páginas leídas. La guía en español ya muestra primero la de órdenes, así que con el tiempo puede cambiar.
- La dirección del aviso de pago (`notification_url`) viaja en cada preferencia. Con órdenes, según su guía, se carga a mano en el panel: un paso más por comercio.
- La API de órdenes pide el email del comprador, un dato que hoy la tienda no pide.

Para poder cambiar después, lo que habla con Mercado Pago queda solo en las dos funciones. La base guarda estados propios, no los de Mercado Pago.

Lo que sí se da de baja, sin fecha, son los avisos viejos (IPN). No se usan: el webhook atiende solo los de `type=payment` con firma.

## Reglas de cobro

| Tema             | Definición                                                                                                                                                                                                                                         |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interruptores    | `store_config.mercadopago_enabled` y `mercadopago_delivery_enabled`, los dos apagados. El segundo no hace nada sin el primero. Se cambian por SQL al instalar                                                                                      |
| Plazo            | 15 minutos (`payment_expires_at`). La preferencia lleva `expires`, `expiration_date_from` y `expiration_date_to`: la guía pide los tres y Grow manda dos. Con menos de 2 minutos por delante no se abre el pago                                    |
| Cancelación sola | Corre cada minuto y cancela 5 minutos después del plazo. El cliente ve 15 minutos; el margen es para el pago hecho sobre la hora, cuyo aviso llega un poco después                                                                                 |
| Pago tardío      | Probado el 27/12/2026: vencido el plazo, Mercado Pago no deja pagar, aunque la pantalla ya estuviera abierta. Por si igual llega uno: si la reserva ya se canceló, no revive y queda "Para revisar", y el dueño reembolsa o arregla con el cliente |
| Medios           | Sin efectivo ni cajero: se excluyen `ticket` y `atm`. `binary_mode: true`: aprobado o rechazado, nunca pendiente. El dinero en cuenta no se puede excluir. Visto en la 4.7: solo ofrece la cuenta de Mercado Pago y tarjetas                       |
| Envío            | Un renglón más. `shipments.cost` no está disponible para Checkout Pro. Con envío de $0 no va el renglón. La suma, en centavos, tiene que dar `orders.total`                                                                                        |
| Regreso          | `back_urls` al enlace de seguimiento, solo con https. `auto_return: approved` puede tardar hasta 40 segundos y no se puede cambiar: la página de la reserva tiene que servir también si nadie vuelve                                               |
| Datos personales | A Mercado Pago van productos, importes e id de la reserva. Ni nombre, ni teléfono, ni domicilio, ni notas                                                                                                                                          |
| Reembolsos       | Desde el panel de Mercado Pago, hasta 180 días después del pago (dato de la guía de órdenes; confirmarlo para preferencias)                                                                                                                        |

## Webhook

- Responder 200 o 201 en menos de 22 segundos. Si no, reintenta cada 15 minutos y después más espaciado. **Un aviso perdido llega cuando la reserva ya se canceló**: por eso existe "Para revisar".
- Firma: `x-signature` con `ts` y `v1`. Las páginas leídas ya no muestran el texto exacto que se firma. Vale el de Grow, probado con pagos reales de prueba: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
- `notification_url`: https y hasta 248 caracteres. Tiene prioridad sobre la del panel.
- La guía dice que los pagos hechos con credenciales de prueba no mandan avisos. En Grow llegaron, y acá también (26/12/2026), con el Access Token de prueba y una compradora de prueba que paga con saldo.

## Estados

`orders.payment_method`: `on_site` (por defecto) o `mercadopago`.

| `payment_status` | Cuándo                                                          |
| ---------------- | --------------------------------------------------------------- |
| `not_applicable` | Se paga al retirar o al recibir                                 |
| `pending`        | Reserva online creada, sin pago                                 |
| `rejected`       | Último intento rechazado. Se puede reintentar hasta que venza   |
| `approved`       | Pagada. La reserva pasó de `pending_payment` a `pending`        |
| `in_review`      | Se aprobó un pago con la reserva ya cancelada: hay que resolver |
| `refunded`       | Reembolso o contracargo                                         |

El contracargo se guarda como `refunded`, igual que en Grow. Un rechazo tardío nunca pisa un pago aprobado, reembolsado o para revisar.

## Cómo quedó en la base (4.2)

Migración `20261225000000_online_payments.sql`, con sus pruebas en `pruebas-sql/pagos.test.ts`.

- **`create_order`** acepta `payment_method`. Con `mercadopago`, la reserva nace en `pending_payment` y la respuesta suma `payment_expires_at`. El mismo intento con otra forma de pago, o con la reserva ya cancelada, se rechaza y pide recargar.
- **`register_payment(reserva, pago, estado, monto, detalle)`** es lo único que da una reserva por pagada. La llama solo el webhook, después de consultar el pago. Se puede repetir y recibir avisos en cualquier orden. Devuelve `approved`, `late`, `extra`, `amount_mismatch`, `rejected`, `refunded`, `unchanged`, `ignored` o `not_found`: a todos se les responde 200.
- **`payment_events`** guarda un renglón por pago y resultado. **`payments_to_review`** (vista) es la lista de lo que el dueño tiene que resolver: pago tardío (`late`), repetido (`extra`), con otro monto (`amount_mismatch`) o de una reserva que canceló (`cancelled`). Sale de la lista cuando Mercado Pago informa la devolución, o cuando el dueño lo marca como resuelto (`payment_events.resolved_at`), por si devolvió por otro medio.
- **El cliente** se guarda al reservar, con 0 reservas, y suma recién al pagar. Sin la ficha, los datos de una reserva abandonada no se podrían borrar con "Eliminar cliente".
- **El administrador** solo cambia el estado y archiva. No puede borrar una reserva por la que entró plata, ni eliminar a un cliente con pagos para resolver.
- **Límite de 3 reservas cada 10 minutos**: las que esperan pago cuentan igual. Reintentar el pago usa la misma reserva.

## Las funciones (4.3)

Las dos van con `verify_jwt = false`. Los tests están en `pruebas-sql/mercadopago.test.ts`.

**`mp-create-preference`** recibe `{ order_id, token }` (el código del enlace de seguimiento) y devuelve `{ payment_url }`. Se puede llamar de nuevo para reintentar: abre otro pago de la misma reserva. Si algo no va, devuelve `{ error }` con un texto para mostrarle al cliente:

| Código | Cuándo                                                                             |
| ------ | ---------------------------------------------------------------------------------- |
| 400    | Faltan datos o no tienen la forma esperada                                         |
| 404    | No hay reserva con ese id y ese código                                             |
| 409    | La reserva ya no espera un pago, o el pago online (o el del delivery) está apagado |
| 410    | Quedan menos de 2 minutos                                                          |
| 422    | La suma no da el total: no se cobra                                                |
| 502    | Falta la credencial, o Mercado Pago (o la base) no respondió bien                  |

**`mp-webhook`** responde 200 sin hacer nada a los avisos de otros temas y a los del formato viejo; 401 si la firma no es válida, y 500 si algo puede salir bien más tarde, para que Mercado Pago reintente. El botón "Simular" del panel manda un pago que no existe: es esperable que dé 500.

Una devolución **parcial** no cambia nada en el sistema: Mercado Pago sigue informando el pago como aprobado. Tenerlo en cuenta en la 4.5 y en el manual del dueño (6.4).

Secrets, que carga el usuario en Supabase (Edge Functions → Secrets):

| Secret              | Valor                                                                                               |
| ------------------- | --------------------------------------------------------------------------------------------------- |
| `MP_ACCESS_TOKEN`   | Access Token de la aplicación de Mercado Pago del comercio                                          |
| `MP_WEBHOOK_SECRET` | Clave secreta del webhook de esa misma aplicación                                                   |
| `SITE_URL`          | Dirección de la tienda, con https. Sin ella se puede pagar, pero Mercado Pago no vuelve a la tienda |

## La tienda (4.4)

La lógica está en `client/src/lib/onlinePayment.ts`, con tests.

- **Checkout**: ofrece "Pagar online" con las mismas condiciones que `create_order` (`isOnlinePaymentAvailable`). La opción por defecto es pagar al retirar o al recibir. La forma de pago es parte de la clave de intento.
- **Ir a pagar**: el checkout crea la reserva y pasa a `/pedido/:id`, que abre Mercado Pago una sola vez. Si falla o la persona vuelve atrás, queda "Pagar ahora" hasta 2 minutos antes del vencimiento, igual que en `mp-create-preference`. Solo se sale hacia una dirección https de Mercado Pago.
- **Al volver**: los datos que agrega Mercado Pago se sacan de la dirección. Si decían que el pago se aprobó, la página muestra "Estamos confirmando tu pago" y esconde el botón, para que nadie pague dos veces. Es solo un texto: el estado sale siempre de `get_order_tracking`, que mientras espera el pago se consulta cada 5 segundos.
- **Carrito**: la reserva por pagar se guarda en `antojos-express-pending-payment`. `PendingPaymentSync` la sigue desde cualquier página, por si nadie vuelve de Mercado Pago. Con el pago aprobado, vacía el carrito (salvo que haya cambiado mientras se pagaba) y la guarda como "tu última reserva". Mientras tanto, el checkout avisa que hay una reserva esperando el pago.

## El admin (4.5)

- **Etiqueta de pago** en la lista y el detalle (`admin/src/lib/orderPayment.ts`): Pagada online, Pago para revisar, Pago devuelto, Pago rechazado o Sin pagar. El detalle muestra monto y fecha de acreditación.
- **Pagos para revisar** (`payments_to_review`): primeros en Inicio ("Para resolver primero") y en el detalle, con "Marcar como resuelto" y el número de operación.
- **Cancelar** una reserva pagada avisa que el reembolso se hace desde Mercado Pago. **Eliminar** no se ofrece si entró plata.
- **WhatsApp**: con pago online no se le pide plata al cliente.

## Textos legales y arrepentimiento (4.6)

- Términos y Privacidad se arman según `delivery_enabled` y el pago online (`TermsPage.tsx`): revisar las cuatro combinaciones al cambiarlos. Borrador hasta la revisión legal.
- El botón sale con pago online o delivery (`getDistanceSale`, en `shared`), al pie y en el catálogo. La solicitud se crea solo con `request_withdrawal` (sin registro; 3 por teléfono y 30 en total cada 10 minutos) y devuelve un código en el momento. Se vincula a la reserva solo si el número y el teléfono coinciden, y la respuesta no lo dice.
- El admin las resuelve; solo puede borrar las resueltas. No cancela la reserva ni devuelve plata, y no avisa por notificación: aparecen en Inicio, en "Para resolver primero".
- Datos del titular (razón social, CUIT, domicilio, correo): Configuración. Son públicos.

## Alcohol

**Mercado Pago:** no encontré ninguna condición sobre bebidas alcohólicas en su documentación técnica ni en las notas de prensa que listan los rubros prohibidos. **No está confirmado**: sus páginas de términos y de ayuda rechazan la lectura automática. Entre lo prohibido, la prensa cita los productos que violen la ley vigente: vender alcohol fuera de horario podría caer ahí. Falta que el usuario lea los términos con su cuenta y pregunte a soporte por escrito:

> Hola. Un comercio con local a la calle, habilitado para vender bebidas alcohólicas, quiere cobrar con Checkout Pro los pedidos que hace por su tienda online, que incluyen cerveza, vino y otras bebidas alcohólicas, solo a mayores de 18 años. ¿Está permitido? ¿Hay alguna condición, rubro o documentación que tenga que cargar en la cuenta?

**La ley sí pone condiciones**, y cambian según el lugar (detalle y fuentes en [CONSULTA-LEGAL.md](CONSULTA-LEGAL.md)). Para el sistema:

- Hay horarios prohibidos que en la provincia de Buenos Aires y en CABA alcanzan también a la entrega a domicilio. **Eso vale hoy, sin pago online.** Desde la 5.1 lo controla el sistema, si el dueño marca las categorías y carga el horario en Configuración.
- En CABA, según el texto leído, los kioscos y maxikioscos no pueden vender ni enviar alcohol. Es de los primeros datos que hay que pedirle a cada comercio.
- Con pago online la venta se cierra al pagar, no al entregar. Entonces la hora del pago también importa: `create_order` pide que los 15 minutos para pagar entren en el horario.

Por eso, en un comercio que venda alcohol, **la 5.1 (categorías con alcohol y franja horaria) va antes de activar el pago online**. Si Mercado Pago o el abogado ponen un límite, con esa marca alcanza para que esos productos se paguen solo al retirar o al recibir.

## Para activarlo en un comercio

1. Respuestas del abogado a [CONSULTA-LEGAL.md](CONSULTA-LEGAL.md), con la ciudad y el rubro de ese comercio.
2. Respuesta de Mercado Pago, si vende alcohol, y la 5.1 hecha y configurada.
3. Textos legales, datos del titular y botón de arrepentimiento (4.6).
4. Prueba completa (4.7) y credenciales de producción, que carga el usuario.

## Fuentes

- [Crear preferencia](https://www.mercadopago.com.ar/developers/en/reference/online-payments/checkout-pro-preferences/create-preference/post), [vigencia](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-preferences/additional-settings/term-of-preference), [modo binario](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro/checkout-customization/preferences/binary-mode), [medios de pago](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro/checkout-customization/preferences/payment-methods), [regreso](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-preferences/configure-back-urls)
- [Webhooks](https://www.mercadopago.com.ar/developers/es/docs/your-integrations/notifications/webhooks), [avisos de Checkout Pro](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-preferences/payment-notifications), [IPN](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-orders/resources/notifications/ipn)
- API de órdenes: [crear](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-orders/create-order), [avisos](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-orders/notifications), [reembolsos](https://www.mercadopago.com.ar/developers/en/docs/checkout-pro-orders/refunds-cancellations)

Los nombres de los campos se controlaron contra la referencia al programar la 4.3. La página de regreso no abrió ese día: `back_urls` y `auto_return` salen de la referencia de la preferencia. La referencia no lista los valores de `excluded_payment_types`, pero Mercado Pago aceptó `ticket` y `atm` el 26/12/2026.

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

| Tema             | Definición                                                                                                                                                                                                                    |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interruptores    | `store_config.mercadopago_enabled` y `mercadopago_delivery_enabled`, los dos apagados. El segundo no hace nada sin el primero. Se cambian por SQL al instalar                                                                 |
| Plazo            | 15 minutos (`payment_expires_at`). La preferencia lleva `expires`, `expiration_date_from` y `expiration_date_to`: la guía pide los tres y Grow manda dos. Con menos de 2 minutos por delante no se abre el pago               |
| Cancelación sola | Corre cada minuto y cancela 5 minutos después del plazo. El cliente ve 15 minutos; el margen es para el pago hecho sobre la hora, cuyo aviso llega un poco después                                                            |
| Pago tardío      | La documentación no dice qué pasa con un pago empezado antes de vencer y aprobado después. Se toma como posible: si la reserva ya se canceló, no revive y queda "Para revisar", y el dueño reembolsa o arregla con el cliente |
| Medios           | Sin efectivo ni cajero: se excluyen `ticket` y `atm`. `binary_mode: true`: aprobado o rechazado, nunca pendiente. El dinero en cuenta no se puede excluir. Mirar la lista real en la pantalla de pago (4.7)                   |
| Envío            | Un renglón más. `shipments.cost` no está disponible para Checkout Pro. Con envío de $0 no va el renglón. La suma, en centavos, tiene que dar `orders.total`                                                                   |
| Regreso          | `back_urls` al enlace de seguimiento, solo con https. `auto_return: approved` puede tardar hasta 40 segundos y no se puede cambiar: la página de la reserva tiene que servir también si nadie vuelve                          |
| Datos personales | A Mercado Pago van productos, importes e id de la reserva. Ni nombre, ni teléfono, ni domicilio, ni notas                                                                                                                     |
| Reembolsos       | Desde el panel de Mercado Pago, hasta 180 días después del pago (dato de la guía de órdenes; confirmarlo para preferencias)                                                                                                   |

## Webhook

- Responder 200 o 201 en menos de 22 segundos. Si no, reintenta cada 15 minutos y después más espaciado. **Un aviso perdido llega cuando la reserva ya se canceló**: por eso existe "Para revisar".
- Firma: `x-signature` con `ts` y `v1`. Las páginas leídas ya no muestran el texto exacto que se firma. Vale el de Grow, probado con pagos reales de prueba: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;`.
- `notification_url`: https y hasta 248 caracteres. Tiene prioridad sobre la del panel.
- La guía dice que los pagos hechos con credenciales de prueba no mandan avisos. En Grow llegaron, usando una cuenta vendedora de prueba: probar igual que ahí (`HANDOFF-grow-pagos.md`).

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

Para la 4.4: `getSignature` (`client/src/lib/attemptKey.ts`) todavía no incluye la forma de pago. Hay que sumarla, para que quien vuelve atrás y elige "Pagar al retirar" no choque con la reserva que espera el pago.

## Alcohol

**Mercado Pago:** no encontré ninguna condición sobre bebidas alcohólicas en su documentación técnica ni en las notas de prensa que listan los rubros prohibidos. **No está confirmado**: sus páginas de términos y de ayuda rechazan la lectura automática. Entre lo prohibido, la prensa cita los productos que violen la ley vigente: vender alcohol fuera de horario podría caer ahí. Falta que el usuario lea los términos con su cuenta y pregunte a soporte por escrito:

> Hola. Un comercio con local a la calle, habilitado para vender bebidas alcohólicas, quiere cobrar con Checkout Pro los pedidos que hace por su tienda online, que incluyen cerveza, vino y otras bebidas alcohólicas, solo a mayores de 18 años. ¿Está permitido? ¿Hay alguna condición, rubro o documentación que tenga que cargar en la cuenta?

**La ley sí pone condiciones**, y cambian según el lugar (detalle y fuentes en [CONSULTA-LEGAL.md](CONSULTA-LEGAL.md)). Para el sistema:

- Hay horarios prohibidos que en la provincia de Buenos Aires y en CABA alcanzan también a la entrega a domicilio. **Eso vale hoy, sin pago online**, y el sistema no lo controla.
- En CABA, según el texto leído, los kioscos y maxikioscos no pueden vender ni enviar alcohol. Es de los primeros datos que hay que pedirle a cada comercio.
- Con pago online la venta se cierra al pagar, no al entregar. Entonces la hora del pago también importa.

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

Algunas de estas páginas se leyeron en parte: al programar la 4.3, controlar los nombres de los campos contra la referencia.

# HANDOFF: renovación con lo aprendido en Grow

## Para arrancar un chat nuevo

Leer `CLAUDE.md`, este archivo y, de [PLAN-renovacion.md](PLAN-renovacion.md), solo la etapa que toque. El porqué de cada cosa está en [ANALISIS-renovacion.md](ANALISIS-renovacion.md). No repetir el análisis.

## Estado en una línea

**27/12/2026:** etapas 0 a 4 y tareas 5.1 a 5.3 completas. Migraciones aplicadas; falta regenerar `supabase/schema.sql` con la de stock.

## Próximo paso

Regenerar `supabase/schema.sql` (lo corre el usuario) y poner `ULTIMA_EN_SCHEMA = '20261228000000'` en `pruebas-sql/base.ts`. Conviene hacerlo una sola vez, después de la migración de las columnas de horario de abajo.

Después, la tarea de la etapa 5 que más pese para el próximo cliente; si no hay preferencia, la 5.4 (Opus, alto).

Queda un resto de la 5.2: desde el 28/12/2026, una migración que borre `business_hours_open`, `business_hours_close`, `delivery_hours_open` y `delivery_hours_close`: ya no se usan, pero una pestaña vieja de la tienda las necesita. La aplica el usuario, y después hay que regenerar `schema.sql`.

Opcional, si el usuario lo aprueba: ver la vuelta automática en la base publicada. Desactivar la tienda desde el Dashboard, poner `reopens_on` en la fecha de hoy por SQL (el admin deja elegir recién desde mañana) y confirmar que en un minuto se activa sola.

Tarea 5.3 hecha el 27/12/2026 (migración `20261228000000_stock.sql` aplicada, sin cambios de funciones). El stock se maneja con el botón de cada tarjeta en Productos (`components/StockModal.tsx`), el umbral en Configuración y el aviso en el inicio; la regla está en `shared/utils/stock.ts`. No hay pantalla de historial, aunque los movimientos quedan en `stock_movements` (sirven para los reportes de la 5.6). Un producto nuevo se crea sin stock y se carga después. Claude la probó en local con datos simulados, en celular y escritorio, y después contra la base publicada: cargar 3, vender 1 en mostrador, reservar las 2 que quedaban (#102), agotado, rechazos de `create-order`, escritura directa rechazada y cancelación, que devolvió las 2. El vencimiento de un pago online que devuelve stock está probado solo en `pruebas-sql/stock.test.ts`. La #102 quedó cancelada y ningún producto quedó con stock cargado.

Tarea 5.2 hecha el 27/12/2026 (commit `bf09a6f`, migración `20261227010000_schedules.sql` aplicada, sin cambios de funciones). Los horarios por día se cargan en Configuración (`components/ScheduleEditor.tsx`) y la pausa, en "Desactivar" del Dashboard (`components/PauseStoreModal.tsx`). El horario de alcohol sigue igual, uno para todos los días. Si a las 0 h del día de vuelta todavía corre el turno de la noche anterior, la tienda espera a que termine. En el celular, el encabezado de la tienda ya no dice la hora del delivery: no entraba. Claude la probó en local con datos simulados, en celular y escritorio, y después contra la base publicada, con el admin local y la tienda publicada: domingo cerrado para el local y para el delivery, y pausa hasta el día siguiente, vistos en vivo en la tienda y rechazados por `create-order`; después, la reserva #101 (delivery), cancelada sin avisar por WhatsApp. Horarios y tienda quedaron como estaban. **La vuelta automática no se vio en la base publicada:** la tarea corre cada minuto sin error y no reabre antes de tiempo, pero el día de vuelta en sí está probado solo en `pruebas-sql/horarios.test.ts`.

Tarea 5.1 hecha el 27/12/2026 (commit `9dd4269`, migración `20261227000000_alcohol.sql` aplicada y `create-order` desplegada). `categories.age_restriction` (ninguna, alcohol, otros +18; null = sin definir, pide la edad igual), horario de alcohol para retiro y delivery en Configuración, y `create_order` valida las dos cosas. Los cigarrillos no estaban en el plan: con una marca solo de alcohol iban a dejar de pedir la edad. La hora que cuenta es la de la reserva; con pago online, también la de 15 minutos después. El dueño cambia a mano el horario de verano. Claude la probó en local, en celular y escritorio, con datos simulados, y después en la tienda publicada: la #99 (sin alcohol) no pidió la edad; el servidor rechazó cerveza sin la declaración y fuera de hora, en retiro y delivery; la #100 (cerveza) entró. También favoritos y "Repetir reserva" fuera de hora. Las dos reservas quedaron canceladas sin avisar por WhatsApp, y el horario de alcohol quedó vacío. Las 7 categorías quedaron marcadas. El rechazo del pago online cerca del cierre está probado solo en los tests y con datos simulados.

En la base, el pago online está **prendido** para retiro y delivery desde el 26/12/2026, con credenciales de prueba, y la tienda ya lo ofrece.

Le quedan al usuario, sin frenar la programación:

- Leer los términos de Mercado Pago con su cuenta y preguntar a soporte por la venta de alcohol: el texto está en PAGO-ONLINE.md.
- Llevarle [CONSULTA-LEGAL.md](CONSULTA-LEGAL.md) al abogado.

Tarea 4.7 hecha el 26 y 27/12/2026, con cuentas de prueba en la tienda publicada: los pagos y reembolsos los hizo el usuario; Claude revisó la base, la tienda y el admin. Todos los casos dieron lo esperado:

| Caso                 | Retiro | Delivery |
| -------------------- | ------ | -------- |
| Aprobado             | #94    | #91, #95 |
| Rechazado y repagado | #94    | #95      |
| Abandonado y vencido | #97    | #93, #96 |
| Pagar ya vencida     | #97    | #96      |
| Pago tardío aprobado | #98    | -        |
| Reembolsado          | #94    | #91      |

- **Mercado Pago no deja pagar una reserva vencida**, aunque la pantalla estuviera abierta desde antes: "Lo que querías pagar ya no se encuentra disponible".
- Para ver un pago tardío hubo que adelantar por SQL el vencimiento de la #98. No revivió: quedó cancelada, primera en "Para hacer" como "Pagó tarde", y salió sola con el reembolso (que también se le hizo). No avisa por notificación al local. Se probó solo en retiro: el camino no depende de la modalidad.
- Único arreglo: la etiqueta "Esperando pago" del admin no tenía estilo.
- Quedan en Pendiente la #94 (pago devuelto) y la #95 (pagada). No se pueden borrar, porque tienen un pago.
- Para rechazar un pago: tarjeta de prueba de Mercado Pago con titular `OTHE`. Si al pagar pide un código por email, está en Tus integraciones, Cuentas de prueba.
- **Sin confirmar por el usuario:** que al volver de un pago aprobado se vacíe el carrito y que la notificación llegue al dispositivo (en la base figura enviada en la #94 y la #95).

Tarea 4.6 hecha el 26/12/2026 (commit `e4b4375`, publicada en Vercel): migración nueva (datos del titular, `withdrawal_requests`, `request_withdrawal` y `anonymize_customer`), sin cambios de funciones. Términos y Privacidad cambian según haya pago online y delivery; el botón de arrepentimiento sale con cualquiera de los dos (pie y catálogo) y la página es `/arrepentimiento`. El formulario pide nombre y WhatsApp, no email. En el admin: sección Arrepentimientos, pendientes en "Para hacer" y "Datos del titular" en Configuración. No hay notificación push de una solicitud nueva. Typecheck, 431 tests, lint, formato y build pasan. Claude la probó en la tienda y el admin locales, en celular y escritorio, primero con la base simulada y, con la migración ya aplicada, contra la base publicada: una solicitud creada, resuelta y borrada, y los datos del titular guardados, vistos en la tienda y vaciados de nuevo. Los textos legales son un borrador hasta la revisión del abogado.

Tarea 4.5 hecha el 26/12/2026, solo admin, sin cambios de base ni de funciones. Cómo funciona, en PAGO-ONLINE.md. Claude la probó en el admin local, en celular y escritorio: la #91 real (etiqueta, detalle y aviso al cancelar, sin cancelarla), y con respuestas simuladas un pago para revisar, "Marcar como resuelto" y una reserva pagada ya cancelada (sin "Eliminar"). Ninguna escritura llegó a la base ni se abrió WhatsApp; los textos de WhatsApp están probados solo en tests. La #92 se canceló sola a las 06:46, como se esperaba.

Para entrar al admin local, la sesión queda guardada en el navegador de la app; si venció, la clave la escribe el usuario (está en `CREDENCIALES.local.md`, ignorado por git).

Tarea 4.4 hecha el 26/12/2026, solo tienda, sin cambios de base ni de funciones. Cómo funciona, en PAGO-ONLINE.md. Claude la probó en la tienda local, en celular y escritorio, con la reserva y el pago simulados en memoria: retiro y delivery, falla al abrir el pago, dirección ajena, vuelta atrás, regreso aprobado antes del aviso, carrito igual y cambiado, rechazo, vencimiento, las cuatro cancelaciones, y el pago online apagado (la tienda queda igual que antes). En la tienda publicada (commit `04f426c`), la reserva de prueba #92 pasó del checkout a la dirección de Mercado Pago; al volver quedaron "Pagar ahora", el carrito y el aviso en el checkout. El usuario abrió la pantalla de pago desde Edge, con "Pagar ahora" y el importe correcto ($3.500). En el navegador de la app, Mercado Pago responde 403: la pantalla de pago la tiene que abrir el usuario en el suyo. No se pagó nada: los pagos de prueba quedan para la 4.7. Para simular respuestas sin que la app salga a otro sitio, sirve cancelar el evento `navigate` de `window.navigation`; y para cambiar la configuración solo en la pestaña, `import('/src/lib/queryClient.ts')` y `setQueryData`.

Tarea 4.3 hecha el 26/12/2026, sin cambios de base: `mp-create-preference` (abre el pago) y `mp-webhook` (lo registra), desplegadas. La suma y la firma tienen tests en `pruebas-sql/mercadopago.test.ts`. Claude las probó con Deno (carpeta temporal, fuera del repo) contra un Mercado Pago simulado: rechazos, caídas, firma ajena, avisos que no corresponden y falta de secrets. Con Mercado Pago de verdad, un solo caso: la reserva #91 (delivery, $7.500 con $500 de envío), pagada por el usuario con el saldo de una compradora de prueba. Volvió sola a la página de la reserva y el pago quedó registrado una sola vez; el aviso de reserva nueva salió a los 30 segundos. El resto se probó en la 4.7. Los secrets son de una aplicación de Mercado Pago propia, separada de la de Grow, creada con la API de Preferences.

Tarea 4.2 hecha el 25/12/2026: base de pagos, con el pago online apagado. Migración `20261225000000_online_payments.sql` aplicada, `create-order` y `notify-new-order` desplegadas y `schema.sql` regenerado. Claude verificó en la base publicada los permisos y que la tarea de vencimientos corre cada minuto sin error; en la tienda publicada, el rechazo de un pago online y la reserva común #90, con el aviso enviado a los 13 segundos; en el admin local, cancelarla y archivarla. Los pagos en sí solo están probados en `pruebas-sql/pagos.test.ts`: no hay ninguno real ni de prueba en la base.

Tarea 4.1 hecha el 25/12/2026, solo documentación. Se sigue con la API de preferencias de Mercado Pago, como en Grow: no tiene aviso de baja, aunque ya existe otra más nueva (órdenes). Las normas sobre alcohol se leyeron en sitios oficiales que no indican si el texto está vigente. Lo más importante: en la provincia de Buenos Aires y en CABA el horario de venta alcanza también a la entrega a domicilio, con pago online o sin él, y el sistema hoy no lo controla (tarea 5.1). No se pudo confirmar qué dice Mercado Pago sobre el alcohol: sus páginas de ayuda rechazan la lectura automática.

Tarea 3.3 hecha el 24/12/2026, solo admin y sin cambios de base. "Para hacer" en el inicio (`admin/src/lib/orderTodo.ts`, con tests): sin confirmar, por preparar y retiros listos desde hace 2 horas o más, hasta 6 y el resto contado al pie; lo que espera hace más de 30 días va al final, para que no tape lo nuevo. "Por preparar" no estaba en el plan: sin eso, "Estás al día" no sería cierto. Un delivery en camino no aparece, y los pagos para revisar quedan para la 4.5. "Recordarle el retiro" (`components/ReminderLink.tsx`) abre WhatsApp con el texto, en el inicio y en el detalle de un retiro listo. "Recordado hace…" se guarda solo en ese dispositivo (`lib/orderReminders.ts`): otro celular no lo ve; para compartirlo haría falta una columna en `orders`. Claude lo probó en el admin local, en celular y escritorio, con reservas simuladas en memoria y sin abrir WhatsApp. No se probó en el navegador el aviso de falla de conexión de la sección.

Tarea 3.2 hecha el 24/12/2026 y publicada (commit `ae5b4ca`), sin cambios de base ni de función: tarjeta en Configuración (`components/NotificationsSection.tsx`), lógica del dispositivo en `lib/notifications.ts`, `public/sw.js`, manifest e íconos genéricos (no son de este negocio). Si en un dispositivo activado los avisos se cortan, lo dice el inicio; cerrar sesión lo da de baja. La parte de email aparece solo con `RESEND_API_KEY` cargada. Claude la probó en el admin local, en celular y escritorio, con el permiso y la suscripción simulados, porque el navegador de la app no recibe notificaciones: activar, probar, quitar, corte, sin soporte, sin conexión, email y cierre de sesión. El dispositivo de prueba se borró. El usuario la probó en su Android (Chrome), con el panel cerrado y la pantalla bloqueada: las reservas de prueba #88 y #89, hechas en la tienda publicada, se avisaron solas en menos de un minuto, y con eso quedó probada la llamada real de la base a la función. Las dos se cancelaron. La primera vez el aviso llegó pero no se veía hasta desbloquear: lo resolvió desde el celular (se le indicaron los ajustes de notificaciones en la pantalla de bloqueo). No se agregó ayuda sobre eso en la tarjeta; tenerlo en cuenta para el manual del dueño (6.4). iPhone, sin probar. Su Android quedó activado: las reservas de prueba le van a avisar.

Tarea 3.1 hecha el 24/12/2026: base y función del aviso de reserva nueva. Migración `20261224020000_order_notifications.sql` aplicada y `notify-new-order` desplegada. Claude verificó en la base publicada los permisos, y que la tarea de cada minuto corre sin error; en la función publicada, los rechazos sin sesión y, desde el admin local, `prepare` (ya creó las claves y guardó la dirección). El envío se probó con Deno (carpeta temporal, fuera del repo) contra servicios simulados: cifrado, firma, reintento, dispositivo dado de baja y email. El email queda apagado hasta cargar `RESEND_API_KEY` y `RESEND_FROM`.

Prueba que le queda al usuario, desde un celular con WhatsApp: hacer una reserva en la tienda publicada, volver atrás y ver que quede "Tu reserva".

Tarea 2.6 hecha el 24/12/2026: "Eliminar cliente" borra la ficha y los datos personales de sus reservas terminadas. Migración `20261224010000_anonymize_customer.sql` aplicada y verificada: función `anonymize_customer`, columna `orders.anonymized_at` y sin borrado directo de `customers`. Las reservas quedan como "Cliente eliminado", con productos y montos; con reservas en curso no borra nada y dice cuáles son. El enlace de seguimiento sigue andando porque no muestra datos personales. Claude lo probó en el admin local contra la base publicada, en celular y escritorio, con el cliente "Prueba 2.3": rechazo, cancelación real de las reservas #83, #84 y #85 (sin enviar WhatsApp) y eliminación. Las copias de seguridad anteriores conservan los datos: si se restaura una, hay que volver a eliminar a esos clientes. Así lo dice `/privacidad`.

Tarea 2.5 hecha el 24/12/2026: página de seguimiento de la reserva. Migración `20261224000000_order_tracking.sql` aplicada el 24/12/2026 y verificada (23 reservas, 23 códigos distintos; `create_order` sigue solo para `service_role`). Publicada en el commit `a58bb0f`. `schema.sql` regenerado.

Claude la probó el 24/12/2026 en la tienda publicada, en tamaño de celular: los enlaces directos ya no dan 404; reserva #86 con retiro y #87 con delivery, WhatsApp abierto con el mensaje completo (sin enviarlo), vuelta atrás al seguimiento sin reabrir WhatsApp, y el estado actualizado solo al confirmarlas en el admin. No se probó en un celular real con la app de WhatsApp.

Claude probó en el navegador, con respuestas simuladas, el checkout hasta el seguimiento, todos los estados, precios ocultos, enlace inválido y falla de conexión; contra la base, las reservas #81 y #85 y un código ajeno. El WhatsApp con nombre y dirección viaja solo en el historial de la pestaña que reservó (`TrackingState`); desde otro lado, el mensaje lleva número, productos y total.

Tarea 2.4 hecha el 23/12/2026, sin cambios de base: "Cancelar reserva" con confirmación y aviso por WhatsApp; "Eliminar" solo en completadas y canceladas (lo limita el panel, no la base). Los textos al cliente están en `admin/src/lib/orderMessages.ts`, con tests. Claude probó en el admin local, en escritorio y celular, con las escrituras y `window.open` simulados: no se canceló ninguna reserva ni se abrió WhatsApp. La cancelación contra la base la cubre `pruebas-sql/`; desde el panel no se hizo ninguna real. Commit `22da9ca` pusheado; Vercel publicó bien la tienda y el admin.

Tarea 2.3 hecha el 23/12/2026: migración `20261223040000_create_order.sql` aplicada, `create-order` desplegada y tienda publicada. `create_order` valida y guarda todo en una transacción, `create-order` quedó como puerta de entrada con la misma respuesta y el checkout manda `attempt_key`. El teléfono pasó a ser obligatorio en `create-order`. Claude probó desde la tienda local, contra la base publicada: dos envíos simultáneos con la misma clave (una sola reserva), reintento desde el checkout hasta WhatsApp, producto inexistente, sin teléfono, delivery cerrado, clave con otro teléfono, precio cambiado en el pedido y límite con 4 envíos a la vez. El delivery, solo en `pruebas-sql/` (estaba cerrado). Las reservas de prueba #83, #84 y #85 se cancelaron y anonimizaron en la 2.6.

Tarea 2.2 hecha el 23/12/2026: admin publicado, migración `20261223030000_order_status_steps.sql` aplicada y `schema.sql` regenerado. Suma `cancelled`, `in_progress_at` y `cancelled_at`, y el trigger `orders_validate_status`, que valida los pasos y pone las fechas. Los pasos y las etiquetas están en `admin/src/lib/orderStatus.ts`. Zod ya acepta `pending_payment`; la base todavía no (etapa 4). El botón de cancelar queda para la 2.4: hasta entonces la base lo permite y el panel no lo muestra. Claude probó en el navegador, contra la base publicada, el retiro #82, el delivery #81, archivar e Inicio; el aviso de paso rechazado, solo con una respuesta simulada.

La etapa 1 está completa, commiteada y pusheada (23/12/2026). Queda una prueba del usuario: abrir el link de WhatsApp de la tienda publicada desde un celular.

Tarea 2.1 hecha el 23/12/2026: migraciones `20261223010000_create_admins.sql` y `20261223020000_storage_admins.sql` aplicadas, `fetch-media-thumbnail` desplegada, código publicado y `schema.sql` regenerado. El usuario probó en escritorio el ingreso, Reservas, Clientes, agotar un producto y subir una miniatura. `ProtectedRoute` pregunta `is_admin()`; si la cuenta no es administradora vuelve al login con aviso, y si falla la conexión muestra "Reintentar". El rechazo de una cuenta sin permiso se probó con una respuesta simulada y en los tests, no con una cuenta real. En `pruebas-sql/`, el rol `authenticated` es ahora un usuario sin permiso y `admin`, el administrador. 153 tests, typecheck, lint y build pasan. Altas y bajas en [ADMINISTRADORES.md](ADMINISTRADORES.md).

Tarea 1.5 hecha el 23/12/2026: el checkout dice cuánto falta para el mínimo de delivery (con precios ocultos, solo el mínimo) y arranca con la modalidad de la última reserva si el delivery está abierto. "Nuevo" sale en productos de hasta 14 días (`client/src/lib/newProducts.ts`), salvo que sean más de la mitad del catálogo. Se probó en el navegador, en celular y escritorio, con datos cambiados solo en memoria: hoy ningún producto es reciente. typecheck, 111 tests, lint y build pasan.

Tarea 1.4 hecha el 23/12/2026: `create-order` desplegada y migración `20261223000000_normalize_phones.sql` aplicada (solo datos, `schema.sql` no cambió). La regla está en `shared/utils/phone.ts`, copiada en `supabase/functions/create-order/phone.ts` y en la migración; `pruebas-sql/telefonos.test.ts` controla que las tres coincidan. En la base quedaron normalizados 15 de 20 clientes, 14 de 19 reservas y el WhatsApp del local; no había repetidos para unir. Quedan 5 clientes y las reservas #64, #74, #75, #77 y #79 (todos de prueba) con dígitos de más: no se adivinan; se borran desde el admin si el usuario quiere. El usuario probó en escritorio la reserva #82, Reservas, Clientes y Configuración.

Tarea 1.3 hecha el 23/12/2026: las dos apps leen el catálogo con `shared/utils/fetchAll.ts` (tandas de 1.000, orden por nombre e id). typecheck, 63 tests, lint, build y formato pasan. La tienda se probó en el navegador con tandas de 5 puestas un momento (17 productos en 4 pedidos). El usuario probó Productos en el admin (17 de 17).

Tarea 1.2 hecha el 23/12/2026: la regla está en `shared/utils/search.ts` (todas las palabras, en nombre o descripción, sin acentos) y la usan el encabezado de la tienda y Productos del admin, que ahora muestra la descripción en cada tarjeta. typecheck, 59 tests, lint y build pasan; el buscador de la tienda se probó en el navegador en vista móvil. Productos del admin lo probó el usuario en escritorio.

Tarea 1.1 hecha el 23/12/2026: los importes salen de `shared/utils/orderAmounts.ts` (el envío no se vuelve a sumar) y el WhatsApp del checkout con envío muestra subtotal, envío y total. typecheck, 54 tests, lint y build pasan. Probada en el navegador con la reserva de prueba #81 (WhatsApp, inicio, lista y detalle). Solo la reserva de prueba #61 (02/09) guardó el total sin envío; no se tocó.

Tarea 0.6 hecha el 23/12/2026: keep-alive, backup semanal y prueba de restauración corrieron bien en GitHub. Secrets y restauración en [BACKUPS.md](BACKUPS.md). Los tres usan los secrets ya cargados; el backup corre en este repo público por la variable `PERMITIR_BACKUP_PUBLICO=si`.

Tarea 0.5 hecha el 23/12/2026: `pruebas-sql/` corre con `npm test` sobre Postgres 17 en memoria (`supabase/schema.sql` más las migraciones que no estén en esa foto). Confirma que `anon` no lee `orders`, `order_items` ni `customers`. No emula `cron`, `net` ni Realtime: sumarlos a `base.ts` cuando una migración los use (etapa 3).

Tarea 0.4 hecha el 23/12/2026 (carrito y horarios probados por el usuario en escritorio): `npm run typecheck`, `npm test` (26 tests), build y lint pasan. El reducer del carrito pasó a `client/src/context/cartReducer.ts` y los horarios a `client/src/lib/hours.ts`.

Tarea 0.3 hecha el 23/12/2026: MCP `supabase` conectado en esta PC (solo lectura, solo este proyecto) y `list_migrations` devuelve las 8 versiones de `supabase/migrations/`. Si al iniciar sesión sale un HTTP 422, reintentar **Authenticate**.

La clave de la base que quedó escrita en un chat ya se cambió (confirmado por el usuario el 23/12/2026).

## Entorno

- Repo `Desktop/Jaby`, rama `master`, GitHub `tolezfederico-netizen/jaby-monorepo`. Al 26/12/2026 `master` está al día con `origin`. En esta PC hay dos cuentas de GitHub guardadas; para este repo quedó fija `tolezfederico-netizen` en `.git/config`.
- Supabase: ref `zeuavbkhpvgxlgkcvwwy`, plan gratuito, restaurado y activo al 23/12/2026. Supabase no muestra ningún backup. Último backup propio, del 27/12/2026, en `Desktop/Jaby-backups/2026-12-27_0925` (sin cifrar, con datos de clientes: no leer los `.dump` ni subirlos). Se repite con `scripts/volcar-base.ps1`. No incluye los archivos de Storage (19).
- Base al 23/12/2026: las últimas reservas, #81 a #102, son de prueba, 17 productos. `pg_cron` 1.6.4 y `pg_net` 0.20.4 activas desde la 3.1. Las 21 migraciones registradas son las del repo. En Auth, el registro de usuarios nuevos y el anónimo están apagados (visto el 23/12/2026): dejarlos así, aunque desde la 2.1 tener sesión ya no da acceso al panel. El bucket `tiktok-thumbnails` (1 archivo) parece un resto viejo.
- Publicado en Vercel: `jaby-monorepo` es la tienda (`antojosexpress.vercel.app`) y `jaby-monorepo-g2f3`, el admin (`antojosexpressadmin.vercel.app`). El 23/12/2026 la tienda no publicó entre los commits `22460ff` y `b5ec59a`; corregido. Después de un push, mirar el estado en `api.github.com/repos/tolezfederico-netizen/jaby-monorepo/commits/<sha>/status`.
- Copias: `Desktop/Jaby-diseno-5` (rama `diseno/home-animada-5`, la animada, al día con `master` pero con 8 archivos modificados sin commitear) y `Desktop/Jaby-diseno-1` (vieja).
- Grow, solo para leer: `C:/Users/Garel/Desktop/Grow`.

## Decisiones del usuario

- 23/12/2026: renovar este sistema con lo que sirva de Grow, adaptado a comercios de barrio de productos variados y sin sumar cosas irrelevantes para el rubro.
- 23/12/2026: sumar pago online con Mercado Pago, además de las reservas, y las notificaciones.
- 23/12/2026: traer las skills de Grow e indicar modelo y esfuerzo por tarea.
- 23/12/2026: el usuario planteó que las marcas importan en kioscos y comercios variados. Entran en la tarea 5.4; la página Marcas queda para más adelante.
- 23/12/2026 (D1): todos los datos de la base son de prueba del usuario y son prescindibles; nadie más usó el sistema. No se borró nada: antes de un borrado, confirmarlo igual.
- 23/12/2026: este repo y su base son solo para pruebas y el repo queda público. A cada cliente se le arma uno desde cero a partir del sistema pulido, así que acá no hace falta extremar el resguardo del repo ni de la base. Lo que proteja a la copia de un cliente (RLS, permisos) sigue valiendo.
- 23/12/2026 (2.1): de las 3 cuentas de la base, solo `adm…` queda como administradora. Las otras dos no se borran.
- 23/12/2026 (2.2): el botón de cancelar va en la 2.4, con la confirmación y el aviso por WhatsApp. El usuario pidió que las pruebas en el navegador las hiciera Claude: él inicia sesión en el admin local y Claude prueba con reservas de prueba, sin mandar WhatsApp.
- 24/12/2026: horario de 24 horas mientras duren las pruebas (ver Trampas). Las reservas de prueba las hace y confirma Claude en la tienda y el admin publicados, con datos inventados y sin enviar el WhatsApp; el usuario solo inicia sesión.
- 24/12/2026 (D2): Mercado Pago, planilla, stock y reportes entran en el precio base de Tienda Express, y nada más. La renovación termina ahí: las funciones nuevas se cobran aparte. El precio incluye 4 meses de servicio técnico para que el sistema siga andando, no para sumar funciones.
- 24/12/2026 (D3): si el delivery se puede pagar online lo decide cada comercio al configurar su tienda, porque puede pagarles él mismo a sus repartidores o contratarlos por una plataforma.
- 24/12/2026 (D4): 15 minutos para pagar antes de que la reserva se cancele sola.
- 26/12/2026: el MCP de Supabase pasa a tener escritura en esta base, para que Claude corra los cambios de datos. Las migraciones, el despliegue de funciones y los secrets siguen siendo del usuario.
- 26/12/2026 (4.4), aprobado con el plan de la tarea: al volver de Mercado Pago con el pago aprobado se muestra "Estamos confirmando tu pago" en lugar de "Pagar ahora"; si el carrito cambió mientras se pagaba, no se vacía; y una reserva online pasa a "Tu última reserva" recién cuando se paga.
- 27/12/2026 (5.1): la leyenda "Beber con moderación" queda en el pie siempre que la tienda venda alcohol, no solo con alcohol en el carrito. Aprobado con el plan: horario de alcohol separado para retiro y delivery, vacío = sin límite, y que cuente la hora de la reserva. La tercera marca (otros +18, como cigarrillos) la sumó Claude al ver esa categoría; se le avisó antes de aplicar la migración. No hay un bloqueo del pago online solo para el alcohol: se suma si Mercado Pago o el abogado lo piden.
- 27/12/2026 (5.2), aprobado con el plan de la tarea: la pausa vuelve un día, no a una hora; una franja que pasa la medianoche es del día en que abre; el horario de alcohol sigue siendo uno para todos los días; y las columnas de horario viejas se borran aparte.
- Pendientes de responder: D5 a D7, en el análisis.

## Trampas

- Si `git push` se cuelga, suele haber una ventana "Select an account" de Git Credential Manager abierta en la PC: la cuenta la elige el usuario. En una copia nueva del repo hay que volver a fijarla con `git config credential.https://github.com.username <cuenta>`.
- Para crear una reserva con pago online sin la tienda, llamar a `create-order` con la clave pública y `payment_method: 'mercadopago'`, y después a `mp-create-preference` con `order_id` y `token`.
- El trigger `orders_validate_status` solo mira los UPDATE: un INSERT directo en `orders` puede entrar en cualquier estado y con cualquier fecha. `create_order` crea en `pending` o, con pago online, en `pending_payment`. Desde la 4.2, el admin no puede insertar.
- Para probar en el admin local sin escribir en la base: reemplazar en la pestaña `window.fetch` (responder los `PATCH` a `/rest/v1/`) y `window.open`, y recargar al terminar. Si hay sesión guardada, no hace falta que el usuario ingrese.
- En la tienda, las categorías no se actualizan en vivo: una pestaña abierta tarda hasta 10 minutos en ver un cambio de marca +18. Si mientras tanto el servidor rechaza la reserva, se recargan solas y aparece la casilla.
- Si el código lee columnas de una migración sin aplicar, la tienda y el admin locales no cargan la configuración: avisarle al usuario. Para probar igual, reemplazar `window.fetch` en la pestaña, sumar las columnas a la respuesta e invalidar la consulta con `queryClient`.
- Al regenerar `schema.sql`, un test que corra esa misma migración falla con "already exists": sacarlo, o deshacerla antes como en `administradores.test.ts`.
- Las pruebas seguidas chocan con el límite de 3 reservas cada 10 minutos por teléfono: usar otro número o esperar.
- Un cambio de base que rechaza lo que hace el admin publicado va después de publicar el admin nuevo, y hay que recargar las pestañas abiertas.
- Probar en el navegador: en `.claude/launch.json` están `original-client` y `original-admin` (si 5173/5174 están ocupados, toman otro puerto). La clave del admin la escribe el usuario. Las direcciones de cada deploy en Vercel piden login de Vercel: para probar, usar el admin local, que va contra la misma base.
- **Horario de pruebas desde el 24/12/2026, a pedido del usuario:** local y delivery de 00:00 a 00:00 todos los días, que la tienda y la base toman como abierto las 24 horas. El anterior era 06:00 a 04:00 (local) y 22:00 a 01:00 (delivery): se restaura en Configuración cuando el usuario lo pida, confirmando en la base. Local y delivery se guardan con botones separados.

- El MCP de Supabase de los chats de Grow apunta a la base de Grow. Antes de cualquier consulta, confirmar que el proyecto es `zeuavbkhpvgxlgkcvwwy`.
- No aplicar migraciones con `apply_migration`: registra su propia versión y vuelve a desincronizar el historial de `supabase db push`.
- Vercel instala solo la app que construye, sin las dependencias de la raíz (Vitest): por eso el build usa `tsconfig.build.json`, que deja afuera los tests. Para reproducirlo, clonar aparte y correr `npm ci --workspace=client`.
- `npx tsc` en la raíz usa TypeScript 6 y falla por `baseUrl`; usar `npm run typecheck`.
- `schema.sql` no incluye las tareas de `pg_cron`: en `pruebas-sql/` no se puede controlar que estén programadas. Se miran en la base publicada (`cron.job`).
- PGlite queda fijo en 0.4.6 (Postgres 17, como la base publicada): las versiones nuevas traen Postgres 19.
- Vitest queda en la versión 3 y Vite 5 está fijado en la raíz: sin eso, npm instala además Vite 7.

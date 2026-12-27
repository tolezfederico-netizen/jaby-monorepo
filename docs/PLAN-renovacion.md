# Plan de renovación

Tareas ordenadas para llevar a este sistema lo que sirve de Grow. El porqué está en [ANALISIS-renovacion.md](ANALISIS-renovacion.md); el estado general, en [HANDOFF-renovacion.md](HANDOFF-renovacion.md).

## Cómo usarlo

- Una tarea por vez y, en lo posible, un chat por tarea. Se empieza con: "Leé CLAUDE.md y docs/HANDOFF-renovacion.md y hacemos la tarea X".
- Antes de programar una tarea de Opus, mostrar el plan corto y esperar el OK.
- Se termina con `/entregar` y, si se cambia de chat, `/cerrar-chat`.
- Estado: Pendiente, En curso, Programada (falta aplicar o probar), Hecha (con fecha).
- "Grow:" indica qué leer de `C:/Users/Garel/Desktop/Grow`. **Ese repo es solo de lectura.** Se adapta, no se copia: acá las tablas están en inglés, los datos pasan por React Query y Zod, y no hay cuentas de cliente.

### Equivalencias con Grow

| Grow                                         | Acá                                                              |
| -------------------------------------------- | ---------------------------------------------------------------- |
| `pedidos`, `pedido_items`                    | `orders`, `order_items`                                          |
| `configuracion_tienda`                       | `store_config`                                                   |
| `productos`                                  | `products`                                                       |
| `pendiente_pago`, `cancelado`                | `pending_payment`, `cancelled` (nuevos)                          |
| `listo_para_retirar`                         | `in_progress` en un retiro (ver 2.2)                             |
| `crear_pedido_completo` (la llama la tienda) | Edge Function `create-order`, que llama a una función de la base |
| `tipo_entrega`, `envio_costo`                | `modality`, `delivery_cost`                                      |
| `shared/migraciones/` y MCP                  | `supabase/migrations/` y `supabase db push`                      |

## Etapa 0. Preparar el terreno

| #   | Tarea                                       | Modelo | Esfuerzo | Estado      |
| --- | ------------------------------------------- | ------ | -------- | ----------- |
| 0.1 | Cerrar lo suelto                            | Sonnet | medio    | Hecha 23/12 |
| 0.2 | Revisar la base publicada y hacer un backup | Opus   | alto     | Hecha 23/12 |
| 0.3 | Conectar Supabase en solo lectura           | Sonnet | bajo     | Hecha 23/12 |
| 0.4 | `typecheck` y tests                         | Sonnet | medio    | Hecha 23/12 |
| 0.5 | Pruebas de SQL en local                     | Opus   | alto     | Hecha 23/12 |
| 0.6 | Backup semanal y keep-alive                 | Sonnet | medio    | Hecha 23/12 |

**0.1** Revisar con el usuario los cambios sin commitear (`Footer`, `SettingsPage.module.css`, `TODO.md`) y los archivos nuevos (`docs/`, `.claude/`, el PDF y el txt de contexto), y commitearlos por tema. En `TODO.md`, sacar lo ya resuelto y dejar un enlace a este plan. Lo suelto de `Jaby-diseno-5` se revisa aparte.
Listo cuando: `git status` queda limpio y el build pasa.

**0.2** Confirmar que el proyecto `zeuavbkhpvgxlgkcvwwy` está activo y responder la D1. El usuario saca un volcado completo. Comparar la base con `supabase/schema.sql` y ver si `pg_cron` y `pg_net` están disponibles (los usan las etapas 3 y 4).
Listo cuando: hay backup guardado fuera del repo y la base coincide con el archivo.

**0.3** Sumar el MCP de Supabase limitado a este proyecto y a lectura. Lo corre el usuario desde la carpeta de Jaby y después abre un chat nuevo para iniciar sesión:

```powershell
npx @anthropic-ai/claude-code mcp add --transport http supabase "https://mcp.supabase.com/mcp?project_ref=zeuavbkhpvgxlgkcvwwy&read_only=true&features=database,debugging,development,docs"
```

Solo lectura porque puede haber datos reales y porque `apply_migration` desordena el historial de `db push`. Queda guardado en la PC, no en el repo. El 26/12/2026 el usuario lo pasó a escritura en esta base de prueba (el mismo comando, sin `read_only=true`); en la de un cliente va como arriba.
Listo cuando: `list_migrations` devuelve las mismas versiones que `supabase/migrations/`.

**0.4** Script `typecheck` en la raíz para las dos apps, con el TypeScript 5.9 de cada una. Que `build:client` también falle ante errores de tipos. Vitest con los primeros tests: `toWhatsAppNumber`, `formatPrice`, `isWithinHours` (incluida la medianoche) y el carrito.
Listo cuando: `npm run typecheck` y `npm test` pasan.

**0.5** Postgres en memoria con PGlite que cargue `supabase/schema.sql` y corra una migración encima, con los roles `anon`, `authenticated` y `service_role`.
Grow: `pruebas-sql/base.mjs`.
Listo cuando: hay una prueba que confirma que `anon` no lee `orders` ni `customers`.

**0.6** Workflows de backup semanal cifrado, prueba de restauración y keep-alive diario (contra `store_config`): el plan gratuito pausa el proyecto tras unos 7 días sin actividad, así que uno semanal queda al límite. El backup exige que el repo sea privado: verificarlo. Los secrets los carga el usuario.
Grow: `.github/workflows/`.
Listo cuando: los tres corrieron bien a mano.

## Etapa 1. Correcciones rápidas

| #   | Tarea                                     | Modelo | Esfuerzo | Estado      |
| --- | ----------------------------------------- | ------ | -------- | ----------- |
| 1.1 | **El envío sumado dos veces en el admin** | Sonnet | medio    | Hecha 23/12 |
| 1.2 | Buscador que distinga sabores y tamaños   | Sonnet | medio    | Hecha 23/12 |
| 1.3 | Catálogos de más de 1.000 productos       | Sonnet | medio    | Hecha 23/12 |
| 1.4 | Teléfonos en un solo formato              | Opus   | alto     | Hecha 23/12 |
| 1.5 | Detalles del checkout                     | Sonnet | medio    | Hecha 23/12 |

**1.1** `orders.total` ya incluye el envío. Corregir `DashboardPage` y `OrdersPage`: el subtotal es `total - delivery_cost` y el total es `total`. Una sola función para eso, con test. En el WhatsApp del checkout, agregar el total final, porque hoy muestra los productos y el envío por separado.
Cuidado: el servidor calcula así desde el 03/09/2026. Verificar en la base si las reservas anteriores guardaban el total sin envío, comparando con la suma de `order_items`; si las hay, decidir con el usuario.
Listo cuando: una reserva de $10.000 con envío de $1.500 dice $11.500 en el inicio, la lista, el detalle y el WhatsApp.

**1.2** Buscar en nombre y descripción, sin acentos, y mostrar la descripción en cada sugerencia. La misma regla en el encabezado y en Productos del admin.

**1.3** Leer el catálogo de a tandas en las dos apps, con un orden estable (nombre e id).
Grow: `admin/src/utils/leerTodo.ts`.

**1.4** Guardar los teléfonos como `549` + área + número. Dos campos en el checkout y normalización en `create-order`. Migración para lo ya cargado, con vista previa: dos clientes con el mismo número se unen sumando reservas y direcciones, y el consentimiento no se inventa.
Grow: `shared/src/utils/telefono.ts`, `CampoTelefono`, `2026-10-23-telefonos-*.sql`.
Listo cuando: no hay teléfonos repetidos ni fuera de formato y los links de WhatsApp abren bien en un celular.

**1.5** "Te faltan $X para el mínimo de delivery", recordar en el dispositivo la última modalidad y la etiqueta "Nuevo" en productos recientes. La modalidad sale de `antojos-express-last-order`, no de `customers`: la tienda no puede leer esa tabla.

## Etapa 2. Reservas firmes

Es la base del pago online: no saltearla.

| #   | Tarea                                            | Modelo | Esfuerzo | Estado             |
| --- | ------------------------------------------------ | ------ | -------- | ------------------ |
| 2.1 | Tabla de administradores                         | Opus   | alto     | Hecha (23/12/2026) |
| 2.2 | Cancelar, "Lista para retirar" y pasos validados | Opus   | alto     | Hecha (23/12/2026) |
| 2.3 | Reserva en una transacción, sin duplicados       | Opus   | alto     | Hecha (23/12/2026) |
| 2.4 | Pantallas del admin para los estados nuevos      | Sonnet | medio    | Hecha (23/12/2026) |
| 2.5 | Página de seguimiento de la reserva              | Opus   | alto     | Hecha (24/12/2026) |
| 2.6 | Anonimizar los datos de un cliente               | Opus   | alto     | Hecha (24/12/2026) |

**2.1** Tabla `admins` y función `is_admin()`. Cambiar las policies de `auth.role() = 'authenticated'` a `is_admin()`, incluidas las de Storage, y que `ProtectedRoute` saque a quien no lo sea. `fetch-media-thumbnail` también.
Cuidado: la migración tiene que cargar primero al administrador actual. Si no, el dueño queda afuera.
Grow: `is_admin` en `shared/rpc.sql`, `shared/rls.sql`.

**2.2** Estado `cancelled` con `cancelled_at`, y un trigger que valide los pasos. Un retiro pasa a usar `in_progress` como **"Lista para retirar"** y `completed` como "Retirada"; en delivery, `in_progress` es "En camino" y `completed`, "Entregada". Así no hace falta otro estado. Las fechas de cada paso las pone la base.
Cuidado: el admin valida la lista entera con Zod; **un solo estado desconocido deja la pantalla sin reservas**. Primero se publica el admin que acepta `cancelled` y `pending_payment`, después se usan. Revisar además lo que filtra por `status`: `fetchRecentOrders`, contadores, "Vendido hoy" y gráfico.
Grow: `validar_transicion_pedido` en `shared/schema.sql`.

**2.3** Función de la base que valide y guarde todo junto (precio, horario, mínimo, ítems, cliente y número). Solo la puede ejecutar `service_role`; `create-order` queda como puerta de entrada y conserva su respuesta. Sumar clave de intento, para que un reintento devuelva la misma reserva, y un límite de reservas seguidas por teléfono.
Cuidado: la tienda ya publicada no manda la clave de intento y tiene que seguir funcionando.
Grow: `crear_pedido_completo` en `shared/rpc.sql`, `client/src/utils/claveIntento.ts`.
Listo cuando: dos envíos simultáneos con la misma clave crean una sola reserva y un ítem inválido no deja nada guardado.

**2.4** "Cancelar" con confirmación y aviso por WhatsApp; etiquetas según la modalidad; el botón de eliminar solo en reservas terminadas o canceladas. Los textos al cliente, en un solo archivo con tests.
Grow: `admin/src/utils/mensajesReserva.ts`.

**2.5** `/pedido/:id?t=token` con estado, productos, total y botón para mandar el WhatsApp. El checkout lleva ahí en vez de volver al inicio, así la reserva no se pierde si WhatsApp no se abre. "Tu última reserva" enlaza a esa página. No mostrar domicilio ni teléfono.
Grow: `estado_pedido_publico`, `client/src/pages/PedidoPage.tsx`.

**2.6** Borrar un cliente también tiene que borrar nombre, teléfono, dirección y notas de sus reservas terminadas; los montos quedan. No con reservas en curso.
Grow: `anonimizar_datos_cliente` en `shared/rpc.sql`.

## Etapa 3. Avisos

Necesita la 2.1.

| #   | Tarea                                     | Modelo | Esfuerzo | Estado             |
| --- | ----------------------------------------- | ------ | -------- | ------------------ |
| 3.1 | Base y función del aviso de reserva nueva | Opus   | alto     | Hecha (24/12/2026) |
| 3.2 | Activación en el admin                    | Sonnet | medio    | Hecha (24/12/2026) |
| 3.3 | "Para hacer" y recordatorios              | Sonnet | medio    | Hecha (24/12/2026) |

**3.1** Notificación en los dispositivos del dueño y email opcional. Cada minuto la base busca reservas sin avisar y llama a la función. Contenido: número, monto, cantidad, retiro o delivery y "Ya pagada". **Nunca nombre, teléfono ni domicilio**: se ve con la pantalla bloqueada. Una reserva con pago online se avisa cuando se acredita.
Las claves las crea la función y no se leen ni se imprimen. El email necesita una cuenta de Resend con dominio propio; sin eso, queda solo la notificación.
Grow: `supabase/functions/avisar-reserva`, `2026-12-19-aviso-reserva-nueva.sql`, arquitectura v14 §8.1.

**3.2** Tarjeta en Configuración para activar y probar cada dispositivo, service worker, manifest e íconos. Se activa con la dirección definitiva del admin: si después cambia el dominio (6.2), hay que activar de nuevo.
Grow: `AvisoReservaNueva.tsx`, `admin/src/utils/avisos.ts`, `admin/public/sw.js`.
Listo cuando: llega a un Android con la pantalla bloqueada. En iPhone solo funciona con el panel agregado al inicio, y Grow nunca lo probó: no prometerlo.

**3.3** En el inicio, qué espera una acción: sin confirmar, listas sin retirar y pagos para revisar. Botón para recordarle al cliente por WhatsApp. Las reservas en el local no se cancelan solas.

## Etapa 4. Pago online con Mercado Pago

Necesita la etapa 2. Conviene tener la 3 y, antes de cobrar de verdad, la 5.3.

| #   | Tarea                                     | Modelo | Esfuerzo | Estado             |
| --- | ----------------------------------------- | ------ | -------- | ------------------ |
| 4.1 | Definiciones y consulta legal             | Opus   | alto     | Hecha (25/12/2026) |
| 4.2 | Base de pagos                             | Opus   | alto     | Hecha (25/12/2026) |
| 4.3 | Funciones de Mercado Pago                 | Opus   | alto     | Hecha (26/12/2026) |
| 4.4 | Tienda                                    | Opus   | alto     | Hecha (26/12/2026) |
| 4.5 | Admin                                     | Sonnet | medio    | Hecha (26/12/2026) |
| 4.6 | Textos legales y botón de arrepentimiento | Opus   | alto     | Hecha (26/12/2026) |
| 4.7 | Prueba completa con cuentas de prueba     | Opus   | alto     | Hecha (27/12/2026) |

Reglas para toda la etapa (el detalle, en [PAGO-ONLINE.md](PAGO-ONLINE.md), que hay que leer antes de cualquier tarea de esta etapa):

- Opcional por comercio: `mercadopago_enabled`, apagado por defecto y sin interruptor en el admin. **Apagado, la tienda queda igual que hoy.**
- El pago online del delivery se prende aparte, también al configurar cada comercio y sin interruptor en el admin (D3). Apagado, el delivery se paga al recibir y solo el retiro se puede pagar online.
- 15 minutos para pagar; después la reserva se cancela sola (D4).
- Checkout Pro con redirección: nunca se manejan datos de tarjeta. Cada comercio cobra en su propia cuenta.
- El total sale de la base. El navegador nunca confirma un pago: lo hace el webhook, que verifica la firma y consulta el pago a Mercado Pago.
- El pago aprobado deja la reserva en Pendiente; el dueño la confirma. Los reembolsos se hacen desde Mercado Pago.
- Credenciales y secrets los carga el usuario. Claude no los ve ni los pide.

**4.1** Definiciones en [PAGO-ONLINE.md](PAGO-ONLINE.md) y preguntas para el abogado en [CONSULTA-LEGAL.md](CONSULTA-LEGAL.md). Quedan dos respuestas de afuera, que no frenan la 4.2 a la 4.5 pero sí la activación en un comercio real: la del abogado y la de Mercado Pago sobre el alcohol.

**4.2** Qué hace y cómo se usa, en PAGO-ONLINE.md. La migración va antes de desplegar `create-order` y `notify-new-order`.
Grow: `2026-11-26-pagos-a-estructura.sql`, `2026-11-26-pagos-b-rpcs.sql`, arquitectura v14 §13.

**4.3** `mp-create-preference` y `mp-webhook` (cómo se usan, en PAGO-ONLINE.md), con `verify_jwt = false` en `supabase/config.toml`. El envío va como un renglón más y la suma tiene que dar exacta. Sin medios en efectivo.
Grow: `supabase/functions/mp-crear-preferencia`, `supabase/functions/mp-webhook`.

**4.4** Elegir "Pagar online" o "Pagar al retirar / al recibir". Quien paga online no pasa por WhatsApp: vuelve a la página de su reserva, y desde ahí puede escribir. El carrito se vacía recién con el pago aprobado. No ofrecerlo si los precios están ocultos (`show_prices`).
Grow: `client/src/utils/pagoMercadoPago.ts`, `useReconciliarPagoPendiente.ts`.

**4.5** Etiqueta de pago en lista y detalle, pagos para revisar (vista `payments_to_review`) con "Marcar como resuelto" en "Para hacer" del inicio (`admin/src/lib/orderTodo.ts`; quedó afuera de la 3.3 porque no existían los pagos) y advertencia al cancelar una reserva pagada: hay que reembolsar. Ocultar "Eliminar" si entró un pago: la base ya lo rechaza.

**4.6** Hoy los Términos dicen "no hay pagos online" y que la compraventa se celebra al pagar y entregar. Versión distinta según lo que tenga activo el comercio. Página y tabla de arrepentimiento, y su sección en el admin. Datos del titular en Configuración (razón social, CUIT, domicilio).
Grow: `2026-12-02-arrepentimiento.sql`, `client/src/utils/ventaADistancia.ts`, `ArrepentimientoPage.tsx`, `ArrepentimientosPage.tsx`, arquitectura v14 §13.7.

**4.7** Pago aprobado, abandonado, vencido, rechazado, reembolsado y aprobado después de vencer, en retiro y en delivery. Trampas ya conocidas en Grow: `docs/HANDOFF-grow-pagos.md`. Resultados, en HANDOFF-renovacion.md.
**No se activa en un comercio real sin la revisión legal y las credenciales de producción del negocio. Si vende alcohol, tampoco sin la 5.1 y la respuesta de Mercado Pago.**

## Etapa 5. Que el dueño trabaje menos

Cada tarea es independiente.

| #   | Tarea                                                     | Modelo | Esfuerzo | Estado             |
| --- | --------------------------------------------------------- | ------ | -------- | ------------------ |
| 5.1 | "+18" solo cuando corresponde                             | Opus   | alto     | Hecha (27/12/2026) |
| 5.2 | Horarios por día y pausa con fecha de vuelta              | Opus   | alto     | Hecha (27/12/2026) |
| 5.3 | Stock numérico opcional                                   | Opus   | alto     | Hecha (27/12/2026) |
| 5.4 | Marcas y cambio de precios por porcentaje, con "Deshacer" | Opus   | alto     | Hecha (27/12/2026) |
| 5.5 | Catálogo rápido                                           | Sonnet | medio    | Hecha (27/12/2026) |
| 5.6 | Reportes                                                  | Opus   | alto     | Hecha (27/12/2026) |
| 5.7 | Planilla de Excel                                         | Opus   | alto     | Hecha (27/12/2026) |

**5.1** Hecha el 27/12/2026. Cambió respecto de lo que sigue: la marca tiene tres valores (ninguna, alcohol, otros +18 como cigarrillos) y la leyenda queda en el pie si la tienda vende alcohol.

Marca "Bebidas alcohólicas" en la categoría. La casilla y la leyenda aparecen solo si hay alguna en el carrito, y lo valida también el servidor. Franja horaria de venta de alcohol opcional, que carga el dueño: cambia según la jurisdicción y hay que confirmarla. Lo leído en la 4.1 (CONSULTA-LEGAL.md): la entrega a domicilio puede tener su propio horario, en la provincia de Buenos Aires cambia entre verano e invierno, y en CABA los kioscos no pueden vender alcohol.
Cuidado: la migración no puede adivinar qué categorías son. Hasta que el dueño las marque, se sigue pidiendo siempre.

**5.2** Hecha el 27/12/2026. La regla quedó en `shared/utils/schedule.ts` y en `is_open_at`.

Horario por día, con días cerrados y dos franjas, para el local y para el delivery.
Cuidado: **los horarios de Grow no aceptan pasar la medianoche** y acá sí hace falta (20:00 a 02:00). La regla está en `useAppStatus` y en el servidor: cambiar las dos juntas. Conservar los horarios actuales al migrar.
Grow: `horarios_validos`, `EditorHorarios.tsx`, `reabrir_tienda_pausada`.

**5.3** Hecha el 27/12/2026. La regla quedó en `shared/utils/stock.ts` y en `create_order`; el stock se cambia solo con `adjust_stock` y `set_stock`.

`stock` vacío = no se controla y sigue valiendo "Agotado". Se descuenta al reservar y vuelve al cancelar o vencer. Ajuste rápido, "Vendí en mostrador", "Últimas N unidades" y aviso de stock bajo.
Grow: `2026-12-10-stock-numerico.sql`, `2026-12-10-proteger-stock.sql`, `docs/HANDOFF-grow-stock.md`.

**5.4** Hecha el 27/12/2026. La marca la ordena la base (`brand_key`) y los precios se cambian solo con `change_prices`.

En dos entregas:

- **a) Marca.** Campo opcional en el producto, con sugerencias de las ya cargadas para no repetir "Coca Cola" y "Coca-Cola". Ponerla a varios productos juntos, filtro por marca y "Sin marca" en el admin, y que el buscador de la tienda también la mire.
- **b) Precios.** Subir o bajar un porcentaje a una marca, una categoría o los productos elegidos, con redondeo, vista previa, historial y "Deshacer". Las reservas ya hechas no cambian.

Cuidado: una marca vacía o inexistente es un error, nunca "todo el catálogo". La página Marcas (renombrar, unir, "por revisar") queda para más adelante.
Grow: `normalizar_marca`, `ajustar_precios`, `deshacer_cambio_precios`, `AjustePreciosModal.tsx`, `docs/HANDOFF-grow-precios-por-marca.md`.

**5.5** Duplicar, editar el precio en la tarjeta, filtro "Sin foto" y recuperar eliminados. Hoy eliminar es definitivo. Toda consulta que liste productos tiene que descartar los eliminados. De paso, volver a subir los 5 productos que tenían la foto guardada dentro de la base.

**5.6** Hecha el 27/12/2026. La calculan `sales_report` y `unsold_products`; desde el panel solo se eliminan las reservas canceladas.

Vendido (solo entregadas y retiradas), ticket promedio, más vendidos, retiro contra delivery y "Sin ventas". El envío va aparte de lo vendido. Calculado en la base; los gráficos, con CSS o SVG propio.
Grow: `reporte_ventas`, `productos_sin_ventas`.

**5.7** Hecha el 27/12/2026. La regla quedó en `admin/src/lib/catalogSheet.ts` y en `apply_catalog_sheet`.

Bajar el catálogo (marca incluida), editarlo y subirlo con vista previa; productos nuevos incluidos, que entran pausados.
Grow: `planilla.ts`, `planillaExcel.ts`, `aplicar_planilla`, `cargar_planilla`.

## Etapa 6. Listo para vender

| #   | Tarea                                  | Modelo | Esfuerzo | Estado    |
| --- | -------------------------------------- | ------ | -------- | --------- |
| 6.1 | Sacar el negocio del código            | Sonnet | medio    | Hecha     |
| 6.2 | Pasar a Cloudflare Pages               | Opus   | alto     | Hecha     |
| 6.3 | Vista previa al compartir              | Sonnet | medio    | Hecha     |
| 6.4 | Guía de instalación y manual del dueño | Sonnet | medio    | Hecha     |
| 6.5 | Versión animada al día                 | Sonnet | medio    | Pendiente |

**6.1** Nombre, logo y textos desde `store_config`, usando `logo_url`, que ya existe. Los colores quedan en las variables de `index.css`; hay unos 315 colores escritos a mano, así que pasar solo los de marca. "Creado por Garel" se conserva. No renombrar las claves de `localStorage`: se perderían carritos y favoritos.

**6.2** Dos proyectos de Pages y headers de seguridad. La política de contenido tiene que permitir los reproductores de TikTok e Instagram, sus imágenes y la conexión en vivo con Supabase. No apagar Vercel hasta probar todo. Después, activar de nuevo los avisos y revisar la dirección de regreso de Mercado Pago.
Grow: `client/public/_headers`, arquitectura v14 §3.3.

**6.3** Título, descripción e imagen al compartir la tienda por WhatsApp, y link directo a un producto. Resuelve también la "página de detalle" pendiente, con una ficha simple.
Grow: `client/public/_worker.js`.

**6.4** Checklist para instalar cada comercio (cuentas, base, administrador, dominio, pagos) y un manual corto, por tarea, para el dueño.
Grow: `docs/instalacion-cliente.md`, `docs/manual-dueno/`.

**6.5** Decisión del usuario (27/12/2026): la versión animada pasa a ser la **principal** en `master`, sin perder la clásica. Lo que cuente sale de la configuración de cada comercio. Pasar `master` a `diseno/home-animada-5` y probar checkout y seguimiento. Conviene hacerlo al cerrar cada etapa, no todo junto al final. Al terminar, actualizar lo que la landing promete de Tienda Express: hoy dice que los precios se cambian de a uno y que no cobra online.

## Alcance

La renovación termina con las funciones de la etapa 5 (D2, 24/12/2026). Lo que en el análisis figura como "Más adelante" queda afuera y se cobra aparte. La etapa 6 no suma funciones de catálogo ni de cobro: prepara la instalación de cada comercio.

## Orden recomendado

0 → 1 → 2 → 3 → 4, y de la 5 lo que más pese para el próximo cliente. La 5.1 y la 5.4 se pueden adelantar después de la 2.1. La 5.3 va antes de cobrar de verdad. Si aparece un cliente antes, alcanza con las etapas 0 a 3 más 6.1, 6.2 y 6.4.

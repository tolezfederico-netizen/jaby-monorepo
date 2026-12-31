# Antojos Ya (repo "Jaby" / "Antojos Express")

Tienda online de bebidas y antojos (negocio local argentino). El cliente arma el pedido, se registra en Supabase y se redirige a WhatsApp con un mensaje pre-armado. No hay pasarela de pago. Incluye panel admin.
Nombre comercial actual: **Antojos Ya**. El repo, los paquetes npm y las claves de localStorage conservan los nombres viejos (`jaby`, `antojos-express-*`): no renombrar sin pedirlo.
Se vende como **Tienda Express** a comercios de barrio de productos variados: lo nuevo no puede depender de un negocio en particular.

**En curso (desde el 23/12/2026): renovación con lo aprendido en Grow.** Al empezar un chat, leer `docs/HANDOFF-renovacion.md` y, de `docs/PLAN-renovacion.md`, solo la etapa que toque. El porqué está en `docs/ANALISIS-renovacion.md`.

**Admin nuevo (desde el 30/12/2026):** la v2 reemplazó al admin viejo en `admin/`. Para trabajar en el panel, leer `docs/HANDOFF-admin-v2.md`. El viejo quedó en la etiqueta `admin-v1`.

**Tienda renovada (en curso desde el 30/12/2026):** para trabajar en `client/`, leer `docs/HANDOFF-tienda-v2.md`. La maqueta aprobada es `docs/mockups/tienda-v2.html`.

**Paquetes de venta (en curso desde el 31/12/2026):** Vidriera, Mostrador y Completo, cada uno una rama con su código. Antes de tocar algo de eso, leer `docs/PAQUETES.md`. Los importes no van en el repo. A un cliente se le entrega sin historial, con `entrega/entregar.mjs`: un archivo interno nuevo en la raíz se suma a `.gitattributes`.

## Forma de trabajo con Claude Code

- **Roles**: Claude analiza, edita, corre lint y build, y se revisa. El usuario aprueba el SQL, corre `supabase db push`, despliega funciones, maneja secrets y credenciales, prueba en el navegador y lanza el push. Claude no usa ni imprime tokens o secretos.
- **Respuestas**: en español rioplatense, cortas: archivos tocados, resultado de las verificaciones y decisiones tomadas. Un paso por vez cuando hay SQL o pruebas del usuario de por medio.
- **Skills**: `/entregar` al terminar una tarea; `/cerrar-chat` antes de cambiar de chat.
- **Grow** (`C:/Users/Garel/Desktop/Grow`) es referencia de solo lectura: no editarlo ni usar su base. Adaptar, no copiar.

### Semáforo de contexto

Al final de cada respuesta que use herramientas, una línea: `Contexto: verde | amarillo | rojo` (con el motivo si no es verde). Es una estimación:

- **Verde**: chat corto, una sola tarea.
- **Amarillo**: unos 25 intercambios, muchas capturas, varios archivos grandes leídos o un cambio de tema. Leer por partes y no releer.
- **Rojo**: chat ya resumido automáticamente, más de 40 intercambios o tarea nueva sin relación. Proponer `/cerrar-chat` antes de seguir.

### Modelo y esfuerzo por tarea

Claude no puede cambiar su modelo ni su esfuerzo: si no coinciden con la tarea que viene, avisarlo en una línea **antes** de empezarla. El plan ya indica los de cada tarea; para el resto:

| Tarea                                                                                                                   | Modelo | Esfuerzo |
| ----------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| Preguntas, leer y explicar código, buscar algo, revisar capturas                                                        | Haiku  | bajo     |
| Cambios chicos o medianos en una o dos pantallas, estilos, textos, documentación                                        | Sonnet | medio    |
| SQL, RLS, migraciones, pagos, seguridad, cambios en varios paquetes, diseño de una función, errores que no se entienden | Opus   | alto     |

Para gastar menos: buscar y leer por partes, resumir las salidas de comandos y un chat por tarea.

## Estructura (monorepo, npm workspaces)

- `client/` tienda pública (React 18 + Vite 5 + TS). Tema **oscuro**. Puerto dev por defecto de Vite.
- `admin/` panel de administración (mismo stack). Tema **claro**. Dev en puerto 5174. Deploy en Cloudflare Pages (y todavía en Vercel).
- `shared/` paquete `@jaby/shared`: schemas Zod, tipos, utils, `lib/media-*`, `supabase.ts`. Se consume como TypeScript fuente (sin build); los subpaths expuestos están en `shared/package.json` (`exports`): si agregás un archivo importable por ruta, agregalo ahí.
- `supabase/` migraciones SQL y Edge Functions (`create-order`, `fetch-media-thumbnail`, `notify-new-order`, `mp-create-preference`, `mp-webhook`, Deno). `supabase/config.toml`: `verify_jwt` de las funciones (afecta al deploy); el resto es solo local. **Nunca `supabase config push`.**

Rutas: client `/` (portada animada, `HomePage.tsx`), `/productos` (catálogo, `?categoria=`, `?buscar=`, `?orden=`, `?marca=`; la lógica en `lib/catalog.ts`), `/producto/:id` (ficha sobre la página en la que se estaba; un enlace directo la abre sobre el catálogo), `/checkout`, `/pedido/:id?t=token` (seguimiento), `/privacidad`, `/terminos`, `/arrepentimiento`. Admin (menú en `lib/sections.ts`): Inicio `/`, Reservas `/orders` (`/listas`, `/historial`, `/:id`; Arrepentimientos en `/arrepentimientos`), Stock `/stock`, Productos `/products` (Categorías en `/categories`), Precios `/precios`, Vidriera `/vidriera`, Clientes `/customers`, Reportes `/reportes`, Configuración `/settings` (`/delivery`, `/avisos`, `/datos`), Login. `/orders` la abren los avisos: las direcciones viejas tienen que seguir andando ("Trampas" del handoff).

## Comandos (desde la raíz)

- `npm install` (Node 24: ver `.nvmrc`; engines `24.x`. Vercel ya no construye con Node 20)
- `npm run dev` levanta client + admin. `npm run build:client` / `build:admin` / `build`.
- Los builds de las dos apps corren `tsc -p tsconfig.build.json && vite build` (fallan ante errores de tipos). Ese tsconfig deja afuera los tests: Vercel no instala Vitest.
- `npm run typecheck` (cada app con su TypeScript 5.9; no usar `npx tsc` en la raíz) y `npm test` (Vitest, config en `vitest.config.ts`).
- `npm run lint`, `npm run format:check`, `npm run format`. Prettier: sin punto y coma, comillas simples, 2 espacios, 100 columnas.
- Los tests (`*.test.ts` junto al código) cubren lógica pura (WhatsApp, precios, horarios y carrito) y, en `pruebas-sql/`, el SQL y los permisos por rol sobre un Postgres en memoria (`base.ts`; no toca la base publicada). El resto se valida con typecheck + build + lint + probar a mano en el navegador.
- Variables: `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en `admin/.env.local` y `client/.env.local` (ignorados por git; ver `.env.example`). Nunca leer, imprimir ni commitear `.env*`.

## Backend (Supabase, plan gratuito, sa-east-1)

Postgres, Auth (email/clave para admin), Storage (buckets `Productos` y `media-thumbnails`), Realtime, Edge Functions. El plan gratuito pausa el proyecto por inactividad.

- Las migraciones versionadas en `supabase/migrations/` arrancan en septiembre 2026. Foto del esquema `public` completo (tablas, funciones, triggers, RLS, grants) en `supabase/schema.sql`: es referencia, no una migración. Regenerarla con `pg_dump --schema-only --schema=public --no-owner` (PostgreSQL 17, session pooler) después de cambios de DB, y actualizar `ULTIMA_EN_SCHEMA` en `scripts/armar-base-nueva.mjs`.
- Comercio nuevo (`docs/INSTALACION.md`): las migraciones no arrancan de cero; la base se arma con `node scripts/armar-base-nueva.mjs` (`schema.sql` + `scripts/base-nueva-*.sql`). Un bucket, política de Storage, tabla en vivo o tarea de `pg_cron` nueva se suma también en `base-nueva-despues.sql`. El manual del dueño es `docs/MANUAL-DUENO.md`, uno solo para los tres paquetes con marcas (se entrega en PDF, `entrega/manual.mjs`): si cambia una pantalla del panel, revisarlo.
- **Cambios de DB siempre como migración nueva + `supabase db push`. Nunca SQL directo contra producción** (ya causó una desincronización de historial). El historial está reconciliado desde el 21/10/2026: `db push` funciona; antes de aplicar, `supabase db push --dry-run`.
- El MCP de Supabase, si está configurado, es de este proyecto (`zeuavbkhpvgxlgkcvwwy`): confirmarlo antes de consultar. Desde el 26/12/2026 tiene **escritura**, a pedido del usuario y solo para esta base de prueba: Claude cambia datos con `execute_sql` cuando el usuario lo pide, mostrando antes el SQL. El esquema sigue yendo por migración. En la base de un cliente, solo lectura. No usar `apply_migration`: registra otra versión y rompe el historial de `db push`. No volcar nombres, teléfonos ni direcciones en el chat.
- `orders.total` **ya incluye** `delivery_cost`: no volver a sumarlo.
- Reportes: los calcula la base (`sales_report` y `unsold_products`, solo administradores). Vendido son las reservas `completed` por `completed_at`, sin el envío y sin las de pago devuelto. Desde el panel solo se eliminan las canceladas: una completada se archiva, para que no salga de los reportes.
- `products.out_of_stock_since` lo mantiene un trigger BEFORE UPDATE (agotado a mano o stock en 0): **nunca setearlo desde el frontend**.
- Productos eliminados: eliminar es poner `products.deleted_at` (un trigger pone la fecha y los deja pausados y sin destacar). **Toda consulta que liste productos descarta los eliminados**; el borrado definitivo es un DELETE desde "Eliminados".
- Stock: `products.stock` null = no se controla; en 0 la tienda lo muestra agotado sin tocar `is_out_of_stock`. Se cambia **solo** con `adjust_stock` (suma, resta o venta en mostrador) y `set_stock`, y con `save_stock_load` (varios juntos; se deshace con `undo_stock_load`, cada carga queda en `stock_loads`) y `save_product` (producto y stock en una transacción): un trigger rechaza la escritura directa. `create_order` lo descuenta y al cancelar o vencer vuelve solo, según `stock_movements`. Para saber si algo está agotado o cuánto se puede reservar, usar `shared/utils/stock.ts`, nunca `is_out_of_stock` solo. El checkout avisa si no alcanza pero no baja cantidades ni frena el envío: lo que falta puede ser de una reserva propia sin pagar o sin respuesta.
- Marca: `products.brand`, opcional y legible sin sesión (no poner proveedores ni notas). La base la escribe siempre de una sola forma (`brand_key` y el trigger `products_normalize_brand`): en el frontend alcanza con comparar por igualdad. A varios juntos, con `set_products_brand`.
- Precios por porcentaje: solo con `change_prices`, que recibe los productos uno por uno con el precio que mostró la vista previa; no sumarle un "todo el catálogo". Deja historial en `price_changes` y se deshace con `undo_price_change` (vuelve lo que no se tocó después). La cuenta está en `admin/src/lib/prices.ts` y en `adjusted_price`: **si cambia una, cambiar la otra** (lo controla `pruebas-sql/precios.test.ts`).
- Planilla de Excel (Productos → Excel): se aplica solo con `apply_catalog_sheet`, todo o nada. Cuenta solo lo que se editó respecto de los valores que el archivo guarda en una hoja oculta; una celda vacía nunca borra; una fila sin código es un producto nuevo, que entra pausado; las categorías no se crean desde ahí. En `price_changes`, `percentage` y `rounding` vacíos = planilla. Dos productos son el mismo si coinciden nombre **y** descripción: la regla está en `admin/src/lib/catalogSheet.ts` y en `product_key`, y la de marcas en `lib/brands.ts` y en `brand_key`: **si cambia una, cambiar la otra** (lo controla `pruebas-sql/planilla.test.ts`). `exceljs` se carga solo al usarla.
- El pedido se crea solo vía Edge Function `create-order`, que valida el formato y llama a la función de la base `create_order` (solo `service_role`): ahí están precios, horarios, mínimo, límite de 3 reservas cada 10 minutos por teléfono y el guardado, todo en una transacción. El frontend nunca es fuente de verdad de precios. Los `raise exception` sin código (P0001) de `create_order` se le muestran al cliente tal cual.
- `orders.attempt_key`: clave de intento que manda el checkout (`client/src/lib/attemptKey.ts`). Repetida, `create_order` devuelve la reserva ya creada.
- `orders.public_token`: código del enlace de seguimiento. La tienda lee la reserva solo con `get_order_tracking(id, token)`, que **no devuelve nombre, teléfono, domicilio ni notas**: el enlace se puede compartir. No sumarle datos personales.
- Pago online (`docs/PAGO-ONLINE.md`): `mercadopago_enabled` y `mercadopago_delivery_enabled` se prenden por SQL al instalar, nunca desde el admin. Una reserva se da por pagada **solo** con `register_payment` (la llama `mp-webhook`, que verifica la firma y consulta el pago). El pago lo abre `mp-create-preference`; el carrito se vacía recién con el pago aprobado en la base (`PendingPaymentSync`), nunca por lo que diga la dirección al volver; a Mercado Pago **nunca** van datos personales. De `orders`, el admin solo puede escribir `status` e `is_archived`: si hace falta otra columna, sumarla al `grant` en una migración.
- Aviso de reserva nueva: `pg_cron` corre `notify_new_orders()` cada minuto y llama a `notify-new-order` (`verify_jwt = false`: los permisos se controlan adentro). El texto se ve con la pantalla bloqueada: **nunca nombre, teléfono, domicilio ni notas**. `notification_config.vapid_keys` no se lee ni se imprime. Cada dispositivo se activa en Configuración (`admin/src/lib/notifications.ts`) y lo muestra `admin/public/sw.js`, que no guarda nada en caché.
- Arrepentimiento: `withdrawal_requests` se crea solo con `request_withdrawal`; `anonymize_customer` también borra sus datos. Los Términos dependen de lo que tenga activo el comercio (`docs/PAGO-ONLINE.md`).
- Horarios: `store_config.business_schedule` y `delivery_schedule`, 7 días desde el lunes con 0 a 2 franjas; una franja que pasa la medianoche es del día en que abre. Para el delivery, el local también tiene que estar abierto. La regla está en `shared/utils/schedule.ts` y en `is_open_at` / `is_valid_schedule`: **si cambia una, cambiar la otra** (lo controla `pruebas-sql/horarios.test.ts`). `reopens_on` es el día en que la tienda desactivada vuelve sola (`reopen_paused_store`, cada minuto); una tienda activa no puede tenerlo. `delivery_paused_until` es el corte de delivery por hoy: se pone **solo** con `set_delivery_paused` , vuelve solo, y vencido no cuenta; no usar `delivery_enabled` para eso, que cambia los Términos.
- Teléfonos: siempre `549` + área + número (`normalizePhone` y `formatPhone` en `shared/utils/phone.ts`). La regla está copiada en `create-order/phone.ts`: **si cambia una, cambiar la otra** (lo controla `pruebas-sql/telefonos.test.ts`).
- Un cliente se elimina solo con `anonymize_customer(id)` (administradores): borra la ficha y nombre, teléfono, domicilio y notas de sus reservas (`orders.anonymized_at`), y lo rechaza si tiene reservas en curso. Si se agrega un dato personal a `orders`, sumarlo ahí.
- DELETEs: confirmar filas afectadas (patrón existente). Respetar RLS: lectura pública donde corresponde, escritura solo administradores.
- Administrador es quien está en la tabla `admins`; tener sesión no alcanza. Las policies nuevas van `to authenticated` con `(select public.is_admin())`, nunca con `auth.role() = 'authenticated'`. Altas y bajas en `docs/ADMINISTRADORES.md`.
- Los schemas de pedido están duplicados a mano: `shared/schemas/order.ts` (npm/Zod) y `supabase/functions/create-order/index.ts` (Deno/esm.sh). **Si cambia uno, revisar el otro.**

## Patrones de código

- Vista previa al compartir: la escribe `client/public/_worker.js` (solo Cloudflare Pages) leyendo `store_config` y `products`; si cambian esas columnas, revisarlo (`lib/shareWorker.test.ts`).
- Datos: React Query. Client: `staleTime: Infinity` + invalidación por Realtime (`postgres_changes`) para productos y config. Admin: pedidos con polling de 60 s + invalidación manual tras cada acción.
- Respuestas de Supabase se validan con Zod (`Schema.parse`) en los hooks.
- Cada app tiene sus hooks en `src/hooks/` y su `lib/supabase.ts`/`queryClient.ts`; la lógica compartida va en `shared/`.
- Estilos: **CSS Modules** (`*.module.css` junto a cada componente) + variables globales en `src/index.css` (`--color-primary: #E91E8C`, superficie `#1A1A2E`, fondo client `#0D0D1A`). Reutilizar variables, no hardcodear colores nuevos. Marca: rosa `#E91E8C` + azul oscuro `#1A1A2E`; el header usa degradé de ambos.
- Portada: la animada (`pages/HomePage.tsx`, `src/home/`) es la principal; con `VITE_PORTADA=clasica` (se lee al compilar, `lib/storefront.ts`) `/` es el catálogo. Lo que cuenta la portada sale de la configuración vía `home/storeTexts.ts`: **si el comercio no tiene delivery o pago online, no se nombra**. Las piezas comunes están en `components/CatalogParts.tsx`; un enlace al catálogo usa `CATALOG_PATH`, no `/`.
- Seguimiento: `lib/orderTracking.ts` decide la escena (`home/Cuadra.tsx`), el botón principal y los textos según estado y modalidad. El aviso de reserva en curso (`components/OrderInProgress.tsx`) sale de lo guardado en el dispositivo y dura 3 días. "Repetir" agrega lo que haya (`lib/repeatOrder.ts`, `hooks/useRepeatOrder.ts`).
- Marca del comercio: el nombre (`store_name`) y el logo (`logo_url`, se sube en Configuración) salen de `store_config`; **nunca escribirlos en el código**. Los colores de marca son las variables `--color-primary*`, `--color-brand-dark*` y `--color-card` de cada `index.css`; fuera del CSS quedan el `theme-color` de los `index.html`, `manifest.webmanifest`, los íconos del admin y el encabezado de la planilla (`lib/catalogSheetFile.ts`).
- Carrito: Context API + reducer (`client/src/context/CartContext.tsx`). localStorage: `antojos-express-cart`, `antojos-express-last-order` (ítems con `product_id`; snapshots viejos resuelven por nombre normalizado), `antojos-express-favorites`, `antojos-express-pending-payment` (reserva que espera el pago online), `antojos-express-customer` (datos de la persona, solo si lo marca). Con el local cerrado la reserva se arma igual y se envía recién al abrir. Envolver siempre lecturas/escrituras en try/catch.
- Flujo de pedido: (pending_payment →, solo con pago online) pending → confirmed → in_progress → completed, igual en las dos modalidades; `cancelled` desde cualquiera de los tres primeros. En un retiro, in_progress es "Lista para retirar" y completed "Retirada"; en delivery, "En camino" y "Entregada" (`admin/src/lib/orderStatus.ts`). El trigger `orders_validate_status` rechaza otros pasos y pone las fechas (`*_at`): **nunca mandarlas desde el frontend**. Volver atrás es solo con `undo_order_status`, que borra la fecha del paso, desarchiva y, en una cancelada, descuenta de nuevo el stock, todo o nada; no vale con pago devuelto o para revisar, ni en una cancelada con pago online. A qué paso vuelve está ahí y en `getPreviousStatus` (`admin/src/lib/orderStatus.ts`): **si cambia una, cambiar la otra**. Pedidos con `is_archived` se excluyen de contadores y filtros activos.
- Lo que espera al dueño se arma en `admin/src/pages/HomePage.tsx`, con las mismas consultas que cada sección: si se suma un estado o algo para resolver, agregarlo ahí.
- Contenido multimedia (`media_content`): TikTok e Instagram Reels. El oEmbed de TikTok ya no devuelve miniatura: el thumbnail se sube a mano en ambos (`thumbnail_source: 'manual'`); la Edge Function `fetch-media-thumbnail` queda como intento que nunca pisa una miniatura existente. Máx. 10 por plataforma. Destacados: máx. 6 (`MAX_FEATURED_PRODUCTS` en admin; si falla el 5.º/6.º, revisar trigger/constraint en la DB).
- Banner promocional: editable desde Vidriera; el admin usa su propio `hooks/useBanner.ts` (el de la tienda filtra `is_active`).
- Privacidad (Ley 25.326): checkout informa el uso de datos y tiene checkbox opcional `marketing_consent` (guardado en `customers` con fecha; solo se pone en true, nunca se revoca solo). Política en `/privacidad` (`PrivacyPage.tsx`). Si se agregan datos nuevos o usos nuevos (ej. envío de promociones), actualizar esa página.
- Lenguaje de reserva (como en Grow): tienda, admin, WhatsApp y Edge Function hablan de **reservas**, nunca de compra, venta ni pedido (tablas, estados y rutas conservan los nombres técnicos `orders`, `pending`…). La reserva no obliga al pago; la compraventa se celebra con el pago y la entrega (local o domicilio). Términos en `/terminos` (`TermsPage.tsx`).
- Mayores de 18: `categories.age_restriction` es `none`, `adults` (cigarrillos) o `alcohol`; null = sin definir, que pide la edad por las dudas. El checkout exige "Soy mayor de 18" solo si hace falta (`is_adult`; no se guarda) y el footer lleva la leyenda si la tienda vende alcohol. El horario de venta de alcohol (`store_config.alcohol_*`, retiro y delivery por separado, vacío = sin límite) alcanza solo a `alcohol`. La regla está en `client/src/lib/alcohol.ts` y en `create_order`: **si cambia una, cambiar la otra**.
- No agregar librerías de gráficos: el gráfico de Reportes es CSS propio.
- Textos de UI en español rioplatense.

## Reglas de trabajo

- Cambios chicos y enfocados; no refactorizar de paso. Antes de dar algo por hecho: `npm run build` (y lint si se tocó lógica).
- Cambios visuales: revisar mobile y desktop (la tienda se usa sobre todo desde el celular).
- Admin, estilo «Calma» (`docs/HANDOFF-admin-v2.md`, "Reglas" y "Estilo"): hoja blanca sobre gris con líneas finas, sin cards; el rosa solo para lo que le toca hacer al dueño y un único botón principal por pantalla. Colores en las variables de `admin/src/index.css`. Reutilizar `SectionHeader`, `Block`, `Dialog` (`ConfirmModal` para confirmar), `Switch`, `useToast` y `src/styles/*`. Lo que cambia con un toque se deshace; un formulario usa `useUnsavedWarning`. Filtros en la dirección, nunca un nombre o un teléfono. Móvil: menú abajo; lo que se fije al pie se apoya en `--bottom-bar`. En CSS Modules, a igual especificidad gana la regla posterior: poner overrides al final o subir especificidad.
- No commitear ni pushear sin que se pida. Repo: `tolezfederico-netizen/jaby-monorepo` (rama `master`); ambas apps se despliegan con cada push en Cloudflare Pages y, mientras no se apague, en Vercel (`vercel.json`). En Pages, los enlaces directos andan porque no hay `404.html`: no agregar uno. La política de contenido y los headers están en `public/_headers` de cada app: **un dominio externo nuevo hay que sumarlo ahí**.

## Pendientes

`docs/PLAN-renovacion.md` (tareas en orden, con modelo y esfuerzo) y `TODO.md` (solo lo que el plan no cubre).

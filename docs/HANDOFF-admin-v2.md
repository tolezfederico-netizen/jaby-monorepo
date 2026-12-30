# HANDOFF: admin v2

## Para arrancar un chat nuevo

Leer `CLAUDE.md` y este documento. No hace falta recorrer de nuevo el admin: el diagnóstico está acá. De Grow (`C:/Users/Garel/Desktop/Grow`, solo lectura) sirve `docs/HANDOFF-grow-admin-v2.md` para ver cómo se resolvió algo puntual, y `docs/guia-de-estilo-admin-v2.md` para el estilo «Calma».

Las reglas de base de datos, git y despliegue son las de `CLAUDE.md`. Lo que ahí dice sobre el **diseño** del admin vale para `admin/`, no para la v2.

## Estado en una línea

**30/12/2026:** pasos 1 (base y menú), 2 (Reservas), 3 (deshacer), 4 (Stock y Productos, con Categorías), 5 (Precios y Vidriera) y 6 (Inicio, Clientes y Reportes, con el corte de delivery) programados en la rama `admin-v2`, más Configuración rehecha (adelantada a pedido del usuario, que quiso los bloques de Grow). Las migraciones de los pasos 3, 4 y 6 están aplicadas y `schema.sql`, regenerado. La rama es local, **sin push**. Los pasos 1 a 6 están commiteados. Propuesta, maqueta y estilo (**Calma**) aprobados: la maqueta (`docs/mockups/admin-v2.html`, se abre con doble clic, datos inventados) es la referencia de cómo se ve cada pantalla.

## Próximo paso

El usuario pidió el 30/12/2026, para un chat nuevo: **publicar la tienda y reemplazar el admin viejo por la v2** (Opus, alto: es un despliegue). En este orden, un paso por vez, y parando después de cada push para que lo pruebe.

**1. Publicar la tienda, con el corte de delivery.**

- La migración ya está aplicada: solo falta el código. `master` no avanzó desde que salió la rama (al 30/12/2026): `admin-v2` entra con un merge directo.
- Subir `master` con la rama adentro publica la tienda. `admin/` no cambió, así que el panel publicado sigue siendo el viejo; `admin-v2/` viaja como código, pero nadie la compila. Subir `master`, no la rama: la rama puede crear vistas previas.
- Antes: `npm test`, lint, `npm run build` y `git diff --stat origin/master -- client shared admin`. Cambian `package.json` y `package-lock.json` (workspace nuevo): mirar que Cloudflare Pages y Vercel compilen bien.
- Lo prueba el usuario: cortar el delivery desde la v2 local (la base es la misma), ver que la tienda publicada diga cuándo vuelve y deje solo retiro, y reponerlo.

**2. Que el usuario mire la v2 con su sesión**, en la computadora y en un celular, antes de reemplazar: Stock, Productos, Precios, Vidriera, Inicio, Clientes y Reportes se probaron casi todo con datos inventados. Falta también subir una miniatura de verdad. Quedó "PRUEBA paso 4" en Eliminados, para probar "Borrar definitivamente".

**3. Reemplazar `admin/`.** Propuesta, **sin confirmar con el usuario**: dejar la v2 en la carpeta `admin/` y sacar la vieja, que queda en el historial con una etiqueta (`admin-v1`).

- Así no se toca nada en Cloudflare ni en Vercel (`build:admin`, `admin/dist` y los watch paths siguen igual), y la **dirección es la misma**: los avisos activados en cada dispositivo y las sesiones siguen andando. La otra opción, apuntar el proyecto a `admin-v2/dist`, deja dos paneles para mantener.
- Para volver atrás: en Cloudflare, "Rollback" al despliegue anterior; en el repo, un revert. Las migraciones no rompen el admin viejo.
- Al mover la carpeta: `workspaces` y scripts de `package.json`, nombre del paquete (`antojos-express-admin`), `package-lock.json`, `vitest.config.ts`, puerto 5174, `.claude/launch.json`, el comentario de `public/_headers` y `admin/.env.local` (está ignorado por git: moverlo sin leerlo).
- `pruebas-sql/precios.test.ts` y `planilla.test.ts` importan de `admin/src/lib`: confirmar que las funciones siguen ahí.
- Probar las direcciones viejas de "Trampas", el aviso de reserva nueva con la app instalada (cambió el `manifest.webmanifest`) y el ingreso.
- Documentos: `CLAUDE.md` (estructura, rutas, comandos, los patrones del admin viejo y las reglas que dicen `admin-v2/`), `docs/MANUAL-DUENO.md` (se rehace) y `docs/INSTALACION.md` (dice "Dashboard → Activar").

**Falla 23** (los precios cambiados de a uno no quedan en el historial): el usuario la dejó afuera del paso 6. Lleva SQL.

### Qué dejó el paso 1

- **Menú** en `lib/sections.ts`: secciones, grupos, pestañas y barra del celular salen de ahí. `AdminLayout` pone el título y las pestañas (`SectionHeader`) de todas menos Inicio, Reservas, Stock y Productos; al rehacer una sección que necesite un encabezado propio, sacarla de ahí.
- **Arrepentimientos y Categorías** son pestañas de Reservas y Productos, con la dirección de siempre.
- **De paso, hasta el paso 5:** los destacados siguen en Productos.
- **Número del menú:** `useWaitingOrdersCount` (nuevas y para preparar, sin archivadas). El paso 2 tiene que contar igual. Incluye las abiertas viejas.
- **Estado de la tienda** al pie del menú y en "Más": `lib/storeState.ts`. La misma frase está en Inicio.
- **Estilo:** variables en `index.css`. Las pantallas sin rehacer tomaron letra, colores y líneas, pero conservan sus tarjetas y botones chicos. Lo que se fije al pie se apoya en `--bottom-bar`.
- **Dependencias:** `package-lock.json` se armó para que `admin-v2` use las mismas versiones que `admin`; un `npm install` común desde cero se las subía a los tres.
- Se probó con un servidor de mentira y datos inventados en 375, 1000, 1366 y 1920 px. **Falta** verlo con la sesión y la base reales, los avisos del dispositivo y un celular de verdad.

### Qué dejó el paso 2

- **Direcciones:** `/orders` (Por atender), `/orders/listas`, `/orders/historial?estado=…`, `/arrepentimientos` y la ficha `/orders/:id`. El filtro va en `?mod=`. Las viejas (`?orderId=`, `?status=`) redirigen desde `OrdersPage`.
- **Buscador:** en todas las reservas, con `lib/orderSearch.ts` (ignora acentos). Lo buscado queda en el historial del navegador, para volver de una ficha, y nunca en la dirección. Muestra hasta 100.
- **Demoras** en `lib/orderWait.ts`: 15 minutos sin contestar, 2 horas sin retirar, hora y media en camino. Con pago online se cuenta desde que se acreditó. Lo de más de un mes va en un bloque aparte y se ofrece cancelarlo.
- **Lecturas** en `hooks/useOrders.ts`: las abiertas se traen todas, sin el corte de 1.000.
- **Ventana para avanzar o cancelar:** `OrderStatusDialog`, con `useOrderDialog`. El cambio se guarda solo si la reserva sigue en el estado que se veía. Desde el paso 3, "Se retiró" y "Se entregó" no la abren.
- **Piezas nuevas:** `components/Dialog.tsx` (reemplaza a `ConfirmModal` al rehacer cada pantalla), `styles/chips`, `tags` y `notices`, `hooks/useNow.ts`. `SectionHeader` acepta resumen, números y algo a la derecha.
- "Anterior" y "Siguiente" recorren el bloque desde el que se abrió la ficha. "Pedir documento" sale de la categoría de hoy (`lib/orderAge.ts`).
- Resuelve las fallas 1, 3, 4, 5 y 7 a 15. Se probó con un servidor de mentira en 375, 1000, 1366 y 1920 px. Con la base real se probó solo la lectura (listas, historial, ficha y buscador). **Falta** cambiar el estado de una reserva real y que WhatsApp se abra desde un celular.

### Qué dejó el paso 3

- **`undo_order_status(id, estado que se veía)`** (`20270102000000_undo_order_status.sql`, pruebas en `pruebas-sql/deshacer.test.ts`). `validate_order_status` la deja pasar por la marca `app.undo_order`, que sola no alcanza: también mira que no sea un rol de la API.
- El descuento nuevo queda en `stock_movements` con el motivo `reopening` y su `order_id`: "Últimos movimientos" (paso 4) tiene que nombrarlo.
- **En la pantalla:** `hooks/useOrderUndo.ts` (volver y el aviso con "Deshacer") y `getPreviousStatus` en `lib/orderStatus.ts`. "Se retiró" y "Se entregó" van con un toque, desde `useOrderDialog`. `useToast` acepta un botón (`action`) y `isLong`; el aviso se cierra al tocarlo.
- **No se deshace** una cancelada con pago online: el reembolso puede estar en camino. La ventana lo avisa antes. Tampoco hay límite de tiempo: deshacer una completada vieja cambia los reportes de ese mes.
- Una archivada primero se desarchiva: la ficha no ofrece volver atrás.
- Se probó en 375, 1366 y 1920 px con el esquema real en memoria y datos inventados: doble toque, sin stock, sin conexión, pago online y WhatsApp bloqueado. Con la base real, Claude hizo todo el recorrido con una reserva de prueba y la dejó como estaba. **Falta** ahí el stock (esa reserva no lo controla) y un celular de verdad.

### Qué dejó el paso 4

- **Direcciones:** `/stock` (`?tarea=ingreso|mostrador|conteo`), `/stock/movimientos` (`?producto=`), `/products` (`?filter=`, `cat`, `marca`, `orden`, `q`), `/products/nuevo`, `/products/:id` y `/categories`. Los filtros se manejan con `hooks/useListParams.ts`.
- **SQL** (pruebas en `cargas-stock.test.ts` y `guardar-producto.test.ts`): `save_stock_load` y `undo_stock_load` guardan o deshacen varias cantidades juntas, `save_product` guarda producto y stock en una transacción y `sort_categories` recibe la lista completa. Las dos primeras no se repiten si se reintenta con el mismo id; el alta, tampoco.
- **Conteo:** se manda lo que se veía al escribir (`seen`). Si entra una reserva en el medio, se descuenta igual. En la ficha, en cambio, un stock que cambió rechaza el guardado y pide revisarlo.
- **Motivos nuevos** en `stock_movements`: `restock`, `count` y `undo`. Sus nombres están en `getReasonLabel` (`lib/stock.ts`).
- **Errores** (`toSaveError` en `hooks/useStock.ts`): si la base contestó, es un `RejectedError` y no guardó nada. Si no contestó, no se sabe: Stock deja fijo lo escrito hasta reintentar.
- **Sin precio no se publica** (falla 16): lo rechazan la pantalla y `save_product`. La planilla y `admin/` no pasan por ahí.
- **Elegir varios** en Productos se conserva al filtrar: marca, precios y pausar, desde la barra al pie (`styles/bottomBar.module.css`, que sube los avisos para que no la tapen). Las listas usan `styles/rows.module.css`.
- **Fotos:** al reemplazar una o borrar un producto definitivamente se borra la que no usa nadie (`removeUnusedPhoto`). Una copia comparte la foto del original. Las sueltas de antes siguen en Storage.
- **"Queda poco"** cuenta lo mismo en Inicio, Stock y Productos (`needsRestock`): incluye los que figuran en 0.
- **De paso, hasta el paso 5:** `/precios` es una página con el historial y la ventana de siempre. Los elegidos llegan por `state.ids`. Se borraron `StockModal`, `BrandModal` y `CardPrice`.
- Resuelve las fallas 16 a 22, 24 y 25. La 23 sigue: lleva SQL.
- Se probó en 375, 1366 y 1920 px con el esquema real y la migración en memoria, y datos inventados: reintentos con la conexión cortada, una reserva en el medio, deshacer, topes y rechazos. Con la base real, Claude creó un producto pausado con stock, le hizo una carga, la deshizo y lo eliminó: quedó en Eliminados como "PRUEBA paso 4". **Falta** ahí el orden de las categorías, subir y reemplazar una foto y borrar un producto definitivamente (sirve ese), y un celular de verdad.

### Qué dejó el paso 5

- **Precios:** `/precios` (`?marca=`, `cat=`) y `/precios/historial`, con `PricesHeader` (pestañas y "Con Excel"). Los elegidos en Productos siguen llegando por `state.ids`. Al aplicar pasa al historial, donde se deshace.
- **Vidriera:** `FeaturedBlock` (quitar, o sumar con buscador), `BannerBlock` y `VideosBlock`. Los videos se editan en el lugar con `BlockForm`, uno abierto por vez junto con el banner. El proveedor sale del enlace; las reglas están en `lib/videos.ts`, con tests. Subir uno renumera todos.
- Se borraron `PriceModal` y `MediaContentPage`; los estilos que usaba la planilla pasaron a `SheetModal.module.css`.
- **Ojo:** un aviso o ventana con botones no va adentro de un `<form>`: en Precios, "Seguir sin guardar" aplicaba el aumento. Se corrigió, y los botones de `ConfirmModal` ahora son `type="button"`.
- Se probó con un servidor de mentira (esquema real en memoria, datos inventados) en 375, 1366 y 1920 px. **Falta** verlo con la sesión y la base reales, subir una miniatura de verdad y un celular.

### Qué dejó el paso 6

- **Corte de delivery (P4):** `store_config.delivery_paused_until` y `set_delivery_paused(p_paused)`, en `20270104000000_delivery_pause.sql`. Corta hasta la medianoche o hasta que cierra el turno que la pasa, y vuelve solo. No toca `delivery_enabled`, así que Términos y arrepentimiento no cambian. La cuenta de cuándo vuelve está en `getDeliveryCut` y `getNextDelivery` (`shared/utils/schedule.ts`), que usan el panel y la tienda (`useAppStatus`, y el cartel de la portada).
- **Inicio** (`HomePage`, `StoreControl`, `DeliveryCutButton`, `PauseStoreDialog`): estado con sus botones, "Para resolver primero", las mismas listas que Reservas, las que esperan de más y "Tu tienda". Los números salen de las mismas consultas que cada sección. Se fueron los accesos rápidos, el gráfico y el aviso de WhatsApp Desktop. El corte también está en Configuración → Delivery.
- **Clientes:** lista (`?orden=`, `?promo=1`) y ficha en `/customers/:id` con sus reservas y "Borrar sus datos". Lo que se busca va en el historial del navegador y no en la dirección (`hooks/useHistorySearch.ts`, compartido con Reservas), e ignora acentos. El Excel se carga recién al bajarlo (`lib/customersFile.ts`). La lista dice "N reservas" con las canceladas; la ficha cuenta aparte las completadas (falla 31).
- **Reportes:** período en `?periodo=`, y cada producto lleva a su ficha.
- `OrderList` se acomoda al ancho de su bloque, no al de la pantalla (`@container`): por eso entra en la ficha del cliente.
- Se borraron `DashboardPage`, `lib/orderTodo.ts`, `useOrders` y `PauseStoreModal`. `REVIEW_LABELS` está en `lib/orderPayment.ts`.
- Se probó con el servidor de mentira en 375, 1366 y 1920 px, también sin conexión, y la tienda con el corte. **Falta** verlo con la sesión y la base reales y en un celular.

### Qué dejó Configuración (adelantada del paso 6)

- **Pestañas, como en Grow:** Horarios (`/settings`, con el alcohol), Delivery, Avisos (`/settings/avisos`, con stock bajo) y Datos (con el titular). `/settings#avisos` redirige. En el mismo orden aprobado, salvo el alcohol, que va junto al horario del local.
- **Piezas para las demás pantallas:** `components/Block.tsx` (`Block`, `Value`, `EditButton`, `BlockForm`, `Field`), `Switch`, `ToastProvider` y `hooks/useToast`, `styles/buttons.module.css` y `styles/fields.module.css`.
- **Un solo bloque abierto** (`hooks/useEditing.ts`). `useDraft` copia lo cargado al abrir: un cambio desde otro dispositivo no pisa lo escrito, y cada bloque guarda solo sus columnas. Resuelve las fallas 26, 27 y 28.
- **Salir con cambios avisa** (`hooks/useUnsavedWarning.tsx`): otro bloque, pestaña, sección, "atrás", recargar y cerrar sesión. Usarlo en todo formulario nuevo.
- Los controles antes de guardar están en `lib/settings.ts`, con tests. Instagram acepta el enlace o el usuario.
- Delivery y "Precios a la vista" se guardan al tocarlos.

### Qué muestra la maqueta

Las nueve secciones se recorren. Inicio, Reservas (lista y ficha), Stock y Productos están completas; Precios, Vidriera y Clientes, casi; Reportes y Configuración, en resumen. Se probó en 375, 1000, 1366 y 1920 px.

Detalles que la maqueta fija y la propuesta no decía:

- Reservas tiene un filtro retiro / delivery que vale para cualquier pestaña.
- "Se retiró" y "Se entregó" van con un toque y se deshacen; confirmar, avanzar y cancelar abren la ventana con el mensaje a la vista.
- En Stock, tocar "No hay" en un producto que figura en 0 lleva a contarlo: con stock controlado, "Hay" sin una cantidad no tiene sentido.
- En Stock, si una venta de mostrador supera lo que hay, no se guarda nada y dice cuál es.
- Desde Productos, los elegidos se llevan a Precios con "Cambiar precios".

## Por qué

El admin se armó sección por sección, a medida que crecía. El menú y las pantallas siguen el orden en que se construyeron y no lo que el dueño hace en el día. Lo mismo pasó en Grow y se resolvió con su admin v2.

Se busca algo intuitivo para el dueño y genérico dentro del rubro (comercios de barrio de productos variados), con funcionalidad, rapidez y robustez. No innovación por innovar. Lo técnico que ya anda se conserva.

## Decisiones del usuario

| Fecha      | Decisión                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| 30/12/2026 | La v2 va en una carpeta nueva, `admin-v2/`, en una rama aparte                                                                 |
| 30/12/2026 | `admin/` no se toca y queda como respaldo hasta que decida el reemplazo; las migraciones no tienen que romperlo                |
| 30/12/2026 | Claude tiene libertad de criterio para proponer; el usuario aprueba antes de construir                                         |
| 30/12/2026 | Primero maqueta navegable; después, tres estilos sobre una misma pantalla. Uno puede ser «Calma» con esta marca                |
| 30/12/2026 | Se construye de a un paso y se para al final de cada uno para que lo mire, empezando por base y menú                           |
| 30/12/2026 | Las secciones sin rehacer muestran la pantalla actual, así la v2 sirve desde el primer día                                     |
| 30/12/2026 | Maqueta aprobada completa, con los detalles que fija (arriba)                                                                  |
| 30/12/2026 | El estilo es **Calma**, elegido entre tres. Descartó Comanda (papeles de mostrador en columnas) y Marca (parecido a la tienda) |
| 30/12/2026 | Configuración va con bloques cerrados y uno abierto por vez, copiado de Grow en lo que se pueda; el banner pasa a Vidriera     |
| 30/12/2026 | SQL del paso 4 aprobado, con deshacer una carga de stock. Lo aplicó el usuario; el commit es local                             |
| 30/12/2026 | **No publicar nada de la v2 sin que lo pida.** Prevalece sobre cualquier permiso general de commit y push                      |
| 30/12/2026 | SQL del corte de delivery aprobado y aplicado por el usuario. La falla 23 queda afuera del paso 6                              |
| 30/12/2026 | Publicar la tienda con el corte y reemplazar `admin/` por la v2, en un chat nuevo                                              |

### Propuesta aprobada el 30/12/2026 ("Aprobar todo")

| #   | Decisión                                                                                  |
| --- | ----------------------------------------------------------------------------------------- |
| P1  | El menú propuesto más abajo, tal como está                                                |
| P2  | Vidriera junta destacados, banner y videos. Categorías va adentro de Productos            |
| P3  | Un cambio de estado se puede deshacer, también una cancelación. Lleva SQL                 |
| P4  | Un botón corta el delivery por hoy y vuelve solo. Lleva SQL y toca la tienda              |
| P5  | Una reserva nueva se marca como demorada a los 15 minutos, igual para todos los comercios |

Aprobar la idea no aprueba el SQL: cada migración se le muestra antes.

## Diagnóstico

Lo técnico está sólido: precios, stock, estados y permisos los controla la base, y las respuestas se validan. Los problemas son de organización y de uso. Lo que más pesa:

- **El menú tiene nueve secciones del mismo peso.** Contenido Multimedia (dos videos, inactivos) y Arrepentimientos (ninguno) valen lo mismo que Reservas. Reponer mercadería y cambiar precios, que se hacen todas las semanas, no figuran: están en ventanas dentro de Productos.
- **El tiempo está pensado en días.** En este rubro el cliente espera la gaseosa ahora. En Grow una reserva puede esperar; acá, no.
- **Casi nada se puede deshacer, y casi nada tiene dirección propia.**

Cómo se comprobó cada falla: **P** = probada en el panel local o con una consulta a la base; **C** = leída en el código, sin reproducir.

### Reservas

1. **"Sin atender" aparece recién a las 24 horas** (`getUnattendedUrgency`). C
2. **Inicio y Reservas no coinciden.** Las tarjetas de Inicio cuentan solo lo de hoy, pero abren la lista de siempre: "0 Pendientes" lleva a una lista de 11. P
3. **Las canceladas no tienen filtro**: son 17 de las 32 y solo se ven mezcladas en "Todas". Tampoco "Esperando el pago". P
4. "Todas" va de la más nueva a la más vieja y mezcla lo cerrado con lo abierto: la que más espera queda última. P
5. **Se puede archivar una reserva abierta**, y en las pendientes de más de 30 días "Archivar" es lo único que ofrece la tarjeta. Desaparece de Inicio y de los contadores, pero sigue abierta: retiene el stock, el cliente la ve pendiente en su enlace y no deja borrar sus datos. Hay 11 así en la base. P
6. **"Retirada", "Entregada" y "Cancelada" son finales y no se pueden deshacer.** Las dos primeras, además, con un toque y sin preguntar. C
7. **Confirmar desde la lista no ofrece avisarle al cliente**; desde la ficha, sí. Y la pregunta "¿Querés enviarle un mensaje?" no muestra qué dice el mensaje. C
8. Después de entrar a una reserva desde Inicio y cerrarla, **cambiar de filtro la vuelve a abrir** (`orderId` queda en la dirección). P
9. Un delivery que quedó "En camino" no aparece nunca en "Para hacer", aunque hayan pasado días. C
10. **La reserva no dice que lleva productos para mayores de 18**, aunque el manual pide el documento al entregar. C
11. No dice cuánto cobrar al entregar: solo se distingue la pagada online. C
12. Con envío gratis, la ficha dice "Envío: A confirmar" (`delivery_cost` en 0). C
13. Busca solo por nombre y solo en lo que está cargado: no por número ni por teléfono, y no encuentra las viejas. C
14. Si falla archivar o eliminar, no avisa: queda en la consola. C
15. `useOrders` lee sin paginar y la base corta en 1.000 filas. Con más de 1.000 en 30 días, las que se pierden son las abiertas más viejas. Hoy no pasa. C

### Productos, stock y precios

16. **Un producto sin precio se puede publicar.** El cliente lo agrega al carrito y recién al enviar le dice que no tiene precio. C
17. El alta no tiene stock: el producto sale a la venta sin límite y hay que cargarlo después, en otra ventana. C
18. **Las tarjetas son grandes**: entran tres o cuatro por pantalla. Con 17 productos se usa; con 300, no. No se puede ordenar. P
19. **El stock se carga de a un producto**, abriendo una ventana cada vez. Los movimientos se guardan, pero no se ven en ningún lado. C
20. "No hay más" es lo más común del día y exige abrir el formulario entero y guardar. C
21. El formulario se cierra con Escape o tocando afuera, sin avisar que hay cambios. C
22. Los filtros se pierden al salir, y un producto no tiene dirección propia. C
23. Los precios cambiados de a uno no quedan en el historial. La pantalla lo aclara. C
24. **El orden de las categorías no se puede cambiar**, aunque la tienda lo usa (`sort_order`). Una nueva nace con 0 y pasa adelante de las ordenadas. C
25. Las fotos reemplazadas o de productos borrados quedan en Storage: 21 archivos para 17 en uso. P

### Inicio, Clientes y Configuración

26. **Guardar un bloque de Configuración borra lo que estaba escrito sin guardar en los demás**, y dice "Cambios guardados". También pasa si otro dispositivo cambia algo. P
27. **Instagram es obligatorio**: un comercio sin Instagram no puede guardar ni el horario, porque van en el mismo formulario. P
28. Configuración mide casi ocho pantallas en el celular, con siete bloques y seis botones "Guardar cambios". Salir con algo sin guardar no avisa. P
29. "Aplicación activa" no dice si la tienda está tomando reservas: puede estar cerrada por horario. C
30. **Cortar el delivery por un rato** obliga a ir a Configuración y acordarse de prenderlo. Además, sin pago online, apagarlo quita de la tienda el botón de arrepentimiento (`getDistanceSale`), que para lo ya entregado tiene que seguir. C
31. La ficha del cliente no muestra sus reservas, y "reservas realizadas" cuenta también las canceladas. C
32. "Reservado hoy" (Inicio) incluye el envío; "Vendido" (Reportes), no. Ninguno de los dos está mal, pero no lo aclara. C

Menores: cada componente que usa `useStoreConfig` abre su propia conexión en vivo; Clientes baja toda la librería de Excel al entrar (ya estaba en `TODO.md`); Reportes no guarda el período en la dirección; y "Dashboard" está en inglés.

`admin/` queda como está: las fallas se arreglan en la v2, salvo que el usuario pida otra cosa. Las que más conviene mirar si `admin/` sigue mucho tiempo en uso son la 26 y la 27, porque hacen perder datos o traban a un comercio nuevo.

## Qué conservar

Precios con vista previa, historial y deshacer; la planilla de Excel; "Para hacer" con arrepentimientos y pagos primero; los mensajes de WhatsApp; el recordatorio de retiro; la pausa con fecha de vuelta; el editor de horarios con dos turnos; los avisos por dispositivo y por email; Reportes, que explica qué cuenta.

## Lo que no se puede perder

**Reservas**

- Retiro y delivery con sus nombres de estado; domicilio con "Ver en Maps"; notas del cliente; fechas de cada paso; foto de cada producto; anterior y siguiente.
- "Archivadas" y "Desarchivar"; ver las de más de 30 días; solo se elimina lo cancelado y sin plata cobrada.
- Abrir una reserva vieja o archivada que la lista no tiene cargada; clientes con los datos borrados.
- Actualización sola cada minuto, y el error claro si otra pantalla ya la cambió.

**Pago online**

- "Esperando el pago" con su hora límite; las etiquetas pagada, para revisar, devuelta, rechazada y sin pagar; monto, fecha y número de operación.
- Los cuatro motivos de revisión (pagó tarde, cancelada con pago, dos veces, otro monto) y "Marcar como resuelto".
- La advertencia de reembolso al cancelar una pagada. Los mensajes no piden plata a quien ya pagó.

**Arrepentimientos**

- Visible solo si vende a distancia o si ya llegó alguno. Código, reserva vinculada o la referencia que escribió la persona, qué hacer con la plata, "Responder" por WhatsApp, volver a pendiente, y eliminar solo las resueltas.

**Productos, stock y precios**

- Activo, pausado y agotado a mano son tres cosas distintas del stock en 0. Destacados, con tope de 6. Duplicar.
- Filtros por estado, stock bajo, sin foto, eliminados, categoría y marca (con "Sin marca"). Recuperar y borrar definitivamente.
- Selección de varios que se conserva al cambiar de filtro y avisa cuántos no se ven. Poner o quitar marca. Marcas sugeridas.
- Stock: sumar, vendí en mostrador, corregir el total, dejar de controlar, quitar la marca de agotado y el aviso de las unidades reservadas sin entregar.
- Precios por marca, por categoría o elegidos, nunca "todo el catálogo"; destildar los que no aumentaron; redondeo y topes.

**Categorías y alcohol**

- La pregunta de mayores de 18 con sus tres respuestas y el aviso de las que faltan definir. Horario de alcohol por separado para retiro y delivery, solo si hay categorías de alcohol o sin definir.
- No se elimina una categoría con productos, tampoco si los que la usan están eliminados.

**Contenido multimedia**

- TikTok e Instagram, hasta 10 de cada uno, orden, activar y miniatura subida a mano, con el aviso cuando falta.

**Clientes y Configuración**

- Buscar por nombre o teléfono, ordenar, los que aceptaron promociones, Excel completo o solo de esos, y borrar los datos con sus rechazos (reservas en curso, pagos o arrepentimientos sin resolver).
- Logo, datos del local, mostrar precios, redes, zonas, costo y mínimo del delivery, umbral de stock bajo, datos del titular con su aviso legal, y banner con vista previa.

## Menú aprobado

Tres grupos de tres. Cada uno responde a una pregunta: qué tengo que hacer hoy, qué vendo, cómo va el negocio.

| Grupo    | Sección       | Dirección    | Para qué entra el dueño                                | Qué absorbe del admin actual                                                     |
| -------- | ------------- | ------------ | ------------------------------------------------------ | -------------------------------------------------------------------------------- |
| Hoy      | Inicio        | `/`          | Ver qué lo espera y si la tienda está tomando reservas | Dashboard, sin accesos rápidos, últimas reservas ni gráfico de 7 días            |
|          | Reservas      | `/orders`    | Atender, de la que más espera a la que menos           | Reservas y Arrepentimientos                                                      |
|          | Stock         | `/stock`     | Marcar qué no hay, cargar lo que llegó                 | La ventana de stock, "Agotado", stock bajo y agotados de hace más de una semana  |
| Catálogo | Productos     | `/products`  | Cargar, corregir, pausar                               | Productos, Categorías (pestaña), Eliminados (filtro) y la planilla, como "Excel" |
|          | Precios       | `/precios`   | Aplicar un aumento                                     | La ventana "Precios" con su historial, y las marcas                              |
|          | Vidriera      | `/vidriera`  | Decidir qué se muestra primero en la tienda            | Destacados, Banner promocional (hoy en Configuración) y Contenido Multimedia     |
| Negocio  | Clientes      | `/customers` | Buscar a alguien y ver qué reservó                     | Clientes, con sus reservas en la ficha                                           |
|          | Reportes      | `/reportes`  | Saber cuánto vendió                                    | Igual                                                                            |
|          | Configuración | `/settings`  | Horarios, delivery, avisos y datos                     | Configuración, sin el banner                                                     |

En el celular, barra fija abajo: **Inicio, Reservas, Stock, Productos y Más**. Reservas lleva el número de las nuevas más las que hay que preparar.

Diferencias con Grow, y por qué:

- **Categorías no es una sección.** Allá arma el menú de la tienda, con secciones y paneles; acá es un nombre, un orden y la pregunta de +18, y se toca pocas veces. Si falta definir alguna, lo avisa Inicio.
- **Vidriera es nueva.** Junta lo que decide cómo se ve la tienda, hoy en tres lugares. La estrella para destacar sigue también en Productos.
- **Stock sirve aunque no se cuenten unidades.** Un kiosco rara vez carga cantidades (hoy, ningún producto de la base las tiene). Lo primero de la pantalla es "hay / no hay" con un toque; la cantidad es para quien la quiera.

### Cómo cambia cada sección

**Inicio.** Arriba, una frase que dice la verdad completa: "Tomando reservas hasta las 23:00", "Cerrada, abre mañana a las 10:00" o "Pausada hasta el lunes", con el botón de pausa y el de cortar el delivery por hoy (P4). Después, lo que espera: arrepentimientos, pagos para revisar, Nuevas, Para preparar, Listas o en camino hace rato. Al final, stock y categorías sin definir. Los números salen de la misma consulta que Reservas.

**Reservas.** Pestañas **Por atender** (Nuevas y Para preparar, primero la que más espera; "Esperando el pago" aparte, si hay), **Listas y en camino**, e **Historial** (completadas, canceladas y archivadas). Arrepentimientos es otra pestaña, si corresponde. Cada fila muestra cliente, qué lleva, hace cuánto, retiro o delivery, y **"Cobrar $X" o "Pagada"**, con un solo botón: el paso siguiente. Busca por nombre, número o teléfono en todas.

Cada reserva tiene su dirección (`/orders/:id`). La etiqueta **"Pedir documento"** aparece si lleva algo +18. Al avanzar o cancelar, la ventana dice qué cambia y muestra el mensaje antes de abrir WhatsApp; se puede avanzar sin avisar. Al cancelar se elige un motivo, que solo completa el mensaje y no se guarda. Archivar queda solo para lo terminado: a una abierta vieja se le ofrece cancelarla. Las que ya están archivadas sin cerrar se ven en Historial, para poder cerrarlas.

**Stock.** Una lista compacta con buscador: hay / no hay, y la cantidad si se controla. "Llegó mercadería" y "Conté el local" cargan varios juntos; "Vendí en mostrador" descuenta. "Últimos movimientos" muestra lo que ya se guarda.

**Productos.** Lista compacta con miniatura en lugar de tarjetas, con precio, estado y stock que se cambian ahí mismo. Cada producto tiene su página (`/products/:id`), con el stock adentro. Sin precio no se puede publicar. Pestaña Categorías, con orden.

**Precios.** Una página en lugar de una ventana: elegir marca o categoría, porcentaje, revisar y aplicar. Historial en otra pestaña.

**Vidriera.** Los seis destacados, el banner y los videos, cada uno con su vista previa.

**Clientes.** La ficha suma sus reservas, buscadas por teléfono. **Reportes** queda igual, con el período en la dirección y "Sin ventas" enlazado a cada producto.

**Configuración.** Bloques cerrados que muestran lo cargado; se abre uno solo por vez y guarda solo lo suyo. Orden: Horarios, Delivery, Avisos, Datos del local, Horario de alcohol, Stock bajo, Datos del titular. Instagram, opcional.

### Reglas para toda la v2

- Filtros, pestaña y búsqueda van en la dirección: sobreviven a F5 y a "atrás". **En Clientes la búsqueda no**, y en Reservas tampoco si es un nombre o un teléfono: son datos personales.
- Lo que cambia con un toque se puede deshacer; lo que no se puede deshacer se confirma antes.
- Un botón que cambia el estado lo dice.
- Salir de un formulario con cambios avisa.
- Si algo falla, se dice en la pantalla.
- Una sola forma de elegir varios.
- El tiempo de espera se mide en minutos.

### Estilo: Calma

La pantalla es una hoja blanca sobre gris, con líneas finas: lo que se destaca es lo que hay que hacer. Sale de la guía de Grow, con los colores de esta marca. Ante una duda de detalle, mirar la maqueta y después esa guía.

1. **El rosa quiere decir "esto te toca a vos"**: el botón principal de la pantalla, el contador del menú, el punto de "Nuevas" y lo que ya esperó de más. En una lista, el botón del paso siguiente es gris y pasa a rosa solo en la fila demorada. Además marca la pestaña activa, con una línea.
2. **Un solo botón principal por pantalla.** El azul oscuro es para lo elegido (chips, tarea de Stock) y para confirmar una cancelación. Lo que borra o cancela va con texto rojo.
3. **El estado es un punto de color y su nombre**, en el título del bloque. Las pastillas quedan para lo que se sale de lo común: "Sin contestar", "Pedir documento", "Pago para revisar".
4. Sin sombras duras ni cajas alrededor de las listas: separa una línea. Caja gris solo para lo que se consulta (costado de una ficha). Sombra suave solo en lo que flota.
5. Mayúscula normal siempre. La jerarquía la dan el tamaño y el peso.
6. En el celular, botones de 44 px, ventanas desde abajo y la barra de guardar apoyada sobre el menú de abajo.

| Para                                      | Valor en la maqueta                                           |
| ----------------------------------------- | ------------------------------------------------------------- |
| Rosa de marca (líneas y puntos)           | `#e91e8c`                                                     |
| Rosa con letra blanca (botones, contador) | `#d4147c`: el de marca da 4,18 de contraste y hacen falta 4,5 |
| Rosa claro / su texto                     | `#fde8f3` / `#9c0f5c`                                         |
| Azul oscuro                               | `#1a1a2e`                                                     |
| Gris de fondo / de botones / línea        | `#f1f1f4` / `#f3f3f6` / `#e7e7ed`                             |
| Texto / texto suave                       | `#1d1d29` / `#666673`                                         |
| Puntos: nueva, para preparar, lista, otro | `#e91e8c`, `#d98a00`, `#17794a`, `#8b8b99`                    |
| Radios                                    | 10 px en botones, 14 px en ventanas, 18 px la hoja            |
| Letra                                     | Hanken Grotesk, números de ancho parejo                       |

Van como variables en `admin-v2/src/index.css`, nunca escritos en los `.module.css`. Los colores del negocio son dos (rosa y azul) y el resto se calcula con `color-mix`, para que cambiar de comercio sea cambiar esos dos; ojo con el rosa de los botones, que tiene que seguir pasando el contraste. Las reglas de diseño de `CLAUDE.md` (barra rosa pálida, chips con activo rosa) son de `admin/` y acá no valen.

### Afuera, a propósito

Combos, notas internas, imprimir para preparar, precio de envío por zona y plata en la venta de mostrador. No los pide el uso actual, y la renovación cerró las funciones nuevas (`PLAN-renovacion.md`, "Alcance"). Las notas internas y el "Qué pasó" de Grow tienen sentido con reservas de varios días; acá alcanza con las fechas de cada paso, que ya se guardan.

## SQL que haría falta

Todo por migración nueva, mostrando el SQL antes. Nada de esto frena la base, el menú ni la primera versión de Reservas.

| Para           | Qué                                                                                                                                                                                            | Paso |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Deshacer (P3)  | Una función que vuelve al paso anterior. Al deshacer una cancelación descuenta de nuevo el stock, todo o nada. No vale con pago para revisar o devuelto, ni con los datos del cliente borrados | 3    |
| Carga de stock | Una función que guarda varias cantidades juntas, todo o nada, y que no suma dos veces si se reintenta                                                                                          | 4    |
| Alta con stock | Guardar producto y stock en una transacción: el trigger `protect_stock` rechaza el stock en un alta directa                                                                                    | 4    |
| Delivery (P4)  | Una columna aparte con la fecha de vuelta, que respeten `create_order` y la tienda. **No** usar `delivery_enabled`: cambia los Términos y el arrepentimiento                                   | 6    |

La P4 toca también `client/` y, por eso, se publica por separado y con su propio OK.

## Orden de construcción

| #   | Paso                        | Qué incluye                                                                                                         | Modelo, esfuerzo |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | Base y menú                 | Copiar `admin/` a `admin-v2/`, menú nuevo, barra del celular, estilo Calma. Cada sección muestra la pantalla actual | Opus, alto       |
| 2   | Reservas, sin SQL           | Lista, ficha con dirección propia, avisos con el mensaje a la vista, historial y arrepentimientos                   | Opus, alto       |
| 3   | Reservas, con SQL           | Deshacer                                                                                                            | Opus, alto       |
| 4   | Stock y Productos           | Con Categorías                                                                                                      | Opus, alto       |
| 5   | Precios y Vidriera          | Sin SQL                                                                                                             | Sonnet, medio    |
| 6   | Inicio, Clientes y Reportes | Con el corte de delivery (P4)                                                                                       | Opus, alto       |

Al final de cada paso: typecheck, lint, tests, build, prueba en celular (375 px) y escritorio (1366 y 1920 px), y parar para que el usuario lo mire.

### Paso 1, en concreto

- Rama `admin-v2`, desde `master`.
- `admin-v2/` como workspace: `package.json` de la raíz (`workspaces`, `dev:admin-v2`, `build:admin-v2`, `typecheck`), nombre propio del paquete, `vitest.config.ts` y una entrada en `.claude/launch.json`.
- Puerto **5178**. Están usados 5173, 5174 y 5183 a 5189, y 5177 es el de la v2 de Grow. No sumarla a `npm run dev`.
- No copiar `node_modules` ni `dist`. `.env.local` lo copia Claude desde `admin/` sin leerlo ni imprimirlo, o el usuario.
- La sesión es por dirección: en el puerto nuevo el usuario inicia sesión una vez. La clave la pone él.
- La letra: `admin/public/_headers` solo admite fuentes propias (`font-src 'self'`). Incluir Hanken Grotesk en el paquete, sin Google Fonts: así no hay que abrir la política y anda igual con mala conexión.
- No crear proyecto de Cloudflare ni de Vercel.

## Trampas

- **Subir la rama puede publicarla.** Cloudflare Pages y Vercel suelen armar una vista previa con dirección propia para cada rama que se sube. No hacer push de `admin-v2` hasta que el usuario lo pida y se revise eso.
- **`/orders` está escrito fuera del admin:** lo abren `notify-new-order` y `sw.js`. Las direcciones viejas tienen que seguir andando: `/orders?orderId=…`, `?status=…`, `/products?filter=low_stock|out_of_stock`, `/categories`, `/contenido-multimedia`, `/arrepentimientos` y `/settings#avisos`.
- **No sumar estados de reserva:** las listas de `admin/` y de la tienda se validan con Zod, y un estado desconocido rompe la lista entera.
- **`admin/` cambia el estado con un UPDATE directo** sobre `orders.status`. La función de deshacer se suma; ese camino tiene que seguir andando, con las mismas reglas de `validate_order_status`.
- **`store_config` y `products` se leen sin sesión:** nada privado en una columna nueva.
- **De `orders`, el admin escribe solo `status` e `is_archived`.** Un dato personal nuevo se suma a `anonymize_customer`.
- **Reglas repetidas en la base** (`lib/prices.ts`, `lib/brands.ts`, `lib/catalogSheet.ts`): con la v2 quedan en tres lugares. `pruebas-sql/precios.test.ts` y `planilla.test.ts` importan las de `admin/`: ya controlan también las de `admin-v2/`.
- **Un producto duplicado comparte la foto con el original.** Antes de borrar un archivo de Storage, verificar que nadie más lo use.
- **"Pedir documento"** sale de la categoría actual del producto (`age_restriction` distinto de `none`), no de la del día de la reserva. Un producto borrado definitivamente no se puede saber.
- **Avisos por dispositivo:** dependen de la dirección. Si la v2 reemplaza a `admin/` en la misma, siguen andando; si no, hay que activarlos de nuevo.
- **Al probar, la base es la publicada.** Es de prueba, pero el cambio de estado escribe en el momento. Usar reservas de prueba.
- **Para probar guardados sin tocar la base:** un servidor HTTP chico sobre `crearBase()` de `pruebas-sql/base.ts`, con datos inventados, y `admin-v2` en otro puerto con `VITE_SUPABASE_URL` apuntando ahí. No quedó en el repo. Después de editar un archivo con un formulario abierto, recargar: la navegación se puede trabar en desarrollo.
- `docs/MANUAL-DUENO.md` se rehace cuando la v2 reemplace a `admin/`, no antes.

## Cómo se hizo el diagnóstico

Se leyeron las pantallas de `admin/src`, sus consultas y las funciones y permisos de `supabase/schema.sql`, y se recorrió el panel local con la sesión del usuario en Inicio, Reservas, Productos y Configuración, en escritorio y celular. La falla 26 se probó con el guardado simulado: la base no cambió. No se recorrieron en pantalla Clientes, Reportes, Categorías, Contenido Multimedia ni Arrepentimientos: lo que se dice de ellas sale del código.

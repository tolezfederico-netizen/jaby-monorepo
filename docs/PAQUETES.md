# Paquetes de Tienda Express

Definidos el 31/12/2026, tomando el formato de Grow. **Las dos ramas están armadas** (locales): `paquete/mostrador` y `paquete/vidriera`. Los precios y condiciones no van acá (el repo es público): están en la carpeta de ventas.

Cada paquete es una rama con su propio código: lo que no trae **no está**, no es que esté apagado.

| Paquete   | Rama                | Sale de             |
| --------- | ------------------- | ------------------- |
| Completo  | `master`            | —                   |
| Mostrador | `paquete/mostrador` | `master`            |
| Vidriera  | `paquete/vidriera`  | `paquete/mostrador` |

## Para arrancar en un chat nuevo

**Estado (31/12/2026):** pasos 1 y 2 hechos; sigue el 3 (entrega). Modelo recomendado: Opus, esfuerzo alto.

Leer `CLAUDE.md` y este archivo. Fijarse en qué rama está parado el repo antes de editar: los documentos y los arreglos van en `master`.

## Decisiones del usuario (31/12/2026)

- Tres paquetes con el formato de Grow, cada uno una rama con su código.
- Primero los paquetes; los videos al final, regrabados y editados en horizontal y vertical, como en Grow.
- Un paso por vez: hacer el que pide y frenar.

## Qué trae cada uno

|                                                                  | Vidriera | Mostrador | Completo |
| ---------------------------------------------------------------- | :------: | :-------: | :------: |
| Catálogo, buscador, marcas, favoritos y repetir reserva          |    sí    |    sí     |    sí    |
| Reservas con estados, seguimiento, aviso y WhatsApp              |    sí    |    sí     |    sí    |
| Retiro y delivery con sus horarios, pausa y corte por hoy        |    sí    |    sí     |    sí    |
| Precios por porcentaje, con vista previa y deshacer              |    sí    |    sí     |    sí    |
| Vidriera (banner, destacados, TikTok e Instagram), +18 y alcohol |    sí    |    sí     |    sí    |
| Agotado marcado a mano                                           |    sí    |    sí     |    sí    |
| Stock con cantidades, cargas y movimientos                       |    —     |    sí     |    sí    |
| Planilla de Excel                                                |    —     |    sí     |    sí    |
| Reportes y "sin ventas"                                          |    —     |     —     |    sí    |
| Sección Clientes, historial y su Excel                           |    —     |     —     |    sí    |
| Botón de arrepentimiento (lo exige la ley si hay delivery)       |    sí    |    sí     |    sí    |
| Pago online con Mercado Pago                                     |    —     |     —     |    sí    |
| Portada animada                                                  |    —     |     —     |    sí    |

## La base es la misma en los tres

`supabase/` (migraciones, `schema.sql`, funciones) y `scripts/base-nueva*` no se tocan en los paquetes: así un cliente sube de paquete sin migrar. Quedan tablas y funciones sin pantallas. Cada instalación usa una base nueva. En Vidriera y Mostrador no se despliegan `mp-create-preference` ni `mp-webhook`, y `mercadopago_enabled` queda en `false`.

## Qué se saca de cada rama

Es lo que se sacó de verdad al armar cada rama.

### `paquete/mostrador` (desde `master`)

| Se saca         | Archivos propios                                                                                                                                                                   | Dónde además hay que editar                                                                                                                 |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Reportes        | `admin`: `pages/ReportsPage`, `hooks/useReports`, `lib/reports`                                                                                                                    | `router`, `lib/sections`, `AdminLayout`, **Inicio** (`HomePage` muestra ventas), `useOrders`                                                |
| Clientes        | `admin`: `pages/CustomersPage`, `pages/CustomerPage`, `hooks/useCustomers`, `lib/customers`, `lib/customersFile`                                                                   | `router`, `lib/sections`. "Borrar los datos" pasa a la reserva (`OrderPage`). La casilla de publicidad sale del checkout y de `/privacidad` |
| Pago online     | `client`: `PendingPaymentSync`, `lib/onlinePayment`, `hooks/usePendingPayment`, `hooks/useStartPayment`. `admin`: `ResolvePaymentButton`, `hooks/usePayments`, `lib/orderPayment`  | Checkout, seguimiento, `OrderInProgress`, textos de la tienda, Términos, Privacidad, avisos del panel                                       |
| Portada animada | `client`: `pages/HomePage`, `pages/StorePage` y de `home/` las escenas (`Barrio`, `Vereda`, `Cuadra`, `HomeScene`, `scrollEngine`). Quedan `StoreHero`, `StoreData` y `storeTexts` | `lib/storefront` (`CATALOG_PATH` es `/`), `router`, `Header`, ficha de producto                                                             |

**Qué se queda aunque sea de algo que se sacó:** las reglas que copian a la base (schemas y tipos de `shared`, `lib/orderStatus`, `orderWait` y los mensajes de `orderMessages` para pago online). Sin pago online no se ejecutan, y tocarlas solo complica bajar arreglos. El botón de arrepentimiento queda en los tres paquetes.

Mostrador verificado el 31/12/2026: tipos, lint, las 853 pruebas y los builds; recorrido en celular y escritorio contra la base de prueba local (`produccion/` en la carpeta de ventas).

### `paquete/vidriera` (desde `paquete/mostrador`)

| Se saca  | Archivos propios                                                                                                                                                   | Dónde además hay que editar                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stock    | `admin`: `pages/StockPage`, `pages/StockMovementsPage`, `components/StockHeader`, `hooks/useStock` (lo de errores de guardado pasó a `lib/saveError`), `lib/stock` | `router`, `lib/sections`, `ProductPage`, `ProductsPage` (la columna pasa a ser el interruptor "Hay"), `productList` (sin "Queda poco"), Inicio, Avisos (sin "Stock bajo") |
| Planilla | `admin`: `SheetModal`, `useCatalogSheet`, `lib/catalogSheet`, `lib/catalogSheetFile`; `exceljs`                                                                    | `ProductsPage`, `PricesHeader`, `productForm`, `pruebas-sql/planilla.test.ts`                                                                                             |

`shared/utils/stock.ts` se queda: decide qué está agotado, y con `stock` en null no descuenta nada. Por lo mismo la tienda no cambia: sus avisos de cantidad ("Últimas unidades", "No alcanza el stock") nunca aparecen.

Vidriera verificada el 31/12/2026: tipos, lint, 831 pruebas y los builds; recorrido en celular y escritorio contra la base de prueba local con las cantidades vacías.

Las ramas quitan librerías: al volver a `master` desde una de ellas, correr `npm install`.

## Entregar, actualizar y subir de paquete

Igual que en Grow (`Desktop\Grow`, rama `paquete/mostrador`: `docs/paquetes.md` y `entrega/`), a adaptar acá:

- Los arreglos se hacen en `master` y bajan en cadena: `master` → Mostrador → Vidriera. Después de cada merge, mirar los archivos agregados (git no avisa de una función nueva) y borrar lo que no corresponda.
- Al cliente se le entrega **sin historial** con `entrega/entregar.mjs` (un commit con los archivos del momento; `.gitattributes` excluye `docs/`, `CLAUDE.md`, `.claude/` y `pruebas-*`). En Tienda Express conviene usarlo también para el Completo: el historial tiene decisiones internas.
- Para subir de paquete: rama nueva desde el paquete de destino y `cherry-pick` de la personalización del cliente, no `merge`.

## Pasos

1. ~~Rama `paquete/mostrador`~~ (hecha el 31/12/2026).
2. ~~Rama `paquete/vidriera`~~ (hecha el 31/12/2026).
3. `entrega/entregar.mjs` y prueba de entrega, actualización y suba de paquete.
4. Manual del dueño e instalación por paquete.
5. Al final: los videos (ver la carpeta de ventas).

## Probar sin tocar la base publicada

`.claude/launch.json` (no se sube) tiene `demo-base` (6098), `demo-client` (6091) y `demo-admin` (6092): usan `produccion/` de la carpeta de ventas y sirven la rama que esté puesta. La base vive en memoria y vuelve a empezar al reiniciarla; se ajusta con `POST /demo/sql` (`{"id":"libre","sql":"..."}`), por ejemplo para abrir los horarios. Trae cantidades cargadas: para probar la Vidriera, dejarlas vacías (desactivando los triggers de `products` en esa base).

## Trampas

- `npm uninstall` en una rama saca la librería de `node_modules`: al volver a `master`, `npm install`.
- En Windows, `npm run format:check` marca decenas de archivos que no se tocaron: revisar el formato solo de lo cambiado, con `--end-of-line auto`.
- El `package-lock.json` puede quedar "modificado" solo por saltos de línea (`git diff --ignore-space-at-eol`).
- La entrega excluiría `docs/`, y ahí está el manual del dueño (`MANUAL-DUENO.md`): resolver en los pasos 3 y 4 cómo le llega, y que nombre solo lo que trae su paquete.

## Sin decidir

- Si las ramas de paquete se suben a GitHub: el repo es público. Mientras tanto, son locales.

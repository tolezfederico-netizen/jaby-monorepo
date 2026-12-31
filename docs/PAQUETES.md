# Paquetes de Tienda Express

Definidos el 31/12/2026, tomando el formato de Grow. **Todavía no hay código de paquetes**: este documento dice qué hay que hacer. Los precios y condiciones no van acá (el repo es público): están en la carpeta de ventas.

Cada paquete es una rama con su propio código: lo que no trae **no está**, no es que esté apagado.

| Paquete   | Rama                | Sale de             |
| --------- | ------------------- | ------------------- |
| Completo  | `master`            | —                   |
| Mostrador | `paquete/mostrador` | `master`            |
| Vidriera  | `paquete/vidriera`  | `paquete/mostrador` |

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
| Pago online con Mercado Pago y arrepentimiento                   |    —     |     —     |    sí    |
| Portada animada                                                  |    —     |     —     |    sí    |

## La base es la misma en los tres

`supabase/` (migraciones, `schema.sql`, funciones) y `scripts/base-nueva*` no se tocan en los paquetes: así un cliente sube de paquete sin migrar. Quedan tablas y funciones sin pantallas. Cada instalación usa una base nueva. En Vidriera y Mostrador no se despliegan `mp-create-preference` ni `mp-webhook`, y `mercadopago_enabled` queda en `false`.

## Qué se saca de cada rama

Relevado el 31/12/2026 buscando por nombre; al armar cada rama, confirmar con `npm run typecheck` qué más cae.

### `paquete/mostrador` (desde `master`)

| Se saca         | Archivos propios                                                                                                                                                                  | Dónde además hay que editar                                                                                                                 |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Reportes        | `admin`: `pages/ReportsPage`, `hooks/useReports`, `lib/reports`                                                                                                                   | `router`, `lib/sections`, `AdminLayout`, **Inicio** (`HomePage` muestra ventas), `useOrders`                                                |
| Clientes        | `admin`: `pages/CustomersPage`, `pages/CustomerPage`, `hooks/useCustomers`, `lib/customers`, `lib/customersFile`                                                                  | `router`, `lib/sections`. "Borrar los datos" pasa a la reserva (`OrderPage`). La casilla de publicidad sale del checkout y de `/privacidad` |
| Pago online     | `client`: `PendingPaymentSync`, `lib/onlinePayment`, `hooks/usePendingPayment`, `hooks/useStartPayment`. `admin`: `ResolvePaymentButton`, `hooks/usePayments`, `lib/orderPayment` | Checkout, seguimiento, `OrderInProgress`, textos de portada, `Footer`, Términos, estados y avisos del panel                                 |
| Arrepentimiento | `client`: `pages/WithdrawalPage`, `hooks/useRequestWithdrawal`. `admin`: `pages/WithdrawalsPage`, `hooks/useWithdrawals`                                                          | `router` de las dos apps, `Footer`, Términos, `OrdersHeader`                                                                                |
| Portada animada | `client/src/home/` (menos lo que use el seguimiento: `Cuadra`), `pages/HomePage`                                                                                                  | `lib/storefront` queda fijo en clásica; enlaces a `CATALOG_PATH`                                                                            |

### `paquete/vidriera` (desde `paquete/mostrador`)

| Se saca  | Archivos propios                                                                                                | Dónde además hay que editar                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Stock    | `admin`: `pages/StockPage`, `pages/StockMovementsPage`, `components/StockHeader`, `hooks/useStock`, `lib/stock` | `router`, `lib/sections` (la barra del celular), `ProductPage`, `ProductsPage`, `productList`, Inicio |
| Planilla | `admin`: `SheetModal`, `useCatalogSheet`, `lib/catalogSheet`, `lib/catalogSheetFile`; `exceljs`                 | `ProductsPage`, `productForm`                                                                         |

`shared/utils/stock.ts` se queda: decide qué está agotado y con `stock` en null no descuenta nada.

## Entregar, actualizar y subir de paquete

Igual que en Grow (`Desktop\Grow`, rama `paquete/mostrador`: `docs/paquetes.md` y `entrega/`), a adaptar acá:

- Los arreglos se hacen en `master` y bajan en cadena: `master` → Mostrador → Vidriera. Después de cada merge, mirar los archivos agregados (git no avisa de una función nueva) y borrar lo que no corresponda.
- Al cliente se le entrega **sin historial** con `entrega/entregar.mjs` (un commit con los archivos del momento; `.gitattributes` excluye `docs/`, `CLAUDE.md`, `.claude/` y `pruebas-*`). En Tienda Express conviene usarlo también para el Completo: el historial tiene decisiones internas.
- Para subir de paquete: rama nueva desde el paquete de destino y `cherry-pick` de la personalización del cliente, no `merge`.

## Pasos

1. Rama `paquete/mostrador`, con typecheck, tests, lint, builds y recorrido en celular y escritorio.
2. Rama `paquete/vidriera`, igual.
3. `entrega/entregar.mjs` y prueba de entrega, actualización y suba de paquete.
4. Manual del dueño e instalación por paquete.
5. Al final: los videos (ver la carpeta de ventas).

## Sin decidir

- Si las ramas de paquete se suben a GitHub: el repo es público. Mientras tanto, son locales.

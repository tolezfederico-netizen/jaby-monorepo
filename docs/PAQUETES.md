# Paquetes de Tienda Express

Definidos el 31/12/2026, tomando el formato de Grow. **Las dos ramas están armadas** (locales): `paquete/mostrador` y `paquete/vidriera`. Los precios y condiciones no van acá (el repo es público): están en la carpeta de ventas.

Cada paquete es una rama con su propio código: lo que no trae **no está**, no es que esté apagado.

| Paquete   | Rama                | Sale de             |
| --------- | ------------------- | ------------------- |
| Esquina   | `master`            | —                   |
| Mostrador | `paquete/mostrador` | `master`            |
| Vidriera  | `paquete/vidriera`  | `paquete/mostrador` |

## Para arrancar en un chat nuevo

**Estado (31/12/2026):** los cinco pasos están hechos. El paquete mayor **pasó a llamarse Esquina** (antes "Completo"); en el código y las marcas del manual queda `completo` como nombre interno. `master` está en GitHub; las dos ramas de paquete, al día y solo locales. Falta probar una instalación real. Lo que sigue, anotado en la carpeta de ventas y sin empezar: guía de ventas, propuesta en PDF por paquete y contrato.

El material de venta vive en `Desktop\Ventas Tienda Express`, fuera del repo: arrancar por su `PAQUETES.md`; los videos, por su `LEEME.md`. Modelo recomendado: Sonnet, esfuerzo medio (Opus para el contrato).

Leer `CLAUDE.md` y este archivo. Fijarse en qué rama está parado el repo antes de editar: los documentos y los arreglos van en `master`.

## Decisiones del usuario (31/12/2026)

- Tres paquetes con el formato de Grow, cada uno una rama con su código.
- Primero los paquetes; los videos al final, regrabados y editados en horizontal y vertical, como en Grow.
- Un paso por vez: hacer el que pide y frenar.
- Se rehacen **todos** los videos, no solo los de los paquetes: mismo estilo, tienda y panel actuales, funciones nuevas y una música distinta por video. La música es un tema propio con variaciones, sin derivar de Grow.

## Qué trae cada uno

|                                                                  | Vidriera | Mostrador | Esquina |
| ---------------------------------------------------------------- | :------: | :-------: | :-----: |
| Catálogo, buscador, marcas, favoritos y repetir reserva          |    sí    |    sí     |   sí    |
| Reservas con estados, seguimiento, aviso y WhatsApp              |    sí    |    sí     |   sí    |
| Retiro y delivery con sus horarios, pausa y corte por hoy        |    sí    |    sí     |   sí    |
| Precios por porcentaje, con vista previa y deshacer              |    sí    |    sí     |   sí    |
| Vidriera (banner, destacados, TikTok e Instagram), +18 y alcohol |    sí    |    sí     |   sí    |
| Agotado marcado a mano                                           |    sí    |    sí     |   sí    |
| Stock con cantidades, cargas y movimientos                       |    —     |    sí     |   sí    |
| Planilla de Excel                                                |    —     |    sí     |   sí    |
| Reportes y "sin ventas"                                          |    —     |     —     |   sí    |
| Sección Clientes, historial y su Excel                           |    —     |     —     |   sí    |
| Botón de arrepentimiento (lo exige la ley si hay delivery)       |    sí    |    sí     |   sí    |
| Pago online con Mercado Pago                                     |    —     |     —     |   sí    |
| Portada animada                                                  |    —     |     —     |   sí    |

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

## Bajar un arreglo a los paquetes

Los arreglos se hacen siempre en `master` y bajan en cadena: `master` → Mostrador → Vidriera. Nunca al revés ni directo a Vidriera.

```powershell
git switch paquete/mostrador
```

```powershell
git merge master
```

Resolver y verificar; después, lo mismo en `paquete/vidriera` con `git merge paquete/mostrador`.

- `CONFLICT (modify/delete)`: `master` cambió un archivo que el paquete no tiene. `git rm <archivo>`.
- `CONFLICT (content)`: quedarse con el arreglo, sin lo que el paquete no trae.
- **Lo que git no avisa:** una función nueva baja entera, sin choque. Mirar los archivos agregados y borrar lo que no corresponda: `git diff --name-status --diff-filter=A HEAD^1 HEAD`.
- Verificar con `npm run typecheck`, `npm test` y `npm run build`. `git diff --stat master -- supabase scripts entrega` no tiene que devolver nada.

## Entregar a un cliente

Los tres paquetes se entregan **sin historial**, también Esquina: el historial guarda todo lo borrado y las decisiones internas. Por eso ninguna rama de este repo se empuja al del cliente (ni las `cliente/*` a este, que es público): se copia con `entrega/entregar.mjs`, que hace un solo commit con los archivos del momento. Lo que no viaja está en `.gitattributes`: `docs/`, `CLAUDE.md`, `TODO.md`, `AUDITORIA.md`, `.claude/`, `pruebas-sql/`, `entrega/` y `scripts/volcar-base.ps1` (apunta a la base de este proyecto). **Un archivo interno nuevo se suma ahí.**

Lo del cliente se cambia **siempre en su rama, acá**, nunca en la carpeta entregada: el script no pisa cambios hechos ahí, pero se niega a seguir.

1. Rama del cliente, con su personalización commiteada (`INSTALACION.md`, paso 2). Sale de `paquete/vidriera`, `paquete/mostrador` o `master`:

```powershell
git switch -c cliente/<comercio> paquete/vidriera
```

2. Copiarla a una carpeta de afuera del proyecto (la crea el script):

```powershell
node entrega/entregar.mjs cliente/<comercio> C:\Users\Garel\Desktop\Clientes\tienda-<comercio>
```

3. Antes del primer push, desde esa carpeta: `git log --oneline --all` muestra un solo commit, y `git log --all --oneline -S"ReportsPage"` no devuelve nada (en Vidriera, probar también con `StockPage`; en Esquina no aplica).

El script no entrega si la rama o la carpeta tienen algo sin commitear, si el último commit de la carpeta no es una entrega o si es una copia del proyecto con su historia. No hace push. El mensaje del commit guarda la "Versión de origen", para saber qué tiene cada comercio.

### Actualizar

Con el arreglo ya bajado al paquete:

```powershell
git switch cliente/<comercio>
```

```powershell
git merge paquete/vidriera
```

Y entregar en la misma carpeta: agrega un commit con solo lo que cambió. `node_modules` y los `.env.local` de esa carpeta quedan. Si hay migraciones o funciones nuevas (`git show --stat` en la carpeta), van **antes** del push: `INSTALACION.md`, "Mantenimiento".

### Subir de paquete

No se migra la base ni se recarga nada. No sirve `git merge` del paquete más grande: Vidriera sale de Mostrador y git cree que ya lo tiene. Se crea una rama nueva y se le pasa la personalización:

```powershell
git log --oneline --reverse --no-merges paquete/vidriera..cliente/<comercio>
```

```powershell
git switch -c cliente/<comercio>-mostrador paquete/mostrador
```

```powershell
git cherry-pick <cada commit de la lista, en ese orden>
```

Después, entregar la rama nueva en **la misma carpeta**. Desde ahí, esa es la rama del cliente. Si algo suyo se resolvió dentro de un merge y no en un commit propio, no aparece en la lista: pasarlo a mano.

- **De Vidriera a Mostrador:** los productos quedan sin control de stock; se cargan las cantidades de los que quiera controlar, y los marcados agotados siguen así. Si tiene colores propios, sumar el encabezado de la planilla (`admin/src/lib/catalogSheetFile.ts`), que en Vidriera no existe.
- **A Esquina:** Reportes y Clientes ya muestran lo anterior, porque la base lo guardó siempre. La portada pasa a ser la animada (o `VITE_PORTADA=clasica` para dejarla como estaba). Mercado Pago arranca apagado: desplegar `mp-create-preference` y `mp-webhook`, y seguir `PAGO-ONLINE.md`.

En los dos casos, mandarle el manual del paquete nuevo.

### Qué se probó (31/12/2026)

En una copia del proyecto, con un cliente inventado y sin tocar GitHub ni Supabase: entrega de Vidriera, un arreglo de `master` que también toca archivos borrados, actualización, y suba a Mostrador y a Esquina en la misma carpeta. En cada paso lo entregado es idéntico a la rama menos lo excluido, y el historial de Vidriera no tiene Reportes, Clientes, pago online, portada animada, Stock ni planilla. Lo entregado de cada paquete, instalado desde cero con `npm ci`, pasa tipos y pruebas y compila. Los frenos del script, probados uno por uno.

Sin probar: una instalación real (push al repo del cliente, Supabase y Cloudflare).

## Manual del dueño

Un solo texto para los tres, `docs/MANUAL-DUENO.md`: un comentario al final del renglón dice en qué paquetes va. `entrega/manual.mjs` lo filtra y lo pasa a PDF con el nombre del comercio (`INSTALACION.md`, paso 10); al repo del cliente no va. Si el texto de un paquete nombra algo que no trae, falla `entrega/manual.test.mjs`. Se edita en `master`, como todo.

## Pasos

1. ~~Rama `paquete/mostrador`~~ (hecha el 31/12/2026).
2. ~~Rama `paquete/vidriera`~~ (hecha el 31/12/2026).
3. ~~`entrega/entregar.mjs` y prueba de entrega, actualización y suba de paquete~~ (hecho el 31/12/2026).
4. ~~Manual del dueño e instalación por paquete~~ (hecho el 31/12/2026).
5. ~~Videos~~ (hechos el 31/12/2026: 17 en horizontal y vertical, en `videos/` de la carpeta de ventas).

## Probar sin tocar la base publicada

`.claude/launch.json` (no se sube) tiene `demo-base` (6098), `demo-client` (6091) y `demo-admin` (6092): usan `produccion/` de la carpeta de ventas y sirven la rama que esté puesta. La base vive en memoria y vuelve a empezar al reiniciarla; se ajusta con `POST /demo/sql` (`{"id":"libre","sql":"..."}`), por ejemplo para abrir los horarios. Trae cantidades cargadas: para probar la Vidriera, dejarlas vacías (desactivando los triggers de `products` en esa base).

## Trampas

- `npm uninstall` en una rama saca la librería de `node_modules`: al volver a `master`, `npm install`.
- En Windows, `npm run format:check` marca decenas de archivos que no se tocaron: revisar el formato solo de lo cambiado, con `--end-of-line auto`.
- El `package-lock.json` puede quedar "modificado" solo por saltos de línea (`git diff --ignore-space-at-eol`).

## Sin decidir

- Si las ramas de paquete se suben a GitHub: el repo es público. Mientras tanto, son locales.

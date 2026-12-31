# Instalar Tienda Express en un comercio

Checklist para quien instala. Se copia una por comercio y se tilda. Para el dueño está [MANUAL-DUENO.md](MANUAL-DUENO.md).

Sirve para los tres paquetes ([PAQUETES.md](PAQUETES.md)). Lo que dice **(Completo)** o **(Mostrador y Completo)** se saltea en los demás. **Paquete de este comercio:** **\_\_**

**Todavía no se probó de punta a punta en un proyecto nuevo.** El armado de la base (paso 3) está probado solo en la base en memoria de `pruebas-sql/`. En la primera instalación, anotar acá lo que no coincida.

## 0. Qué pedirle al comercio

- [ ] Nombre tal como se muestra y logo (PNG con fondo transparente o similar). Colores, si quiere los suyos.
- [ ] **(Completo)** Portada: **animada** (una cuadra que cuenta cómo se reserva; es la que viene) o **clásica** (directo al catálogo). Mostrarle las dos.
- [ ] Dirección, barrio, municipio, Instagram y TikTok.
- [ ] WhatsApp con código de área: ahí llegan las reservas.
- [ ] Horario de cada día del local y del delivery (hasta 2 franjas por día).
- [ ] Delivery: si hace, costo, monto mínimo y zonas.
- [ ] Email del dueño y de cada persona que vaya a entrar al panel.
- [ ] Si vende alcohol o cigarrillos, y el horario en que puede vender alcohol (retiro y delivery). **Ciudad y rubro**: en CABA los kioscos no pueden vender alcohol ([CONSULTA-LEGAL.md](CONSULTA-LEGAL.md)).
- [ ] Razón social o nombre del titular, CUIT, domicilio y correo (obligatorios con delivery o pago online).
- [ ] **(Completo)** Pago online: si lo quiere, si también para delivery, y una cuenta de Mercado Pago propia del negocio.
- [ ] Catálogo: categorías y, por producto, nombre, descripción, marca, precio y foto. En Mostrador y Completo, también el stock de los que quiera controlar.
- [ ] Dominio, si ya tiene o quiere comprar.

## 1. Cuentas

Base, hosting, Mercado Pago, Resend y dominio van a nombre del comercio, con vos como miembro: los datos son suyos y la factura le llega a él. El código queda en un repo tuyo. Guardar todo en un gestor de contraseñas.

- [ ] Supabase (plan Free). Con Free, el proyecto se pausa sin actividad: lo evita el paso 7.
- [ ] Cloudflare.
- [ ] Resend, solo si quiere el aviso de reserva también por email.
- [ ] **(Completo)** Mercado Pago, solo con pago online.

## 2. Repo

El código sale de una rama por comercio en este proyecto y se copia **sin historial** a su repo ([PAQUETES.md](PAQUETES.md), "Entregar a un cliente").

- [ ] Acá, la rama del comercio desde su paquete (`paquete/vidriera`, `paquete/mostrador` o `master`, que es el Completo):

```powershell
git switch -c cliente/<comercio> paquete/vidriera
```

- [ ] Colores, solo si quiere los suyos: variables `--color-primary*`, `--color-brand-dark*` y `--color-card` en `client/src/index.css` y `admin/src/index.css`; `theme-color` de los dos `index.html`; `admin/public/manifest.webmanifest`, los íconos de `admin/public/` y el encabezado de la planilla (`admin/src/lib/catalogSheetFile.ts`; Vidriera no lo tiene). Commitearlo en esa rama. El nombre y el logo no van en el código: se cargan en el panel.
- [ ] Copiar la rama a la carpeta del comercio, fuera del proyecto (la crea el script):

```powershell
node entrega/entregar.mjs cliente/<comercio> C:\Users\Garel\Desktop\Clientes\tienda-<comercio>
```

- [ ] En GitHub, repo nuevo **privado** `tienda-<comercio>`, sin README. Desde la carpeta del comercio:

```powershell
git remote add origin https://github.com/<tu-usuario>/tienda-<comercio>.git
```

```powershell
git push -u origin master
```

- [ ] `npm install` en esa carpeta. Desde acá, **los comandos se corren ahí**, para no tocar el proyecto de otro comercio. El código no se edita ahí: se cambia en la rama y se vuelve a entregar.

## 3. Base de datos

- [ ] Supabase → **New project**, región **South America (São Paulo)**. Contraseña de la base solo con letras y números.
- [ ] Anotar el **ref** del proyecto (`https://<ref>.supabase.co`).
- [ ] Armar el SQL y copiarlo:

```powershell
node scripts/armar-base-nueva.mjs
```

```powershell
Get-Content -Raw -Encoding UTF8 scripts/base-nueva.sql | Set-Clipboard
```

- [ ] Supabase → **SQL Editor**: pegar y correr entero, una sola vez. Si algo falla, no queda nada a medias. Deja las tablas, los permisos, los dos buckets de imágenes, los cambios en vivo, las tareas programadas y la tienda **desactivada**.
- [ ] Marcar las migraciones como aplicadas: el primer comando vincula la carpeta al proyecto nuevo (pide la contraseña de la base) y el segundo es la línea que imprimió `armar-base-nueva.mjs`.

```powershell
supabase link --project-ref <ref>
```

```powershell
supabase migration repair --status applied <versiones que imprimió el script>
```

- [ ] `supabase db push --dry-run` tiene que decir que no hay nada pendiente (o mostrar solo migraciones posteriores a `schema.sql`: aplicarlas con `supabase db push`).
- [ ] Authentication → Sign In / Providers: **apagar** el registro de usuarios nuevos y el anónimo.
- [ ] Crear el usuario del dueño y darlo de alta como administrador: [ADMINISTRADORES.md](ADMINISTRADORES.md). Que cambie la clave temporal.
- [ ] Project Settings → API Keys: anotar la clave **publishable** (`sb_publishable_…`). Es la que va en todo lo que pida `ANON_KEY`.

## 4. Funciones

`supabase/config.toml` ya dice cuál pide sesión.

- [ ] En Vidriera y Mostrador, estas tres. **No** desplegar `mp-create-preference` ni `mp-webhook`, que están en la carpeta porque la base es la misma:

```powershell
supabase functions deploy create-order fetch-media-thumbnail notify-new-order --project-ref <ref>
```

- [ ] **(Completo)** Las cinco:

```powershell
supabase functions deploy --project-ref <ref>
```

- [ ] Con email de aviso: en Resend, verificar el dominio y crear una API key. En Supabase → Edge Functions → Secrets, cargar `RESEND_API_KEY` y `RESEND_FROM`.

## 5. Cloudflare Pages

Dos proyectos conectados al repo. Entrar por `dash.cloudflare.com/<cuenta>/pages/new/provider/github`: el botón principal crea un Worker, que no sirve.

| Campo             | Tienda                                                           | Admin                                                      |
| ----------------- | ---------------------------------------------------------------- | ---------------------------------------------------------- |
| Rama              | `master`                                                         | `master`                                                   |
| Directorio raíz   | (vacío)                                                          | (vacío)                                                    |
| Build command     | `npm run build:client`                                           | `npm run build:admin`                                      |
| Salida            | `client/dist`                                                    | `admin/dist`                                               |
| Variables         | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `NODE_VERSION=24` | las mismas                                                 |
| Build watch paths | `client/*`, `shared/*`, `package.json`, `package-lock.json`      | `admin/*`, `shared/*`, `package.json`, `package-lock.json` |

- [ ] Los watch paths se cargan de a uno, y hay que quitar el `*` que viene puesto.
- [ ] **(Completo)** Si eligió la portada clásica, sumar en la tienda la variable `VITE_PORTADA` con el valor `clasica`. Sin esa variable sale la animada. Se lee al compilar: si se cambia después, hay que volver a desplegar.
- [ ] Abrir las dos direcciones `*.pages.dev`.
- [ ] Dominio propio, si hay: agregarlo en el proyecto de Pages (**Custom domains**) antes de crear ningún registro a mano. Tienda en el dominio y admin en `admin.<dominio>`.

## 6. Carga de datos

En el admin publicado, con la tienda todavía desactivada.

- [ ] Configuración: información del local, horarios, delivery y zonas, datos del titular, logo, horario de alcohol (en Horarios) y, en Mostrador y Completo, aviso de stock bajo (en Avisos).
- [ ] Categorías, marcando las que son para mayores de 18.
- [ ] Productos. En Vidriera, de a uno: **Duplicar** ahorra tiempo con los parecidos.
- [ ] **(Mostrador y Completo)** Para muchos: Productos → **Excel** → bajar la planilla, una fila por producto nuevo sin código y subirla. Entran pausados y las fotos se cargan de a una. La planilla no crea categorías.
- [ ] **(Mostrador y Completo)** Stock → **Conté el local**, los que quiera controlar.
- [ ] Vidriera: destacados, y banner y videos si los quiere.
- [ ] Inicio → **Volver a tomar reservas**.
- [ ] Configuración → **Avisos** → "Avisarme en este dispositivo" desde el celular del dueño, y "Probar". Hacerlo con el dominio definitivo: si cambia, hay que activarlo de nuevo. En Android, revisar que las notificaciones se vean con la pantalla bloqueada. En iPhone (sin probar), antes agregar el panel a la pantalla de inicio desde Safari y abrirlo desde ese ícono.

## 7. Backups y keep-alive

- [ ] En el repo del comercio → Settings → Secrets and variables → Actions, cargar `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL` y `BACKUP_PASSPHRASE` ([BACKUPS.md](BACKUPS.md)). La frase es nueva para cada comercio; darle una copia al dueño.
- [ ] **No** crear la variable `PERMITIR_BACKUP_PUBLICO`.
- [ ] Actions: correr a mano los tres workflows y que queden en verde.

## 8. Pago online (Completo, opcional)

En Vidriera y Mostrador, saltear: `mercadopago_enabled` nace en `false` y no se toca.

Antes: la revisión del abogado, la respuesta de Mercado Pago si vende alcohol, y los datos del titular cargados. Detalle en [PAGO-ONLINE.md](PAGO-ONLINE.md).

- [ ] El dueño crea en Mercado Pago Developers una aplicación de **Checkout Pro** (API de Preferences), y para probar, una cuenta vendedora y una compradora de prueba.
- [ ] En la aplicación → Webhooks: URL `https://<ref>.supabase.co/functions/v1/mp-webhook`, evento **Pagos**.
- [ ] Supabase → Edge Functions → Secrets (los carga quien tenga la cuenta, no van en el chat ni en el repo): `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` y `SITE_URL` (la tienda, con `https://` y sin barra final). Primero los de prueba.
- [ ] Prenderlo en el SQL Editor (la segunda columna, solo si el delivery se paga online):

```sql
update public.store_config set mercadopago_enabled = true, mercadopago_delivery_enabled = false
returning mercadopago_enabled, mercadopago_delivery_enabled;
```

- [ ] Probar: aprobado (vuelve a la tienda, queda pagada y el carrito vacío), rechazado y repetido, abandonado (se cancela solo a los 20 minutos) y reembolso.
- [ ] Cambiar `MP_ACCESS_TOKEN` y `MP_WEBHOOK_SECRET` por los de producción, hacer un pago real chico y reembolsarlo.

Para apagarlo, el mismo `update` con `mercadopago_enabled = false`.

## 9. Prueba de entrega

Con la tienda publicada, en celular y PC.

- [ ] La portada (en Completo, la elegida) no nombra nada que el comercio no tenga (delivery, pago online).
- [ ] El menú del panel es el del paquete: Vidriera no tiene Stock, Clientes ni Reportes; Mostrador no tiene Clientes ni Reportes.
- [ ] Carga con nombre, logo, horarios y catálogo, y el enlace compartido por WhatsApp muestra la vista previa.
- [ ] Reserva con retiro y con delivery: abre WhatsApp **al número del comercio**, llega el aviso al dueño y el seguimiento cambia solo al avanzar la reserva.
- [ ] Con alcohol: pide ser mayor de 18 y respeta el horario.
- [ ] Una cuenta que no sea administradora no entra al panel.
- [ ] Subir la foto de un producto.
- [ ] Cancelar las reservas de prueba y borrar los clientes de prueba: en Clientes o, si el paquete no lo trae, con **Borrar los datos del cliente** en una reserva suya ya cerrada.

## 10. Entrega

- [ ] Armar su manual, que trae solo lo de su paquete. Desde **este proyecto**, no desde la carpeta del comercio:

```powershell
node entrega/manual.mjs vidriera "<Nombre del comercio>" C:\Users\Garel\Desktop\Clientes
```

- [ ] Mandarle el PDF por WhatsApp y enseñarle con el manual abierto, en su celular.
- [ ] Darle por escrito: direcciones de la tienda y del panel, qué cuentas son suyas y la frase de los backups.
- [ ] Anotar la instalación en un registro fuera del repo: comercio, paquete, ref, direcciones, dominio, plan y pago online.

## Mantenimiento

- Cada mes: que los backups estén en verde y mirar el uso de Supabase (tamaño de la base e imágenes).
- Para actualizar un comercio o subirlo de paquete: [PAQUETES.md](PAQUETES.md), "Actualizar" y "Subir de paquete". Después de entregar, desde su carpeta: si hay migraciones nuevas, `supabase db push --dry-run` y `supabase db push`; si cambiaron funciones, desplegarlas; recién después, `git push`.

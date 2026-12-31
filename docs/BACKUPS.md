# Backups y keep-alive

Tres workflows en `.github/workflows/`. Se lanzan a mano desde GitHub → Actions → (nombre) → **Run workflow**.

| Workflow               | Cuándo                 | Qué hace                                               |
| ---------------------- | ---------------------- | ------------------------------------------------------ |
| `keep-alive.yml`       | Todos los días         | Lee `store_config` para que Supabase no pause.         |
| `backup.yml`           | Lunes                  | Volcado cifrado: 90 días como artefacto, 12 mensuales. |
| `restaurar-prueba.yml` | Después de cada backup | Restaura en una base vacía del runner y compara filas. |

## Requisitos

**Para un comercio real, el repositorio tiene que ser privado.** En uno público los artefactos y releases los puede bajar cualquiera (cifrados), por eso el backup se frena solo.

Este repo es un banco de pruebas y queda público: para que el backup corra, crear en Settings → Secrets and variables → Actions → pestaña **Variables** la variable `PERMITIR_BACKUP_PUBLICO` con valor `si`. **No crearla en la copia de un cliente.**

En un repo público, GitHub además apaga las tareas programadas tras 60 días sin actividad en el repo: se reactivan desde la pestaña Actions.

Secrets (GitHub → Settings → Secrets and variables → Actions):

| Secret              | Valor                                                                                           |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `SUPABASE_URL`      | URL del proyecto (la de `VITE_SUPABASE_URL`)                                                    |
| `SUPABASE_ANON_KEY` | Clave pública (la de `VITE_SUPABASE_ANON_KEY`)                                                  |
| `SUPABASE_DB_URL`   | Supabase → Connect → **Session pooler**, con la contraseña de la base                           |
| `BACKUP_PASSPHRASE` | Frase larga y aleatoria. **Guardala también fuera de GitHub**: sin ella los backups no se abren |

Si algo falla, GitHub avisa por email a quien tenga activadas las notificaciones de Actions.

## Qué no entra

- Los archivos de Storage (imágenes de productos y miniaturas): solo su lista. Se vuelven a subir desde el admin.
- Las tareas programadas de la base (`cron.job`). Después de restaurar, activar `pg_cron` y `pg_net` y correr los dos `cron.schedule` de `20261224020000_order_notifications.sql`. Abrir la tarjeta de avisos del admin (tarea 3.2) corrige la dirección de la función, que en la copia es la del proyecto anterior.
- El historial de `supabase db push` (`supabase_migrations`). Las migraciones están en el repo; después de restaurar se marca cada una con `supabase migration repair --status applied <versión>`.

## Restaurar

1. Bajar el `.tar.gz.gpg` (Actions → la corrida → Artifacts, o Releases).
2. Abrirlo (pide la frase):

```powershell
gpg -d -o backup.tar.gz backup-AAAA-MM-DD.tar.gz.gpg
```

3. Descomprimir con `tar -xzf backup.tar.gz`.
4. Cargarlo en un proyecto **vacío** con los pasos de `restaurar-prueba.yml` (paso "Restaurar"), cambiando la cadena de conexión.

El volcado tiene datos de clientes: no dejarlo dentro del repo y borrarlo al terminar.

Para sacar una copia en la PC sin GitHub: `scripts/volcar-base.ps1`. Está solo en este proyecto y apunta a su base: para la de un comercio, pasarle `-Servidor`, `-Usuario postgres.<ref>` y `-Destino`. Al restaurar esa copia, cargar primero los usuarios (`auth-storage.dump`): la tabla `admins` depende de ellos.

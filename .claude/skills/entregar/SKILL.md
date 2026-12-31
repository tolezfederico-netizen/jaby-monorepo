---
name: entregar
description: Cierra una tarea ya programada. Verifica, prueba el SQL en local y deja en manos del usuario lo que le toca (migración con db push, despliegue de funciones, pruebas en el navegador, commit y push). Usar cuando el usuario escribe /entregar o pide entregar, pasar los pasos manuales o dejar un cambio listo para aplicar y probar.
---

# Entregar una tarea

Objetivo: que el usuario pueda aplicar, desplegar y probar sin preguntar qué falta. Claude no aplica migraciones, no despliega funciones y no maneja secrets. El push lo lanza el usuario en su terminal.

## 1. Qué cambió

`git status`, `git diff` y los commits sin pushear (`git log origin/master..HEAD`). De eso depende qué pasos hay:

| Cambió                          | Paso del usuario                  |
| ------------------------------- | --------------------------------- |
| `supabase/migrations/` nueva    | Aprobar el SQL y correr `db push` |
| `supabase/functions/<nombre>/`  | Desplegar esa función             |
| `client/`, `admin/` o `shared/` | Push (el hosting publica solo)    |
| Solo documentación              | Nada                              |

## 2. Verificar antes de entregar

- `npm run lint`, `npm run build:client` y `npm run build:admin`, según lo tocado. Desde la tarea 0.4, también `npm run typecheck` y `npm test`.
- Si se tocó el pedido: los schemas de `shared/schemas/order.ts` y `create-order` coinciden.
- Si hay SQL: archivo `AAAAMMDDHHMMSS_nombre.sql` nuevo, incremental, con la reversa comentada al final, probado en `pruebas-sql/` (desde la tarea 0.5) con cada rol, y sin SELECT de verificación adentro.
- Si se agregó un valor a un enum o estado: el código publicado que lo lee con Zod ya lo acepta. Si no, primero va el código.

Si algo falla, arreglalo antes de seguir. No entregues con algo en rojo.

## 3. SQL

1. Mostrar el SQL completo en el chat, con su reversa, y esperar el OK. Lo destructivo (borrar tablas o columnas con datos, cambios masivos, abrir acceso por RLS) lleva un OK aparte que diga qué se pierde. Antes de cambios grandes, pedir que corra el backup.
2. El usuario lo aplica, un comando por vez:

```powershell
npx supabase db push --dry-run
```

```powershell
npx supabase db push
```

3. Con el MCP en solo lectura (si está configurado), verificar que existen los objetos nuevos: columnas, funciones, triggers, policies y jobs. Sin volcar nombres, teléfonos ni direcciones.
4. Pedirle que regenere `supabase/schema.sql` (comando en `CLAUDE.md`) y actualizar `ULTIMA_EN_SCHEMA` en `scripts/armar-base-nueva.mjs`.

## 4. Pasos para el usuario

Numerados, solo los que correspondan, un comando por bloque y en el orden que evite romper lo publicado:

1. **Migración** (paso 3). La base nueva tiene que funcionar con la tienda que ya está publicada.
2. **Funciones**: por ejemplo `npx supabase functions deploy create-order`. Respetar el `verify_jwt` de `supabase/config.toml`.
3. **Push**, cuando las pruebas necesiten lo publicado. Si no, al final.
4. **Pruebas en el navegador**: para cada una, qué hacer y qué tiene que pasar, en celular y en escritorio. Cubrí lo que cambió y lo que se podría haber roto. Si la prueba deja datos (una reserva, un cliente), decí cómo borrarlos.

Esperá la respuesta antes de dar el paso siguiente si el anterior puede fallar.

## 5. Cerrar

- Revisá lo que mande el usuario contra lo esperado y decí qué falta confirmar. No des por probado lo que no se vio.
- Actualizá el Estado en `docs/PLAN-renovacion.md`, con la fecha.
- Commit solo cuando el usuario lo pida o lo apruebe. Después, el push para que lo lance:

```powershell
git push
```

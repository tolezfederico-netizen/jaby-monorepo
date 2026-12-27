# Pendientes

Las tareas en orden, con modelo y esfuerzo, están en [docs/PLAN-renovacion.md](docs/PLAN-renovacion.md). Acá queda solo lo que el plan no cubre.

## Funcionalidad

- [ ] Página de detalle de producto (también resuelve variantes con nombre base idéntico, ej. sabores de Doritos).

## Técnico

- [ ] Cargar `xlsx-js-style` recién al exportar: hoy infla el chunk de Clientes del admin (~640 KB).
- [ ] Mover `OrderWithItemsSchema` a `shared`.
- [ ] Al entrar directo a `/checkout`, mientras carga la configuración se ve un instante "El local no está tomando reservas en este momento" (`useAppStatus` devuelve `isAppActive: false` durante `isLoading`).
- [ ] Unificar (o al menos mantener sincronizados) los schemas de pedido de `shared` y de la Edge Function.

## Operativo

- [ ] Subir a mano las miniaturas de TikTok que falten.
- [ ] Decidir si se permite borrar categorías con productos (hoy bloqueado).
- [ ] Revisar `/privacidad` con un profesional y evaluar inscripción en el registro de la AAIP.

## Ya incluidos en el plan

- Buscador que distinga variantes: tarea 1.2.
- Aviso del mínimo de delivery, recordar la última modalidad y etiqueta "Nuevo": tarea 1.5.

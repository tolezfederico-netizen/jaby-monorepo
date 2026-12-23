# HANDOFF: renovación con lo aprendido en Grow

## Para arrancar un chat nuevo

Leer `CLAUDE.md`, este archivo y, de [PLAN-renovacion.md](PLAN-renovacion.md), solo la etapa que toque. El porqué de cada cosa está en [ANALISIS-renovacion.md](ANALISIS-renovacion.md). No repetir el análisis.

## Estado en una línea

**23/12/2026:** tarea 0.1 hecha: lo suelto quedó commiteado (sin push). No se tocó la base. El footer nuevo y el encabezado de Configuración no se revisaron en el navegador.

## Próximo paso

Etapa 0, tarea 0.2 (Opus, esfuerzo alto).

## Entorno

- Repo `Desktop/Jaby`, rama `master`, GitHub `tolezfederico-netizen/jaby-monorepo`. Al 23/12/2026 quedan sin pushear los commits de la tarea 0.1.
- Supabase: ref `zeuavbkhpvgxlgkcvwwy`, plan gratuito. No se verificó si está pausado.
- Publicado en Vercel (las dos apps).
- Copias: `Desktop/Jaby-diseno-5` (rama `diseno/home-animada-5`, la animada, al día con `master` pero con 8 archivos modificados sin commitear) y `Desktop/Jaby-diseno-1` (vieja).
- Grow, solo para leer: `C:/Users/Garel/Desktop/Grow`.

## Decisiones del usuario

- 23/12/2026: renovar este sistema con lo que sirva de Grow, adaptado a comercios de barrio de productos variados y sin sumar cosas irrelevantes para el rubro.
- 23/12/2026: sumar pago online con Mercado Pago, además de las reservas, y las notificaciones.
- 23/12/2026: traer las skills de Grow e indicar modelo y esfuerzo por tarea.
- 23/12/2026: el usuario planteó que las marcas importan en kioscos y comercios variados. Entran en la tarea 5.4; la página Marcas queda para más adelante.
- Pendientes de responder: D1 a D7, en el análisis.

## Trampas

- El MCP de Supabase de los chats de Grow apunta a la base de Grow. Antes de cualquier consulta, confirmar que el proyecto es `zeuavbkhpvgxlgkcvwwy`.
- No aplicar migraciones con `apply_migration`: registra su propia versión y vuelve a desincronizar el historial de `supabase db push`.
- `npx tsc` en la raíz usa TypeScript 6 y falla por `baseUrl`; el de las apps es 5.9 y pasa.

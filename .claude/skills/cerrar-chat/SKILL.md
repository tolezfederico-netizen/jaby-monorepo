---
name: cerrar-chat
description: Deja anotado el estado del trabajo antes de cambiar de chat (semáforo en rojo o fin de una tarea), para que un chat nuevo pueda seguir sin releer este. Usar cuando el usuario escribe /cerrar-chat o pide cerrar, pasar a otro chat o dejar todo listo para seguir después.
---

# Cerrar el chat

Objetivo: que un chat nuevo pueda retomar leyendo solo `CLAUDE.md` y un HANDOFF. Sin repetir lo que ya dicen esos archivos.

1. **Qué cambió en este chat**: revisá `git status` y `git log --oneline` desde el último commit que el usuario ya conocía. Anotá en una lista corta qué quedó hecho, qué quedó a medias y qué hay sin commitear.
2. **Actualizá los documentos que correspondan** (solo lo que cambió, sin reescribir de más):
   - Estado de cada tarea: la columna Estado de `docs/PLAN-renovacion.md`, con la fecha. "Hecha" solo si se verificó; si falta desplegarla o probarla, decirlo.
   - Estado general, próximo paso, decisiones y trampas nuevas: `docs/HANDOFF-renovacion.md`.
   - Un tema largo que vaya a seguir en otro chat (pagos, avisos): creá o actualizá `docs/HANDOFF-<tema>.md` con el mismo formato (para arrancar, estado en una línea, entorno, estado, decisiones, pendientes, trampas).
   - Cambió una regla, un comando, una ruta o el modelo de datos: `CLAUDE.md`.
3. **Decisiones del usuario**: toda decisión que tomó en este chat va al HANDOFF, con la fecha. Si responde una de las D1 a D7, anotala también en `docs/ANALISIS-renovacion.md`.
4. **Commit**: si el usuario lo pidió o lo aprueba, un commit `docs: …` solo con la documentación. No pushear sin que lo pida.
5. **Respuesta final**, corta:
   - qué documentos tocaste;
   - el primer mensaje sugerido para el chat nuevo, listo para copiar, por ejemplo: "Leé CLAUDE.md y docs/HANDOFF-renovacion.md y seguimos con la tarea <número>";
   - qué modelo y esfuerzo conviene para esa próxima tarea, según `docs/PLAN-renovacion.md` o la tabla de `CLAUDE.md`.

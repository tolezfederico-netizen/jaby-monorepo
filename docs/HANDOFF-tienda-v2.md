# HANDOFF: tienda renovada (portada animada y clásica)

## Para arrancar

1. Leer este archivo y `CLAUDE.md`. La maqueta es [mockups/tienda-v2.html](mockups/tienda-v2.html) (se abre en el navegador y arriba se cambia la configuración).
2. Servidores: `original-client` (animada, puerto 5173) y `original-clasica` (clásica, puerto 5190) de `.claude/launch.json`, que no se versiona. Para la clásica: `VITE_PORTADA=clasica`.
3. Referencia: `Grow-diseno-1/docs/HANDOFF-tienda-animada.md`, de solo lectura. Adaptar, no copiar: acá el mundo es la cuadra del barrio, no la planta.

## Estado en una línea (31/12/2026)

**Publicada el 31/12/2026** (`master` en `fa83ec9`), a pedido del usuario. Cloudflare Pages y Vercel construyeron bien.

## Próximo paso

1. Arreglar el encabezado: en la portada animada, con algo en el carrito, el botón del carrito tapa el buscador (115 px a 1024 de ancho, 48 a 1150; a 800 y 1366 no pasa).
2. Que el usuario pruebe en su celular físico (`antojosexpress.pages.dev`), con una reserva y un pago de punta a punta.
3. La landing ("Próximo paso" de [HANDOFF-renovacion.md](HANDOFF-renovacion.md)), con capturas de la tienda nueva.

De la etapa 6, corregido: nombre del local cortado a 320 y 768 px, descripciones cortadas en el checkout a 320, foco del teclado perdido al cerrar la ficha (en `ProductSheet` el efecto que anota el foco anterior va primero), lo enfocado tapado por la barra fija, y botones de menos de 24 px. `etapa6.mjs ancho alto puerto [quieto]` recorre las dos versiones (desbordes, textos cortados, teclado, fluidez).

Queda: en la portada animada, la primera bajada tiene algunos cuadros de 100 a 500 ms en Chrome sin ventana (la segunda va fluida y no hay tareas largas de código); mirarlo en un celular real. Le toca al usuario: celular físico, y una reserva y un pago de punta a punta.

De la etapa 5: `lib/orderTracking.ts` decide la escena (`getTrackingScene`), el botón principal (`getTrackingAction`) y el texto del aviso (`getInProgressText`); `Cuadra` recibe `scene`. Esperando el pago y cancelada van sin escena. La persiana es la real del local: cerrado, una reserva lista no ofrece "Cómo llegar". El aviso (`components/OrderInProgress.tsx`) sale de la última reserva o del pago pendiente de este dispositivo y se deja de mostrar a los 3 días. "Repetir" del seguimiento y de "Ver mi última reserva" comparten `hooks/useRepeatOrder.ts`; sin el id del producto (enlace abierto en otro dispositivo) no se adivina entre variantes. Capturas: `etapa5.mjs cel|pc|chico` y `etapa5-extra.mjs` (repetir, avisos, teclado).

Cada push a `master` publica la tienda.

En la etapa 1 se resolvieron las fallas 1, 2, 3, 6, 7, 9, 10, 12, 13, 14 y 15. Para la 1, **en el celular ya no hay globo de WhatsApp flotante** (queda en "Opciones" y en "Horarios y ubicación"), aprobado el 30/12/2026.

De la etapa 4: las dos portadas comparten `home/StoreHero.tsx` (estado del local y botones) y `home/StoreData.tsx` (entrega, pago, horario y mapa al tocar). La cuadra quieta es `home/Cuadra.tsx` (cielo según la hora, persiana): la etapa 5 la reutiliza en el seguimiento. El recorrido quedó en 4 paradas; salieron la casa, el celular, la esquina, el cierre y el recorrido automático (`useGuidedTour`). Capturas: `etapa4.mjs cel|pc|chico`, `etapa4-paradas.mjs`, `etapa4-extra.mjs a|b`.

De la etapa 3: con el local cerrado o en pausa se arma la reserva y el botón dice cuándo abre (tampoco rige ahí el horario de alcohol); los datos recordados van en `antojos-express-customer` (`lib/customerStorage.ts`); repetir agrega lo que haya (`lib/repeatOrder.ts`); el total y el botón van en una barra fija, también en computadora. Sus capturas: `etapa3.mjs cel|pc|chico` (opcional, lista de casos).

De la etapa 2: `?buscar=`, `?orden=` y `?marca=` en el catálogo; orden y marca aparecen con 9 productos o dos marcas; variantes = mismo nombre; la lógica está en `client/src/lib/catalog.ts` y los datos de la ficha en `getStoreFacts`. Los destacados pasaron a la grilla común en la etapa 4.

## Pedido

Hacer con `client/` lo mismo que con el admin: revisar fallas y proponer mejoras con libertad, en la portada animada y en la clásica.

## Fallas encontradas

Comprobadas en el navegador (375 y 1366 px), con la configuración simulada y sin escribir en la base:

1. Celular: el globo de WhatsApp tapa el final de "Ver reserva" y la flecha de subir queda sobre el carrito de esa barra (`WhatsAppFloatButton.module.css`, `.scrollToTop`). También tapan "Agregar" y textos.
2. Computadora, portada animada: después de agregar un destacado no hay ningún botón para ver la reserva (`StickyCartBar` se oculta desde 768 px y `CartDesktopButton` está solo en el catálogo).
3. Con los precios ocultos, igual se ven totales en `StickyCartBar`, `CartDesktopButton` y "Tu última reserva".
4. Con el local cerrado desaparecen los botones de agregar y compartir; la ficha no dice por qué.
5. Buscador: Enter no hace nada y la lista corta en 8 resultados sin avisar.
6. Celular: "Agotado" tapa la descripción y el botón de compartir.
7. `/checkout`: sin nombre accesible en "−", "✕", nombre, dirección y notas. El de "−" y "✕" se repite por producto.
8. Portada animada: casi 10 pantallas de alto, las preguntas ocupan unas 3 y siempre es de noche. En el celular no hay "Continuar".
9. Errores 406 en la consola: `shared` pide el banner activo con `.single()` y no hay ninguno. Va `.maybeSingle()`; lo usan las dos apps.
10. Las categorías del catálogo salen en Arial (el botón no hereda la fuente).

Vistas en el código, sin reproducir:

11. "Repetir reserva" es todo o nada: si falta un producto no agrega ninguno (`LastOrderSummary.tsx`).
12. Abierto o cerrado se calcula al dibujar: una pestaña quieta no cambia sola a la hora de cierre (`useAppStatus`).
13. `ProductSheet`: al abrirla el foco no entra ni queda adentro.
14. Producto sin foto: `<img src="">` en el checkout.
15. Al entrar directo a `/checkout` se ve un instante "no está tomando reservas" (ya estaba en `TODO.md`).

## Decisiones

- 30/12/2026: el usuario aprobó la maqueta con las seis etapas ("Apruebo") y pidió seguir en otro chat. No opinó sobre cada punto por separado.
- 30/12/2026: etapa 4 aprobada ("Me gusta todo"), incluido lo que salió de las portadas: las escenas de la casa y del celular, la esquina, el cierre, el recorrido automático y el bloque rosa de los destacados. No volver a ponerlos sin que lo pida.
- Entran en esa aprobación, y son cambios de comportamiento: armar la reserva con el local cerrado (se envía recién al abrir; la D5 sigue en "no se reserva cerrado"), recordar los datos en el dispositivo solo si la persona lo marca, y repetir solo lo disponible.

## Etapas

Mostrar cada una antes de seguir. Sin cambios de base ni de funciones. Sonnet, esfuerzo medio; para las escenas de la 4 y la 5, Opus.

1. **Arreglos** en las dos versiones: todas las fallas de arriba salvo 4, 5, 8 y 11.
2. **Catálogo, buscador y ficha**: dos por fila en celular, `?buscar=`, ordenar y filtrar por marca, variantes con el mismo nombre, entrega y pago, relacionados.
3. **Confirmar y repetir**: total y botón fijos, datos recordados en el dispositivo si la persona lo marca (actualizar `/privacidad`), repetir lo disponible, armar la reserva con el local cerrado (`create_order` la sigue rechazando hasta que abre).
4. **Portadas**: animada con cielo y persiana según el local, 4 paradas y preguntas plegadas; clásica con presentación propia.
5. **Seguimiento** con la cuadra por estado, botón según el momento y aviso de reserva en curso en la portada y el catálogo.
6. **Revisión final** a 320, 375, 1000, 1366 y 1920 px, movimiento reducido, teclado y fluidez; documentos al día.

## Trampas

- Los dos servidores pueden estar ya corriendo, o haberse cortado entre una sesión y otra: probar el puerto antes.
- Los scripts de captura dejan que Chrome elija su puerto (`cdp.mjs`): el número que reciben ya no se usa. Con un puerto fijo, abrir un Chrome detrás de otro fallaba.
- El recorrido lee sus tramos sobre `--q` (`Barrio.module.css`), no sobre `--p`; los cortes están repetidos en `PHASES` y `STOPS` de `Barrio.tsx`.
- `Cuadra` usa un id fijo para el degradé del cielo: si se dibuja dos veces en la misma página, hacerlo único.

## Capturas

`.claude/capturas/` (solo en esta PC, sin versionar) tiene los scripts de Chrome sin ventana. Simulan la configuración y bloquean toda escritura en la base; las imágenes salen en `cap/`. Correrlos desde esa carpeta:

- `home.mjs 375x812`: portada animada entera. `shop.mjs 375x812`: catálogo, ficha y checkout.
- `casos.mjs`: local cerrado, precios ocultos y estados de `/pedido`. `extra.mjs`: fallas 2, 1, 5 y 7, y movimiento reducido.
- `grid.mjs`: junta varias en una lámina. `cdp.mjs`: la base común.
- Clásica: `MSYS_NO_PATHCONV=1 CAT=/ PUERTO=5190 node shop.mjs 375x812 k`. Sin la primera variable, Git Bash convierte la barra en una ruta.

`home.mjs` es de antes de la etapa 4 (6 paradas): para las portadas, usar `etapa4.mjs`.

## Sin probar

Celular físico, y la reserva y el pago de punta a punta. El seguimiento se probó solo con reservas simuladas.

## Límites

- El botón de arrepentimiento sigue a simple vista desde que se entra, cuando corresponde.
- Los textos salen de la configuración (`home/storeTexts.ts`): lo que el comercio no tiene no se nombra.
- No quitar "Repetir", favoritos ni los videos.

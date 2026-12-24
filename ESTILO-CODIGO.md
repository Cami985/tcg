# 6. Estilo de código

Regla principal: antes de cambiar algo, mira el código de alrededor y escribe igual. Este documento recoge cómo es hoy; no obliga a reescribir nada.

## Idioma

- En español: textos de la web, mensajes de los cambios en GitHub, documentos e informes.
- En inglés: los comentarios del código. Explican **por qué** se hace algo, no lo que ya se lee. Los `.sql` se explican en español, porque a veces los lee Carles.

## Web

- HTML, CSS y JavaScript sin programas añadidos ni paso de preparación.
- Código compacto: `const` y `let`, funciones cortas y nombres breves (`fmt` da formato a un precio, `esc` limpia un texto).
- Reutiliza lo que hay: `esc`, `fmt`, `pick` (precio que se muestra), `priceOf`, `imgOf`, `toast` (aviso breve) y `sheet` (panel inferior).
- Todo dato que se mete en la página como HTML pasa por `esc()`; las imágenes de las cartas, por `imgOf()`.
- Colores con nombre (`--ink`, `--card`…), no escritos a mano en cada pieza.
- Listas con imágenes que se redibujan (colección): con `patch()`, no con `innerHTML`, para que no parpadeen; cada fila o carta lleva `data-k`.
- Al guardar en el navegador, contempla que falle (`try/catch`). Claves en uso: `pkc`, `tcg-theme`, `tcg-style`, `tcg-sellados`, `tcg-avatar` y `tcg-deseos`. No las renombres: los usuarios perderían lo guardado.
- Botones de solo icono con `aria-label` (el texto que lee un lector de pantalla).

## Tareas en Python y Node

- Usa lo que trae el lenguaje; evita instalar paquetes.
- Cada archivo empieza explicando qué hace y cómo se ejecuta.
- Si falla una fuente externa, reintenta, conserva lo anterior y termina en error si hace falta. Nunca cambies datos buenos por vacíos.
- Los registros de las tareas son públicos: nada de emails, claves ni nombres.

## Base de datos

- Archivos `.sql` que se puedan ejecutar más de una vez.
- Los límites importantes se comprueban en la web y también en la base de datos.

## Cambios

- Pequeños y de un solo tema, sin arreglar de paso cosas no pedidas.
- El título dice qué cambia para quien usa la web, por ejemplo: «Móvil: los 4 botones de cada carta en una sola fila».
- Si cambia cómo funciona algo, se actualiza su documento en la misma propuesta.

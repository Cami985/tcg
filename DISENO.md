# 2. Diseño

Idea general: una app sobria donde destacan las cartas y los precios. Primero se diseña para el móvil.
Los valores exactos están en `index.html` y `app.css`. Si cambian allí, se cambian aquí.

## Colores

Cada color tiene un nombre (una «variable»: se cambia en un sitio y cambia en toda la web). Estos son los del estilo Grafito, el normal:

| Nombre | Uso | Oscuro | Claro |
|---|---|---|---|
| `--bg` | Fondo | `#09090b` | `#f5f5f7` |
| `--card` | Tarjetas | `#111114` | `#ffffff` |
| `--ink` | Texto | `#f2f2f4` | `#131316` |
| `--mute` | Texto secundario | `#8b8b94` | `#5d5e66` |
| `--line` | Bordes | `#222227` | `#dfdfe4` |
| `--acc` | Botón principal | `#f2f2f4` | `#131316` |
| `--up` | Sube de precio | `#5ee39a` | `#11804a` |
| `--down` | Baja de precio | `#ff6b61` | `#c9372c` |

Hay tres estilos más: **Pokémon** (rojo), **TCG** (dorado o verde) y **Dragon Ball** (naranja). No se añaden más sin pedirlo Carles.
El tema claro u oscuro sigue al del móvil hasta que el usuario elige uno.

## Letras

Se sirven desde `vendor/fonts/` (no desde Google Fonts).

- **Space Grotesk:** títulos y cifras grandes.
- **Inter:** el resto del texto.
- **JetBrains Mono:** precios y números pequeños.

Los campos para escribir usan 16 px como mínimo: con menos, el iPhone amplía la pantalla solo.

## Piezas

- **Barra de arriba:** emblema para cambiar de juego, logo y foto de perfil.
- **Barra de abajo:** Inicio, Catálogo, +, Colección y Perfil. En colecciones ajenas solo están Inicio y Colección.
- **Menú de ordenador (desde 1000 px de ancho):** las mismas secciones de la barra de abajo pasan al centro de la barra de arriba; el logo va a la izquierda, y el juego y la foto, a la derecha. En móvil no cambia.
- **Juego elegido (Colección):** emblema y nombre bajo el título de arriba y encima de la lista. El valor total también dice de qué juego es.
- **Buscadores:** a la derecha, una X que borra lo escrito. Solo sale si hay texto.
- **Filtros (Colección):** cada filtro activo sale bajo el buscador con su X. En el menú, «Quitar filtros» va arriba, siempre a la vista, y el menú nunca queda bajo la barra de abajo.
- **Tarjetas:** bordes finos y esquinas muy redondeadas.
- **Botones:** forma de píldora, con 44 px de alto como mínimo para el dedo.
- **Acciones de cada carta (Colección):** una sola franja al pie de la carta: comprar, − / + juntos y editar. Iconos del color del texto, sin rojo ni verde.
- **Panel inferior:** sube desde abajo para un producto o una carta que te falta. Se cierra con la X o tocando fuera.
- **Aviso breve:** mensaje corto abajo, con «Deshacer» cuando se puede.
- **Carta brillante:** arcoíris suave sobre la foto en la Colección, el Inicio y el Catálogo, con un destello cada pocos segundos; en la ficha, la luz se mueve sola y sigue al dedo o al ratón. En las Holo reverse brilla todo menos la ilustración. Es un efecto parecido, no el dibujo exacto de cada carta. Con «menos animaciones» el brillo queda fijo.
- **Carta que no tienes:** apagada y con borde discontinuo.
- **Cuenta creada:** al registrarse, el formulario se cambia por una pantalla de confirmación: un sobre con una marca verde (animación corta, una sola vez; fija con «menos animaciones»), «¡Cuenta creada!», el email escrito, el aviso de mirar en spam y dos botones.
- **Pie legal:** al final de cada pantalla, cuatro enlaces (aviso legal, condiciones, privacidad y cookies) y la frase de que la web no es oficial. Letra pequeña y gris.
- **Portada** (sin sesión): el botón principal es «Crear cuenta», y «Entrar» va después. Dorsos de carta que se mueven despacio bajo un velo del color del fondo y una colección de ejemplo que se llena sola (6 cartas en ordenador, 3 en móvil) con precios inventados. Con «menos animaciones», fija. Al abrirla no se selecciona ningún campo ni sale el teclado: el buscador está bloqueado hasta que se toca, y las contraseñas de los diálogos solo existen como tales con el diálogo abierto (si no, el iPhone ofrece iniciar sesión).

## Logo

El elegido es **Tridente**: `img/logo-claro.svg`, `img/logo-oscuro.svg` e `img/icono.svg`. Sin elementos de Pokémon ni de otras marcas.

## Reglas

- Textos en español, cortos y de tú. Los errores dicen qué hacer, sin mensajes técnicos.
- Subidas y bajadas llevan signo o flecha, no solo color.
- Usar siempre los colores con nombre y probar en claro, oscuro y los cuatro estilos.
- Nada debe obligar a mover la página hacia los lados.
- Respetar a quien pide menos animaciones en su móvil y a quien navega con teclado.

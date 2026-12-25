# 7. Pruebas

## Lo que no puede fallar nunca

1. **No se pierde ninguna carta** de ningún usuario.
2. **Nadie ve ni cambia lo que no es suyo.** Lo que se pagó no sale nunca en una colección pública.
3. **Los precios son honestos.** No se inventan, y lo estimado se dice.
4. **Se puede entrar** y ver la colección propia.
5. **Se puede añadir, editar y quitar una carta**, y queda guardado.
6. **Hay una copia de seguridad reciente** que se puede abrir.
7. **Ninguna clave secreta** está a la vista.

Si un cambio rompe uno de estos puntos, no se publica. Si ya está publicado, se vuelve a la versión anterior y después se investiga.

## Lo que se comprueba solo

La **auditoría** (`scripts/auditoria.mjs`) se ejecuta cada día sobre la web publicada. Mira que:

- el código y el catálogo no tienen errores de forma;
- la portada y una colección pública (con las pestañas de un visitante: Inicio y Colección) cargan bien en ordenador y en móvil, y la entrada en ordenador;
- las tareas automáticas han funcionado;
- sin cuenta no se puede leer ni cambiar nada privado;
- la web de juegos también carga y está protegida.

El informe completo llega los lunes por Telegram. Otros días solo avisa si hay errores.

**No cubre** lo que pasa al entrar con una cuenta, ni el Catálogo, los productos sellados y el Perfil, que un visitante no puede abrir: hay que probarlo a mano.

## Antes de publicar un cambio

Si se toca `scripts/noticias.py`: `python3 scripts/test_noticias.py` (sin red). Si se toca `scripts/fotos.py`: `python3 scripts/test_fotos.py` (sin red). Si se toca `scripts/correcciones.py`: `python3 scripts/test_correcciones.py` (sin red). Si se toca `scripts/sync.py` o `scripts/refresh_prices.py`: `python3 scripts/test_deseos.py` y `python3 scripts/test_precios.py` (sin red). Si se toca `scripts/sync.py` o `scripts/gradeadas.py`: `python3 scripts/test_gradeadas.py` (sin red).

Con una cuenta de prueba, en móvil y en ordenador:

- [ ] Entrar, salir y volver a entrar.
- [ ] Crear una cuenta de prueba: sale «¡Cuenta creada!» con el email escrito, y el email llega.
- [ ] Pedir «He olvidado mi contraseña», abrir el enlace del email y entrar con la nueva.
- [ ] Eliminar una cuenta **de prueba** (nunca una real): con la contraseña mal no borra nada; con la buena, desaparece.
- [ ] Añadir una carta de cada juego, cambiar su cantidad, deshacer y borrarla. Las fotos de las demás cartas no deben parpadear.
- [ ] Ver que el número de cartas y el valor total cuadran, y que al cambiar de juego los títulos de Colección dicen cuál es.
- [ ] Abrir una ficha con precio y otra sin precio.
- [ ] Guardar lo pagado, un producto sellado y la foto; recargar y comprobar que siguen ahí.
- [ ] Desde «Me faltan», añadir una carta a la lista de deseos con el corazón, ponerle un precio objetivo, recargar y comprobar que sigue ahí; quitarla y deshacer. Un visitante no ve la lista.
- [ ] Abrir una colección pública sin cuenta: se ve, no se puede editar, no aparece lo pagado y solo hay Inicio y Colección (tampoco escribiendo `#perfil` o `#catalogo`).
- [ ] Probar que una colección privada no se abre.
- [ ] Abrir un alias que no existe: sale el aviso y no “Tu colección”.
- [ ] Instalarla en un iPhone y en un Android (menú de la foto → «Instalar en el móvil»): se abre sin barra del navegador, se puede entrar y nada queda tapado arriba ni abajo.
- [ ] Los tres Charizard de Expedition (6, 39 y 40) tienen precios distintos, en la lupa y al añadirlos.
- [ ] Con la lupa, consultar una carta de cada juego y una japonesa: imagen, precio y enlaces. No debe guardarse nada en la colección.
- [ ] Recorrer Inicio, Catálogo, Colección y Perfil en claro y en oscuro.

Prueba solo lo que toque el cambio. En un cambio grande, como el lanzamiento de Cartuka, prueba toda la lista.

## Si se toca la base de datos

- [ ] Hay una copia de seguridad de hoy.
- [ ] Se cuentan usuarios y cartas antes y después: no puede haber menos.
- [ ] Se prueban los permisos sin cuenta, con otra cuenta y con la cuenta dueña.

## Después de publicar

Lanzar la auditoría con `/auditoria` en el bot. Debe salir «✅ Todo correcto».

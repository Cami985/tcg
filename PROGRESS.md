# Progreso de Cartuka

Qué está hecho, qué falta y qué se ha dejado para más adelante. **Actualizado: 26 de diciembre de 2026.**

Entre paréntesis va el número de la propuesta de cambio en GitHub (por ejemplo, #37 es https://github.com/Cartuka/tcg/pull/37).

## En una mirada

- **La web funciona:** https://cartuka.com (tcgtracker.es lleva a la misma página de la dirección nueva). La última revisión automática (23-12, 21:51 hora española) salió «Todo correcto».
- **El rediseño como Cartuka está publicado** desde el 23 de diciembre, y no queda ningún cambio a medias en GitHub.
- **Aún no se ha abierto al público general.** No hay fecha.

## Falta comprobar a mano

Está publicado, pero la revisión automática no puede verlo. Marca con `[x]` lo que ya esté visto.

- [ ] Desde el email de «He olvidado mi contraseña», abrir el enlace, poner una nueva y entrar con ella (#40).
- [ ] El menú de arriba en ordenador se ve bien en Safari y en Firefox (#62).
- [ ] Con la lupa de arriba, en el iPhone: el teclado se abre solo y las cartas de cada juego salen con foto y precio (#65).
- [ ] En el iPhone, las cartas brillantes brillan en la Colección y en la ficha, y la lista se mueve con fluidez.
- [ ] En el iPhone, la pestaña «Deseos» y los corazones van bien.
- [ ] En una carta, los enlaces «PSA vendidas en eBay» y «TAG vendidas en eBay» abren ventas de esa carta (#88).

Comprobado por la persona dueña el 24 de diciembre de 2026:

- [x] En el iPhone: la portada se abre sin teclado (#48), las cartas no parpadean (#45) y la app instalada se ve bien (#58).
- [x] Llega el email para recuperar la contraseña (#40).
- [x] Con un registro de verdad sale la pantalla «¡Cuenta creada!» (#60).

## Pendiente

- [ ] **Contraseña de 8 caracteres como mínimo en Supabase** (donde se guardan las cuentas). La web ya lo pide; falta confirmarlo en su panel.
- [ ] **Web de juegos:** claves de eBay para el precio estimado de los precintados. El programa ya está hecho. Pasos en el
  [`PENDIENTE.md` de juegos](https://github.com/Cami985/juegos/blob/main/PENDIENTE.md).

## Antes de abrirla al público

Empieza cuando la persona dueña diga que la va a lanzar, no antes.

- [ ] Revisión a fondo con varios agentes a la vez. Áreas propuestas: seguridad y datos, móvil y navegadores, textos y parte legal, velocidad.
- [ ] Servicio propio para los emails de las cuentas (propuesto: Resend). El incluido en Supabase envía muy pocos por hora.
- [ ] Permisos para usar las imágenes de las cartas: los de Pokémon y Bandai están sin comprobar.
- [ ] Comprobar que no haya marcas ni logos registrados parecidos a «Cartuka».

## Para más adelante

- **GitHub privado** (cartas y juegos). Aprobado. La web ya está en Cloudflare; falta esperar unos días y hacerlos privados.
  Detalles en `PENDIENTE.md`.
- **Avisos por email cuando una carta sube de precio.** Idea aprobada, sin empezar. Detalles en `PENDIENTE.md`.
- **App en App Store y Google Play.** Sin decidir. De momento la web se puede instalar en el móvil.

## Hecho

### 26 de diciembre de 2026
- «Variaciones de precio» enseña entre paréntesis la fecha del precio actual (#94).

### 25 de diciembre de 2026
- Precios de cartas gradeadas (PSA y TAG) en la ficha de las cartas Pokémon, con ventas reales de PokeInvest (#88, #90). Se completan y se renuevan solos cada noche. Con copias en PSA 10, gráfico de evolución y cartas japonesas.
- La web abre antes: pide perfil, cartas y precios a la vez, no espera a la lista grande de cartas y el navegador guarda las letras y las imágenes propias (#86).
- La dirección de la web pasa a ser https://cartuka.com. Los enlaces antiguos de tcgtracker.es siguen valiendo y la web de juegos no cambia (#83).
- Privacidad: explica mejor cómo se guarda la contraseña y de quién es la cookie de seguridad (#83).

### 24 de diciembre de 2026
- Perfil: botón «Descargar mi colección» (archivo CSV para Excel). La web se recupera sola de una conexión colgada, y una lista incompleta de Cardmarket ya no borra precios.
- El código pasa a la organización «Cartuka» de GitHub, con sus tareas y claves (#81). La web de juegos sigue en la cuenta personal.
- Aviso por Telegram cuando la web se acerca a los límites gratis de Supabase y GitHub, o la tarea de precios a su tiempo máximo.
- Catálogo: unas 2.600 cartas que salían sin foto ya la tienen (de 2.900), y las nuevas se rellenan solas cada semana.
- «Añadir carta» y «Editar carta»: botones − y + para la cantidad (también se puede escribir el número).
- Lista de deseos: las cartas que buscas, el precio que quieres pagar y el seguimiento de su precio (#73).
- Cartas jumbo (tamaño grande): 369 en un set propio, en «Añadir carta», la lupa y el Catálogo, con su foto y el precio de su producto en Cardmarket (340 lo tienen).
- «Añadir carta»: foto pequeña en cada resultado, etiqueta «30 aniversario» y búsqueda por «30 aniversario». Las promos MEP y la Colección Clásica del 30.º ya tienen foto en el catálogo.
- Las cartas brillantes brillan en la Colección, el Inicio, el Catálogo y la ficha.
- La web sale de Cloudflare en vez de GitHub, y la de juegos se abre en https://juegos.tcgtracker.es (#64). La auditoría, adaptada, comprueba también que esté publicada la última versión.
- Precio correcto en las cartas Pokémon antiguas (~2.600 llevaban el precio de otra carta o ninguno), al añadirlas y en el buscador; las 38 que no se pueden asegurar enseñan el de CardTrader si hay ofertas (#69).
- Buscador para consultar cualquier carta (imagen, precio, datos y tiendas) sin añadirla a la colección (#65), con el precio en cada resultado (#68).
- Los precios de las cartas nuevas se buscan cada 3 horas, en vez de cada hora, para gastar menos minutos de GitHub (#67).
- Bot de Telegram: `/almacenamiento` enseña los minutos gastados en GitHub y Cloudflare (#66, #77).

### 23 de diciembre de 2026
- Rediseño con aspecto de app, nombre y logo de Cartuka (#37), con ajustes posteriores (#38, #39, #43, #45, #46).
- Recuperar contraseña y eliminar cuenta (#40).
- Sección de arte con obras de uso permitido (#41).
- Noticias y próximas salidas que se renuevan solas cada 3 días (#42), con flechas para ver todas las fechas (#59).
- Enlaces a eBay en cada carta para comprar y vender (#44).
- Portada animada para quien no ha entrado (#47, #48).
- Colección: juego elegido a la vista y botones para borrar búsquedas y filtros (#49, #50, #51).
- Páginas legales (#53 a #57). Son un borrador que no ha revisado un abogado.
- Arreglos de la revisión de 20 puntos: compartir enlaces, letras propias y página de error (#55).
- La web se puede instalar en el móvil (#58).
- Pantalla «¡Cuenta creada!» y errores visibles al registrarse (#60).
- Menú arriba en ordenador (#62).
- Documentos del proyecto (#36).

### Del 16 al 22 de diciembre de 2026
- Revisión automática de la web (#1), primero semanal y después diaria (#32), que también mira la web de juegos (#20).
- Bot de Telegram con avisos y órdenes (#7, #8, #10, #21).
- Copia de seguridad diaria y cifrada (#13).
- Mejoras de seguridad (#6, #13, #34) y licencia «todos los derechos reservados» (#22).
- Colecciones japonesas y asiáticas, y casillas Holo y Holo reverse.
- Carta ampliada con efecto 3D y arreglos en el móvil (#26 a #30).

## Cómo mantener este archivo

- Con cada cambio publicado: añádelo a «Hecho», quita lo que ya no falte y cambia la fecha de arriba.
- Pasa algo a «Hecho» solo si está publicado. Si falta verlo en un móvil o con una cuenta real, apúntalo también en «Falta comprobar a mano».
- Aquí va el resumen; las explicaciones largas de las ideas van en `PENDIENTE.md`.
- El repositorio es público: nada de emails personales, datos de usuarios, claves ni fallos de seguridad sin arreglar.

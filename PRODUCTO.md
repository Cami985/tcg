# 1. Producto

Describe la versión nueva, **Cartuka** (antes TCG Tracker). Está en pruebas y no se publica hasta que Carles dé el visto bueno.

## Qué hace

Guarda tu colección de cartas y te dice cuánto vale, con precios que se actualizan solos cada día.

## Para quién

- Carles y sus amigos: coleccionistas que quieren saber qué tienen y qué vale, casi siempre desde el móvil.
- Quien reciba el nombre de usuario de una colección pública: puede verla sin cuenta y sin tocar nada.

Abrirla al público general es una posibilidad, no una decisión tomada.

## Qué se puede hacer

| Pantalla | Para qué sirve |
|---|---|
| Inicio | Noticias, valor total, las tres cartas más valiosas, variaciones de precio y próximas salidas. En «Arte», obras de otros artistas con licencia libre o de dominio público |
| Catálogo | Ver series y sets, qué cartas tienes y cuáles te faltan. También productos sellados (cajas, sobres, latas) de Pokémon |
| Botón + | Añadir una carta: set, número, idioma, estado y cantidad |
| Colección | Tus cartas, con buscador, filtros y orden |
| Ficha de carta | Precio, historial, precio orientativo por estado, tiendas y lo que pagaste |
| Perfil | Nombre de usuario, colección pública o privada, foto, estilo y tema claro u oscuro |

Juegos: Pokémon, Riftbound y Dragon Ball Super (Masters y Fusion World).

## Reglas del producto

- **El valor de una carta es el de Cardmarket.** Las demás tiendas solo sirven para comparar. Si Cardmarket no tiene precio, puede usarse una estimación, y siempre se avisa.
- **El precio por estado es orientativo.** Cardmarket no lo publica: Near Mint (casi perfecta) usa el precio general y el resto son cálculos nuestros.
- **Solo cartas reales.** Se eligen del catálogo. Una carta especial se añade con su enlace de Cardmarket, y los visitantes no la ven hasta que se comprueba.
- **Lo que pagaste es privado**, aunque tu colección sea pública.

## Qué se queda fuera

- Comprar, vender o cambiar cartas dentro de la web.
- Buscar o listar usuarios: hace falta saber el nombre exacto.
- Inteligencia artificial en las tareas automáticas, y cualquier gasto sin preguntar antes.
- Datos de PokéItem: sus condiciones prohíben usarlos en otra base de datos.
- Fotos oficiales de productos sellados: se usan dibujos propios.

## Todavía no existe

- **Para publicar Cartuka:** crear en Supabase las tablas de lo pagado, los sellados y la foto, y hacer las comprobaciones de [PRUEBAS.md](PRUEBAS.md). Sin esas tablas no se guarda lo pagado, y los sellados y la foto se quedan en el dispositivo.
- **Desde la web no se puede** recuperar la contraseña ni borrar la cuenta.
- **Ideas aprobadas**, en [PENDIENTE.md](PENDIENTE.md): avisos por email cuando sube una carta y pasar el código a privado.
- **Sin decidir:** versión de app para el móvil. Antes de un lanzamiento público hay que comprobar la marca «Cartuka» y los permisos de imágenes y precios.

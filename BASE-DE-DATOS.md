# 4. Base de datos

Está en Supabase. Cada usuario tiene un identificador interno, y todo lo suyo cuelga de él: si se borra la cuenta, se borran también sus filas en estas tablas y sus juegos (`games`). Es lo que hace «Eliminar cuenta» en el Perfil, que además borra sus imágenes de la carpeta `img`.

```
Cuenta
 ├── profiles   nombre de usuario y si la colección es pública
 ├── docs       cartas, precios e historial
 │    └── compras   lo que se pagó por cada carta
 ├── sellados   productos sellados que tiene
 ├── avatares   foto de perfil
 └── deseos     cartas que busca (lista de deseos)
```

## Tablas en uso

**`profiles`:** una fila por usuario, con `slug` (nombre de usuario, no se repite) y `public` (pública o privada; empieza privada).

**`docs`:** cada fila es un documento con su tipo en `coll`:

| Tipo | Qué guarda | Quién lo escribe |
|---|---|---|
| `cards` | Una carta: juego, nombre, set, número, idioma, estado, cantidad, acabado y producto de Cardmarket | El usuario |
| `prices` | Precio, historial e imagen de esa carta, con el mismo identificador que ella. En `gr`, las ventas de cartas gradeadas (PSA y TAG), su evolución y las copias con PSA 10 | La tarea de precios |
| `meta` | `history`: valor diario de la colección, hasta 400 días. `status`: última actualización | La tarea de precios |

**`games`** es de la web de juegos. No se toca desde aquí.

Las imágenes de las cartas van en la carpeta `img` de Supabase. Emails y contraseñas los guarda Supabase aparte, no en estas tablas.

## Tablas nuevas de Cartuka

Están en `supabase/cartuka.sql`, ejecutado el 23 de diciembre de 2026. Solo añaden: no cambian ni borran nada de lo anterior.

| Tabla | Qué guarda | Quién lo ve |
|---|---|---|
| `compras` | Importe pagado por carta. Si se borra la carta, se borra también | Solo su dueño |
| `sellados` | Una fila por producto sellado, con su cantidad | Solo su dueño |
| `avatares` | Foto de perfil pequeña | Su dueño, y quien abre su colección si es pública |
| `deseos` | Lista de deseos: la carta, el precio que se quiere pagar y el historial de precio (lo escribe la tarea de precios). Está en `supabase/deseos.sql` | Solo su dueño |

## Límites

- 20.000 cartas distintas por usuario y de 1 a 999 copias de cada una.
- 5.000 productos sellados distintos por usuario.
- 500 cartas en la lista de deseos por usuario.
- Nombre de usuario: de 3 a 20 caracteres (minúsculas, números, `-` y `_`).
- Supabase entrega 1.000 filas por consulta: para leer más, hay que pedirlas por páginas.

La propia base de datos comprueba estos límites, además del idioma, el estado y la forma de cada carta.

## Cómo se cambia

1. El cambio se escribe en un archivo de `supabase/`, preparado para poder ejecutarse más de una vez.
2. Se comprueba que hay una copia de seguridad reciente.
3. Claude lo explica en una frase y espera el «sí» de Carles.
4. Claude lo ejecuta y comprueba que los datos siguen ahí.

Orden desde cero: `schema`, `privacidad`, `validacion`, `limites`, `cartuka` y `deseos`. Los archivos `estadisticas` y `aviso-registro` son para el bot.

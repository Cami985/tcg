# 3. Arquitectura

La web son archivos sueltos que el navegador abre tal cual. No hay servidor propio ni programa que la prepare antes de publicarla.
La explicación detallada de cada archivo y tarea está en [AGENTS.md](AGENTS.md); aquí está el mapa.

## Las piezas

| Pieza | Qué hace |
|---|---|
| **GitHub** | Guarda el código |
| **Cloudflare** | Publica la web en cartuka.com desde la rama `main` (la versión oficial del código) y lleva los DNS del dominio |
| **GitHub Actions** | Ejecuta las tareas automáticas |
| **Supabase** | Cuentas, base de datos e imágenes de las cartas |
| **Bot de Telegram** | Avisa a Carles y lanza algunas tareas |

La web de juegos es otro repositorio, pero comparte Supabase y las cuentas. Un cambio allí puede afectar a las dos.

## Cómo viaja un precio

1. Añades una carta y la web la guarda en Supabase. Si es de Pokémon, busca al momento un precio provisional.
2. Una tarea revisa las cartas nuevas cada 3 horas, y todas una vez al día.
3. La tarea consulta Cardmarket, TCGdex, TCGplayer y CardTrader, y guarda precio, historial e imagen. Una vez al día pide también a PokeInvest las ventas de cartas gradeadas.
4. La web lee esos datos y los muestra.

Si una fuente falla, se conserva el precio anterior.

## Dónde va cada cosa

| Si cambias… | Va en… |
|---|---|
| Colección, ficha de carta, formularios, cuenta | `index.html` |
| Barras, Inicio, Catálogo, sellados, Perfil | `app.js` y `app.css` |
| Entrada y registro | `entrar.html` |
| Textos legales | `privacidad-y-condiciones.html` |
| Letras | `vendor/fonts/` |
| Página no encontrada | `404.html` |
| Buscadores e instalación en el móvil | `robots.txt`, `sitemap.xml`, `app.webmanifest` |
| Listas de cartas | `sets.js`, `cards.js`, `rb.js`, `db.js`, `pka.js` (casi siempre las amplía la tarea «Catálogo») |
| Años y logos de los sets, productos sellados | `catalogo.json` y `sellados.json`; los renueva la tarea «Catálogo» con `scripts/app_datos.py` |
| Noticias y próximas salidas | `noticias.json`: tarea «Noticias» cada 3 días (`scripts/noticias.py`) y a mano, con enlace a la fuente |
| Precio e imagen de cartas que no tienes (Riftbound, Dragon Ball y Pokémon asiáticas) | `vendor/consulta/<set>.json`; los renueva la tarea «Catálogo» con `scripts/consulta.py`. Las demás cartas Pokémon se piden a TCGdex al abrirlas |
| Qué producto de Cardmarket es cada carta Pokémon cuando TCGdex se equivoca | `vendor/cm-fix.json`; lo revisa la tarea «Catálogo» con `scripts/correcciones.py` |
| Foto de las cartas que no la tienen en su fuente habitual | `vendor/fotos.json`; la busca la tarea «Catálogo» con `scripts/fotos.py` |
| Obras de la sección «Arte» | `arte.json`, a mano y con la licencia comprobada; imágenes en `img/arte/` y miniaturas en `img/arte/mini/` |
| Tareas automáticas | `scripts/`, con su horario en `.github/workflows/` |
| Tablas y permisos | `supabase/*.sql` |
| Bot | `supabase/functions/telegram-bot/index.ts` |

`index.html` comparte datos con `app.js` mediante `window.TCG`; `app.js` responde con `window.TCGapp`. No crees otro camino entre los dos.

## Decisiones que se mantienen

- Sin paso de preparación y sin añadir programas externos si no hacen falta.
- `db.js` y `pka.js` pesan mucho: se descargan solo cuando se necesitan.
- Las claves secretas solo las usan las tareas y el bot, nunca la web.
- Los servicios usados son gratuitos. Límite de Supabase: 500 MB de datos y 1 GB de archivos, compartidos con la web de juegos.

## Pendiente

- Poner los repositorios en privado: aprobado, en [PENDIENTE.md](PENDIENTE.md). La web ya está en Cloudflare.

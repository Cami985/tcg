# Ideas pendientes

## Avisos por email cuando una carta sube de precio

Idea aprobada, para hacer más adelante.

- **Qué hace:** cada usuario elige en su **Perfil** un porcentaje (p. ej. 30 %) o lo deja desactivado.
  La tarea diaria de precios compara cada carta y, si su precio sube más de ese porcentaje, le manda **un email**
  con las cartas que han subido, cuánto y su precio nuevo.
- **Servicio de correo:** **Brevo** (gratis hasta 300 emails/día, sin dominio propio).
  Pasos de la usuaria: crear cuenta en brevo.com, verificar su email como remitente y crear una clave de API.
  La clave irá como secreto del repositorio (p. ej. `BREVO_API_KEY`), nunca en el chat ni en el código.
- **Por decidir:** con qué precio se compara:
  - hace 7 días (propuesta: detecta subidas de la semana; un +30 % en un día es muy raro),
  - el día anterior,
  - o el precio que tenía al añadirla a la colección.
- **Detalles previstos:**
  - Ignorar cartas baratas (p. ej. < 1 €) para no avisar de subidas de céntimos.
  - Avisar solo una vez por subida (guardar el último aviso de cada carta).
  - Guardar el porcentaje elegido en `profiles` (nueva columna; habrá que ejecutar un SQL en Supabase).
  - El email del usuario se obtiene con la clave secreta desde la tarea de GitHub, no desde la web.

## Código privado con Cloudflare (gratis)

Pedido por la persona dueña para que no le copien la web. **Pasos 1 a 5 hechos el 24-12-2026:** las dos webs salen de Cloudflare. Falta el 6.

- **Objetivo:** que los repositorios `tcg` y `juegos` sean privados sin pagar. Al hacerlos privados con el plan gratuito, GitHub
  apaga GitHub Pages; por eso las webs se mueven antes. Los datos están en Supabase y no se tocan.
- **Límite honesto:** lo que ve el navegador siempre se puede descargar. Lo que deja de verse es el historial, los scripts, el SQL y
  la documentación.
- **Workers en vez de Pages:** la documentación de Cloudflare recomienda «Workers Static Assets» para webs estáticas nuevas. Misma cuenta y
  también gratis (archivos sin límite de visitas; 3.000 minutos de publicación al mes).
- **Configuración:** `wrangler.jsonc` y `.assetsignore` en los dos repositorios. `.assetsignore` es una lista de lo permitido.
- **No añadas un `_redirects` para `/<usuario>`:** Cloudflare aplica las redirecciones aunque exista el archivo, así que
  taparía `entrar` y los `.js`. `404.html` ya hace ese trabajo (probado con `wrangler dev`).
- `entrar.html` pasa a verse como `/entrar` (Cloudflare quita el `.html`); el enlace antiguo sigue valiendo y conserva lo que va tras `#`.

**Orden (cada paso, con el «sí» de la persona dueña):**
1. Copia de prueba en `*.workers.dev` de las dos webs, conectadas a GitHub. El dominio sigue en GitHub.
2. Añadir `tcgtracker.es` a Cloudflare con los mismos registros de hoy, en modo «solo DNS»: A `185.199.108.153`, `.109.153`, `.110.153` y `.111.153`;
   `www` CNAME `cami985.github.io` (desde el traspaso del 24-12-2026 sería `cartuka.github.io`); MX `0 .`; TXT `v=spf1 -all`; `_dmarc` TXT `v=DMARC1; p=reject`. No hay DNSSEC (sin registro DS).
3. Cambiar los servidores de nombres en Hostinger (hoy `aurora` y `nebula.dns-parking.com`). La web sigue saliendo de GitHub. Hasta 24 horas.
4. Pasar `tcgtracker.es` a la copia de Cloudflare; `www` redirige al dominio. Activar «Always Use HTTPS» y desactivar
   «Email Address Obfuscation» (cambia el HTML). Volver atrás: poner otra vez los registros del paso 2, mientras GitHub Pages siga encendido.
5. Juegos: `juegos.tcgtracker.es`. Añadirla en Supabase (Redirect URLs) y en `ORIGENES` de `borrar-cuenta`; cambiarla en
   `privacidad-y-condiciones.html` (también quién publica la web y su fecha) y en `JUEGOS` de `scripts/auditoria.mjs`. En la dirección nueva hay que volver a iniciar sesión.
6. Unos días después, adaptar las tareas (abajo) y poner los repositorios en privado. Desde ahí, volver atrás exige hacerlos públicos otra vez.
   `cami985.github.io/tcg/` y `/juegos/` dejan de funcionar, salvo que un repositorio público pequeño (`cami985.github.io`) redirija.

**Minutos de GitHub Actions** (2.000 al mes gratis, para todos los repositorios privados juntos; cada ejecución se redondea al minuto).
Medido del 17 al 23-12-2026, solo tareas programadas: `tcg` ~40 al día (~1.200 al mes) y `juegos` ~25 al día (~750 al mes). Total ~1.950, sin contar las
lanzadas a mano: **no cabe con margen**. La tarea de cada hora de `juegos` no hace nada mientras falten las claves de eBay:
pausarla deja el total en ~1.200. Al ponerlas, cada 3 horas bastaría (~250 al mes). Si se agotan, se paran precios y copias hasta el mes siguiente.
Desde el 24-12-2026 «Precios» busca cartas nuevas cada 3 horas en vez de cada hora: `tcg` baja de ~1.200 a ~800 al mes (calculado con esas mismas medidas, sin medir aún).

**Espacio de Actions** (500 MB gratis): cada copia de seguridad ocupa ya ~10 MB (~300 MB en 30 días, y crece). Antes de llegar, bajar `retention-days`.

**Qué hay que adaptar antes de hacerlos privados:**
- Hecho: `scripts/auditoria.mjs` ya no depende de GitHub Pages ni de leer el repositorio `juegos`.
- Bot: con `tcg` en privado, `/estado` lee el informe de un issue: la clave `GITHUB_TOKEN` necesita «Issues: read» (pedido al crear la del 24-12-2026).
  El botón `publicar:<id>` ya no se usa y se puede quitar.
- Bot: `tcg` es de la organización Cartuka y `juegos` de la cuenta personal, y una clave limitada de GitHub solo vale para un dueño. Con `juegos` en privado, `/almacenamiento` y
  `scripts/crecimiento.mjs` no podrán leerlo: harían falta una segunda clave o quitarlo de la cuenta. Los 2.000 minutos son por dueño, así que ya no se comparten. El enlace «raw» para publicar funciones pide sesión.
- Quitar los archivos `CNAME` y `.nojekyll`.
- Pendiente en Supabase (Authentication → URL Configuration): añadir `https://juegos.tcgtracker.es/**`. Solo afecta a registrarse desde la web de juegos.

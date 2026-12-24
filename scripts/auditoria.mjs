// Weekly audit of the site (run by .github/workflows/auditoria.yml, no AI involved).
// Usage: node scripts/auditoria.mjs <base-url>   e.g. https://cartuka.com/
// Writes auditoria.md with the report and exits with code 1 if it found errors.
import fs from "node:fs";
import vm from "node:vm";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = (process.argv[2] || "https://cartuka.com/").replace(/\/?$/, "/").toLowerCase();
// The address before December 2026: it must keep sending every old link to the same page of BASE.
const ANTIGUA = "https://tcgtracker.es/";
// The owner's other site, «juegos» (repo Cami985/juegos): same Supabase project and accounts, its own table `games`.
const JUEGOS = { web: "https://juegos.tcgtracker.es/", repo: "Cami985/juegos" };
const errores = [], avisos = [], ok = [];
const inseguras = new Set();   // http:// requests made by the pages (should be none: everything over HTTPS)
// Fixes with a known solution, offered as buttons in Telegram (the bot runs them: see telegram-bot).
// id is what the button sends back; only these forms are accepted: precios, catalogo, copia.
const acciones = [];
const accion = (id, texto) => { if (!acciones.some(a => a.id === id)) acciones.push({ id, texto }); };

// 1. Code: every JS file must parse, the Python scripts must compile.
for (const f of ["config.js", "app.js", "sets.js", "cards.js", "rb.js", "db.js", "pka.js", "portada.js"]) {
  try { execFileSync("node", ["--check", f], { stdio: "pipe" }); }
  catch (e) { errores.push(`\`${f}\` tiene un error de sintaxis: ${String(e.stderr).split("\n").slice(0, 3).join(" ")}`); }
}
for (const f of fs.readdirSync("scripts").filter(f => f.endsWith(".py"))) {
  try { execFileSync("python3", ["-m", "py_compile", `scripts/${f}`], { stdio: "pipe" }); }
  catch (e) { errores.push(`\`scripts/${f}\` no compila: ${String(e.stderr).trim().split("\n").pop()}`); }
}
if (!errores.length) ok.push("Los archivos JS y Python no tienen errores de sintaxis.");

// 2. Catalogue data: sets and cards must be consistent.
try {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(["sets.js", "cards.js", "rb.js"].map(f => fs.readFileSync(f, "utf8")).join("\n;") +
    ";this.d={SETS,CARDS,RB_SETS,RB_CARDS}", ctx);
  const { SETS, CARDS, RB_SETS, RB_CARDS } = ctx.d;
  const antes = errores.length;
  for (const [lista, sets, cards] of [["Pokémon", SETS, CARDS], ["Riftbound", RB_SETS, RB_CARDS]]) {
    const ids = sets.map(s => s[0]);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dup.length) errores.push(`${lista}: expansiones repetidas: ${[...new Set(dup)].join(", ")}`);
    const malas = sets.filter(s => !s[0] || !s[1] || typeof s[4] !== "number");
    if (malas.length) errores.push(`${lista}: ${malas.length} expansiones mal formadas (p. ej. ${JSON.stringify(malas[0])})`);
    const huerfanas = Object.keys(cards).filter(k => !ids.includes(k));
    if (huerfanas.length) errores.push(`${lista}: cartas de expansiones que no existen: ${huerfanas.join(", ")}`);
    for (const [set, lst] of Object.entries(cards)) {
      const rotas = lst.filter(c => !Array.isArray(c) || !c[0] || !c[1]);
      if (rotas.length) errores.push(`${lista}: ${rotas.length} cartas mal formadas en ${set}`);
    }
    const vacias = ids.filter(id => !cards[id] || !cards[id].length);
    if (vacias.length) {
      avisos.push(`${lista}: ${vacias.length} expansiones sin lista de cartas (${vacias.join(", ")}).`);
      accion("catalogo", "📚 Actualizar catálogo");
    }
  }
  if (errores.length === antes) ok.push(`Catálogo correcto: ${SETS.length} expansiones Pokémon y ${RB_SETS.length} de Riftbound.`);
} catch (e) { errores.push(`No se pudo leer el catálogo (sets.js / cards.js / rb.js): ${e.message}`); }

// Data of the app views: news (renewed by «Noticias», also edited by hand), art (written by hand), years and logos, and sealed products (renewed by «Catálogo»).
try {
  const lee = f => JSON.parse(fs.readFileSync(f, "utf8"));
  const dias = d => Math.floor((Date.now() - Date.parse(d)) / 864e5);
  const antes = errores.length;
  const n = lee("noticias.json"), c = lee("catalogo.json"), s = lee("sellados.json"), a = lee("arte.json");
  if (!n.noticias?.length || !n.noticias.every(x => x.t && x.f && /^https:\/\//.test(x.u))) errores.push("`noticias.json`: no hay noticias o alguna está mal formada.");
  if (!Object.keys(c.sets || {}).length) errores.push("`catalogo.json`: está vacío.");
  if (!(s.p?.length > 1000) || !s.p.every(p => Array.isArray(p) && p[0] && p[1])) errores.push("`sellados.json`: faltan productos o alguno está mal formado.");
  if (!a.obras?.length || !a.obras.every(o => o.a && o.lic && /^https:\/\//.test(o.u))) errores.push("`arte.json`: no hay obras o alguna no tiene autor, licencia o enlace.");
  const idsArte = (a.obras || []).map(o => o.id);
  if (idsArte.some((id, i) => !id || idsArte.indexOf(id) !== i)) errores.push("`arte.json`: hay obras sin id o con el id repetido.");
  const sinImagen = (a.obras || []).filter(o => !/^img\/arte\/[a-z0-9-]+\.webp$/.test(o.img) || !fs.existsSync(o.img) || !fs.existsSync(o.img.replace("img/arte/", "img/arte/mini/")));
  if (sinImagen.length) errores.push(`\`arte.json\`: falta la imagen de: ${sinImagen.map(o => o.id).join(", ")}.`);
  if (errores.length === antes) ok.push(`Datos de la web correctos: ${n.noticias.length} noticias, ${a.obras.length} obras de arte, ${s.p.length} productos sellados.`);
  if (!(dias(n.at) <= 10)) avisos.push(`Las noticias del inicio son del ${n.at}: la tarea «Noticias» no las está renovando. Pide a tu agente que la revise.`);
  if (!(dias(s.at) <= 21)) { avisos.push(`Los precios de los productos sellados son del ${s.at}.`); accion("catalogo", "📚 Actualizar catálogo"); }
} catch (e) { errores.push(`No se pudieron leer los datos de la web (noticias, arte, catalogo, sellados): ${e.message}`); }

// Prices and pictures to look up cards that are not in a collection (vendor/consulta, also renewed by «Catálogo»).
try {
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(["rb.js", "db.js", "pka.js"].map(f => fs.readFileSync(f, "utf8")).join("\n;") +
    ";this.d={RB_SETS,RB_PRINTED,DB_SETS,DB_CARDS,PA_SETS,PA_CARDS}", ctx);
  const d = ctx.d, dir = "vendor/consulta", antes = errores.length;
  const archivos = fs.readdirSync(dir).filter(f => f.endsWith(".json"));
  const malos = [];
  let nuevo = "";
  for (const f of archivos) {
    try {
      const j = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8"));
      if (!Date.parse(j.at) || !j.c || !Object.keys(j.c).length) throw new Error("mal formado");
      if (j.at > nuevo) nuevo = j.at;
    } catch { malos.push(f); }
  }
  if (malos.length) errores.push(`\`${dir}\`: ${malos.length} archivos mal formados (p. ej. ${malos[0]}).`);
  // Only the sets that can have a file: some card with a Cardmarket product or a CardTrader blueprint.
  for (const [juego, sets, tiene] of [
    ["Riftbound", d.RB_SETS, s => Object.values(d.RB_PRINTED[s] || {}).some(x => x[1])],
    ["Dragon Ball", d.DB_SETS, s => (d.DB_CARDS[s] || []).some(c => c[3] || c[4])],
    ["Pokémon asiático", d.PA_SETS, s => (d.PA_CARDS[s] || []).some(c => c[2] || c[3])],
  ]) {
    const ids = sets.map(s => s[0]).filter(tiene);
    const faltan = ids.filter(id => !archivos.includes(`${id}.json`));
    if (faltan.length > .2 * ids.length) {
      errores.push(`\`${dir}\`: faltan los precios de ${faltan.length} de ${ids.length} expansiones de ${juego}.`);
      accion("catalogo", "📚 Actualizar catálogo");
    }
  }
  if (errores.length === antes) ok.push(`Precios para consultar cartas correctos: ${archivos.length} expansiones.`);
  if (!(Math.floor((Date.now() - Date.parse(nuevo)) / 864e5) <= 21)) { avisos.push(`Los precios para consultar cartas son del ${nuevo || "(sin fecha)"}.`); accion("catalogo", "📚 Actualizar catálogo"); }
} catch (e) { errores.push(`No se pudieron leer los precios para consultar cartas (vendor/consulta): ${e.message}`); }

// Pictures of the cards their usual source has none of (vendor/fotos.json): without it the catalogue has empty boxes.
try {
  const c = JSON.parse(fs.readFileSync("vendor/fotos.json", "utf8")).c, fotos = Object.values(c).flatMap(x => Object.values(x));
  const malas = fotos.filter(v => !/^=?(\d+\/[^/]+|[a-z]{2}\/[\w./-]+)$/.test(v));
  if (fotos.length < 1500 || malas.length) errores.push(`\`vendor/fotos.json\`: ${malas.length} fotos mal formadas y ${fotos.length} en total.`);
  else ok.push(`Fotos de las cartas que no la tenían: ${fotos.length}.`);
} catch (e) { errores.push(`No se pudieron leer las fotos añadidas (vendor/fotos.json): ${e.message}`); }

// Cardmarket product of the cards TCGdex has wrong (vendor/cm-fix.json): without it old cards get another card's price.
try {
  const c = JSON.parse(fs.readFileSync("vendor/cm-fix.json", "utf8")).c, filas = Object.values(c).flatMap(x => Object.values(x));
  if (filas.length < 1000 || filas.some(f => !Array.isArray(f) || f.length !== 2 || !f.every(Number.isInteger))) errores.push("`vendor/cm-fix.json` (producto correcto de las cartas antiguas) está incompleto o mal formado.");
  else ok.push(`Producto de Cardmarket corregido en ${filas.filter(f => f[0]).length} cartas.`);
} catch (e) { errores.push(`No se pudo leer \`vendor/cm-fix.json\`: ${e.message}`); }

// 3. Browser: load the live pages on desktop and mobile.
const browser = await chromium.launch();
async function revisar(ruta, { movil = false, esperaUrl, nombre: titulo, vistas = {}, cerradas = {} } = {}) {
  const ctx = await browser.newContext(movil
    ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
    : { viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  let fallos = [], fallidas = [];
  page.on("pageerror", e => fallos.push(e.message));
  page.on("console", m => { if (m.type() === "error") fallos.push(m.text()); });
  // A picture cancelled by the page itself (it redraws while the picture of a card just added is loading) is not a failure.
  // One that really is broken still counts: HTTP error, any other network error, or an empty <img> at the end.
  const cancelada = r => r.resourceType() === "image" && r.failure()?.errorText === "net::ERR_ABORTED";
  page.on("requestfailed", r => cancelada(r) || fallidas.push(`${r.url()} (${r.failure()?.errorText})`));
  page.on("request", r => { if (r.url().startsWith("http://")) inseguras.add(r.url()); });
  page.on("response", r => { if (r.status() >= 400 && !r.url().endsWith("favicon.ico")) fallidas.push(`${r.url()} (HTTP ${r.status()})`); });
  const nombre = titulo || `\`${ruta || "/"}\`${movil ? " (móvil)" : ""}`;
  const direccion = /^https?:/.test(ruta) ? ruta : BASE + ruta;
  try {
    const resp = await page.goto(direccion, { waitUntil: "networkidle", timeout: 60000 });
    await page.waitForTimeout(2000);
    const texto = await page.evaluate(() => document.body.innerText);
    if (/Esta página no existe/.test(texto)) errores.push(`${nombre}: muestra «Esta página no existe».`);
    if (!esperaUrl && resp && resp.status() >= 400) errores.push(`${nombre}: la página responde HTTP ${resp.status()}`);
    // The tabs of the app: each address (#...) must show its part of the page, with its data
    const malas = [];
    let masAncha = 0;
    for (const [hash, selector] of Object.entries(vistas)) {
      await page.evaluate(h => { location.hash = h; }, hash);
      try { await page.waitForSelector(selector, { state: "visible", timeout: 15000 }); await page.waitForTimeout(1000); }
      catch { malas.push(hash); }
      masAncha = Math.max(masAncha, await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
    }
    if (malas.length) errores.push(`${nombre}: no se ven estas pestañas: ${malas.map(h => `#${h}`).join(", ")}`);
    const abiertas = [];
    for (const [hash, selector] of Object.entries(cerradas)) {
      await page.evaluate(h => { location.hash = h; }, hash);
      await page.waitForTimeout(500);
      if (await page.isVisible(selector) || !await page.isVisible("#fan")) abiertas.push(hash);
    }
    if (abiertas.length) errores.push(`${nombre}: un visitante no debería poder abrir: ${abiertas.map(h => `#${h}`).join(", ")}`);
    const rotas = await page.$$eval("img", imgs => imgs.filter(i => i.complete && i.naturalWidth === 0 && i.src).map(i => i.src));
    const ancho = Math.max(masAncha, await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth));
    // 404 responses are expected for the 404 page and for the /<user> redirect.
    const reales = fallidas.filter(u => !(u.toLowerCase().startsWith(BASE + ruta) && /HTTP 404/.test(u) && ruta));
    const unicos = a => [...new Set(a)];
    // The host answers /<user> with its 404 page, which then redirects: that 404 is expected.
    if (esperaUrl) fallos = fallos.filter(f => !/status of 404/.test(f));
    if (fallos.length) errores.push(`${nombre}: errores de JavaScript:\n${unicos(fallos).slice(0, 5).map(x => `  - ${x}`).join("\n")}`);
    if (reales.length) errores.push(`${nombre}: peticiones fallidas:\n${unicos(reales).slice(0, 8).map(x => `  - ${x}`).join("\n")}`);
    if (rotas.length) avisos.push(`${nombre}: ${rotas.length} imágenes que no cargan (p. ej. ${rotas[0]}).`);
    if (ancho > 4) avisos.push(`${nombre}: la página es ${ancho}px más ancha que la pantalla (scroll horizontal).`);
    if (!malas.length && !abiertas.length && !fallos.length && !reales.length && !rotas.length && ancho <= 4) ok.push(`${nombre} carga sin errores.`);
  } catch (e) {
    errores.push(`${nombre}: no carga (${e.message.split("\n")[0]})`);
  }
  await ctx.close();
}
await revisar("");
await revisar("", { movil: true });
await revisar("entrar.html");
await revisar("privacidad-y-condiciones.html");
// A public collection: /<user> (change USUARIO if the username changes).
const VISTAS = { inicio: "#newsTop .lead", arte: "#artList .artcard", coleccion: "#listWrap .pic" };
// A visitor must not get the catalogue or the profile, not even by typing the address: each one opens Colección.
const CERRADAS = { catalogo: "#catView", sellados: "#catView", deseos: "#catView", perfil: "#profView" };
await revisar(process.env.USUARIO || "carles", { esperaUrl: true, vistas: VISTAS, cerradas: CERRADAS });
await revisar(process.env.USUARIO || "carles", { esperaUrl: true, vistas: VISTAS, cerradas: CERRADAS, movil: true });
// The «juegos» site (it only shows its login without a session, but it must load cleanly too).
await revisar(JUEGOS.web, { nombre: "Web de juegos" });
await revisar(JUEGOS.web, { nombre: "Web de juegos (móvil)", movil: true });
await browser.close();

// 3b. Cloudflare publishes main on its own: the live files must be the ones in the repository, and nothing internal may be online.
try {
  const viejos = async () => {
    const malos = [];
    for (const f of ["index.html", "app.js", "app.css", "cards.js", "noticias.json"]) {
      const r = await fetch(`${BASE}${f}?a=${Date.now()}`);
      if (!r.ok || !Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(f))) malos.push(f);
    }
    return malos;
  };
  let malos = await viejos();
  // A change published a moment ago takes a minute or two to be online.
  if (malos.length) { await new Promise(r => setTimeout(r, 120000)); malos = await viejos(); }
  if (malos.length) avisos.push(`La web publicada no es la última versión (${malos.join(", ")}). Si no se ha cambiado nada en los últimos minutos, mira Cloudflare → Workers & Pages → cartuka → Builds.`);
  else ok.push("Cloudflare tiene publicada la última versión de la web.");
  const internos = [];
  for (const f of ["AGENTS.md", "CNAME", "supabase/schema.sql", "scripts/sync.py", "wrangler.jsonc"])
    if ((await fetch(`${BASE}${f}`)).status !== 404) internos.push(f);
  if (internos.length) errores.push(`🔒 Se pueden abrir desde la web archivos internos (${internos.join(", ")}). Revisa \`.assetsignore\`.`);
} catch (e) { avisos.push(`No se pudo comprobar la publicación de Cloudflare: ${e.message}`); }

// 3c. Old links (tcgtracker.es/<user>, with or without www) must still open the same page at the new address.
if (new URL(BASE).host !== new URL(ANTIGUA).host) {
  const rotos = [];
  for (const web of [ANTIGUA, ANTIGUA.replace("://", "://www.")]) {
    const r = await fetch(`${web}carles?a=1`, { redirect: "manual" }).catch(() => null);
    if (!r || r.status < 300 || r.status >= 400 || r.headers.get("location") !== `${BASE}carles?a=1`) rotos.push(new URL(web).host);
  }
  if (rotos.length) errores.push(`Los enlaces antiguos de ${rotos.join(" y ")} no llevan a ${new URL(BASE).host}. Revisa que el dominio no haya caducado (Hostinger) y su regla en Cloudflare → tcgtracker.es → Rules.`);
  else ok.push("Los enlaces antiguos de tcgtracker.es llevan a la dirección nueva.");
}

// 4. GitHub Actions of the last 7 days (only inside GitHub Actions, where gh has a token).
if (process.env.GITHUB_REPOSITORY) {
  try {
    const desde = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
    // Only the fields we need, page by page: the full answer is over 1 MB per page (Node's limit:
    // "spawnSync gh ENOBUFS") and a week of runs can take more than one page.
    const runs = [];
    for (let pagina = 1; pagina <= 10; pagina++) {
      const lote = JSON.parse(execFileSync("gh", ["api",
        `repos/${process.env.GITHUB_REPOSITORY}/actions/runs?per_page=100&page=${pagina}&created=>=${desde}`,
        "--jq", "{n: (.workflow_runs | length), runs: [.workflow_runs[] | select(.head_branch == \"main\") | {id, name, status, conclusion, html_url}]}"],
        { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }));
      runs.push(...lote.runs);   // only runs on main: tests launched from a branch do not count
      if (lote.n < 100) break;
    }
    // Runs come newest first. A failure only counts as an error if the latest run failed too:
    // once a fix (or the next scheduled run) works, older failures are just a warning.
    const arreglo = {
      "Precios": r => accion("precios", "🔄 Reintentar precios"),
      "Catálogo": r => accion("catalogo", "📚 Actualizar catálogo"),
      "Copia de seguridad": r => accion("copia", "💾 Hacer una copia ahora"),
    };
    for (const nombre of ["Precios", "Catálogo", "Copia de seguridad", "Noticias"]) {
      const suyas = runs.filter(r => r.name === nombre && r.status === "completed" && r.conclusion !== "cancelled");
      const malas = suyas.filter(r => r.conclusion === "failure");
      if (!suyas.length) {
        if (nombre === "Precios" || nombre === "Copia de seguridad") { avisos.push(`«${nombre}» no se ha ejecutado en los últimos 7 días.`); arreglo[nombre](); }
        else if (nombre === "Catálogo" || nombre === "Noticias") avisos.push(`«${nombre}» no se ha ejecutado en los últimos 7 días.`);
      } else if (suyas[0].conclusion === "failure") {
        errores.push(`«${nombre}» falló en su última ejecución (${malas.length} de ${suyas.length} fallos esta semana): ${suyas[0].html_url}`);
        arreglo[nombre]?.(suyas[0]);   // not every task has a button
      } else if (malas.length) {
        avisos.push(`«${nombre}» falló ${malas.length} de ${suyas.length} veces esta semana, pero la última ejecución fue bien.`);
      } else ok.push(`«${nombre}»: ${suyas.length} ejecuciones esta semana, todas correctas.`);
    }
  } catch (e) { avisos.push(`No se pudo revisar GitHub Actions: ${e.message.split("\n")[0]}`); }
}

// 5. Security, as an anonymous visitor (only with the public key of config.js, like any visitor).
// Each test must be refused; if one works, the database rules have a hole. Nothing here changes data
// unless the rules are already broken, and then the report says what to clean up.
// Skipped outside GitHub Actions: a proxy that adds the secret key would make every test look broken.
if (process.env.GITHUB_ACTIONS) {
  const seg = s => `🔒 ${s}`;
  const antes = errores.length;
  try {
    const cfg = {}; vm.createContext(cfg);
    vm.runInContext(fs.readFileSync("config.js", "utf8").replace("window.MC_CONFIG", "this.c"), cfg);
    const { url: SB, key: KEY } = cfg.c;
    const USUARIO = process.env.USUARIO || "carles";
    const pedir = async (ruta, { metodo = "GET", cuerpo, cab = {} } = {}) => {
      const r = await fetch(SB + ruta, { method: metodo, headers: { apikey: KEY, Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json", Prefer: "return=representation", ...cab },
        body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
      const texto = await r.text(); let json = null; try { json = JSON.parse(texto); } catch {}
      return { status: r.status, json, texto };
    };
    const filas = r => r.status < 300 && Array.isArray(r.json) ? r.json : [];

    // The key in config.js must be the public one, and no secret key may be in the published files.
    if (!/^sb_publishable_/.test(KEY) && !/"role":"anon"/.test(Buffer.from(KEY.split(".")[1] || "", "base64").toString()))
      errores.push(seg("La clave de `config.js` no es la pública (publishable/anon). ¡Cámbiala ya y regenera la secreta en Supabase!"));
    for (const f of ["", "config.js", "entrar.html"]) {
      const t = await (await fetch(BASE + f)).text();
      if (/sb_secret_|service_role/.test(t)) errores.push(seg(`La web publicada (\`${f || "index.html"}\`) contiene una clave secreta de Supabase. Regenérala en Supabase y quítala del código.`));
    }

    // Emails and passwords: Supabase's internal user tables must not be reachable.
    const authRest = await pedir("/rest/v1/users?select=email", { cab: { "Accept-Profile": "auth" } });
    if (authRest.status < 300) errores.push(seg("Se pueden leer los emails de los usuarios (tabla interna auth.users) sin iniciar sesión."));
    const admin = await pedir("/auth/v1/admin/users");
    if (admin.status < 300) errores.push(seg("La administración de usuarios de Supabase responde con la clave pública: se verían todos los emails."));

    // Profiles cannot be listed; a public one is only found by its exact name, and only with user_id and slug.
    const perfiles = await pedir("/rest/v1/profiles?select=*");
    if (filas(perfiles).length) errores.push(seg(`Sin iniciar sesión se puede listar la tabla de perfiles (${filas(perfiles).length} perfiles visibles).`));
    for (const comodin of ["%", "*", "_", ""]) {
      const r = await pedir("/rest/v1/rpc/profile_by_slug", { metodo: "POST", cuerpo: { s: comodin } });
      if (filas(r).length) errores.push(seg(`\`profile_by_slug\` devuelve perfiles con el comodín «${comodin}»: se pueden descubrir usuarios.`));
    }
    const yo = await pedir("/rest/v1/rpc/profile_by_slug", { metodo: "POST", cuerpo: { s: USUARIO } });
    if (!filas(yo).length) avisos.push(seg(`\`profile_by_slug\` no encuentra la colección pública «${USUARIO}» (¿ya no es pública o cambió el nombre?).`));
    else if (Object.keys(filas(yo)[0]).some(k => !["user_id", "slug"].includes(k)))
      errores.push(seg(`\`profile_by_slug\` devuelve más datos de los necesarios: ${Object.keys(filas(yo)[0]).join(", ")}`));
    const miId = filas(yo)[0]?.user_id;

    // The bot's statistics (counts and sizes) are only for the secret key.
    const stats = await pedir("/rest/v1/rpc/bot_estadisticas", { metodo: "POST", cuerpo: {} });
    if (stats.status < 300) errores.push(seg("Sin iniciar sesión se pueden ver las estadísticas del bot (`bot_estadisticas`): quita el permiso a anon y authenticated."));

    // Cards: nothing without the exact name of a public collection, and only that collection.
    const sinNombre = await pedir("/rest/v1/docs?select=user_id&limit=50");
    if (filas(sinNombre).length) errores.push(seg(`Sin iniciar sesión y sin nombre de colección se pueden leer ${filas(sinNombre).length}+ documentos de cartas.`));
    const otro = await pedir("/rest/v1/docs?select=user_id&limit=50", { cab: { "x-tcg-user": "no-existe-auditoria" } });
    if (filas(otro).length) errores.push(seg("Pidiendo una colección que no existe se leen cartas de alguien."));
    if (miId) {
      const mia = await pedir("/rest/v1/docs?select=user_id&limit=1000", { cab: { "x-tcg-user": USUARIO } });
      if (!filas(mia).length) avisos.push(seg(`La colección pública «${USUARIO}» no devuelve ninguna carta.`));
      if (filas(mia).some(d => d.user_id !== miId)) errores.push(seg(`Pidiendo la colección «${USUARIO}» también llegan cartas de otros usuarios.`));
    }

    // Writing without a session must always be refused.
    const insertar = await pedir("/rest/v1/docs", { metodo: "POST",
      cuerpo: { user_id: miId || "00000000-0000-0000-0000-000000000000", coll: "cards", id: "auditoria-prueba", data: {} } });
    if (insertar.status < 300) errores.push(seg("¡Sin iniciar sesión se pueden añadir cartas a una colección! Borra la carta de prueba «auditoria-prueba» que ha creado la auditoría."));
    if (miId) {
      const cambiar = await pedir(`/rest/v1/profiles?user_id=eq.${miId}`, { metodo: "PATCH", cuerpo: { public: true } });
      if (filas(cambiar).length) errores.push(seg("¡Sin iniciar sesión se puede modificar un perfil! (la prueba no cambió nada: puso «público» en un perfil que ya lo era)."));
    }
    const subir = await fetch(`${SB}/storage/v1/object/img/auditoria-prueba.txt`, { method: "POST",
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "text/plain" }, body: "prueba" });
    if (subir.status < 300) errores.push(seg("¡Sin iniciar sesión se pueden subir archivos a la carpeta de imágenes! Borra «auditoria-prueba.txt» del bucket img."));

    // What each user paid, their sealed products and their photo (supabase/cartuka.sql), and their wish list
    // (supabase/deseos.sql). Only the photo of a
    // public collection asked for by its exact name can be read without a session.
    const faltan = [];
    const sqlDe = t => t === "deseos" ? "supabase/deseos.sql" : "supabase/cartuka.sql";
    for (const t of ["compras", "sellados", "avatares", "deseos"]) {
      const r = await pedir(`/rest/v1/${t}?select=user_id&limit=50`, { cab: t === "avatares" ? {} : { "x-tcg-user": USUARIO } });
      if (r.status === 404) { faltan.push(t); continue; }
      if (filas(r).length) errores.push(seg(`Sin iniciar sesión se puede leer la tabla \`${t}\` (${filas(r).length}+ filas).`));
      else if (t !== "avatares" && r.status < 300) avisos.push(seg(`La tabla \`${t}\` deja intentar leer sin sesión (no se ve nada, pero no debería). Vuelve a ejecutar \`${sqlDe(t)}\`.`));
      // A made-up user: nothing would be saved even if the rules were broken, but it must be refused by permissions (401/403)
      const w = await pedir(`/rest/v1/${t}`, { metodo: "POST", cuerpo: { user_id: "00000000-0000-0000-0000-000000000000",
        ...(t === "compras" ? { card_id: "auditoria-prueba", paid: 1 } : t === "sellados" ? { producto: 1, qty: 1 }
          : t === "deseos" ? { id: "auditoria|1", data: { name: "x", setId: "auditoria", number: "1", lang: "Español", game: "pk" } } : { foto: "data:image/jpeg;base64,AAAA" }) } });
      if (![401, 403].includes(w.status)) errores.push(seg(`Sin iniciar sesión la tabla \`${t}\` no rechaza que se escriba en ella (responde ${w.status}).`));
    }
    if (faltan.length) avisos.push(seg(`Faltan tablas en Supabase (${faltan.join(", ")}): ejecuta ${[...new Set(faltan.map(sqlDe))].map(f => `\`${f}\``).join(" y ")}. Mientras tanto no se guarda en la cuenta lo que va en esas tablas.`));
    if (miId) {
      const foto = await pedir("/rest/v1/avatares?select=user_id", { cab: { "x-tcg-user": USUARIO } });
      if (filas(foto).some(f => f.user_id !== miId)) errores.push(seg(`Pidiendo la colección «${USUARIO}» también llegan fotos de otros usuarios.`));
    }

    // «Eliminar cuenta» must refuse whoever has no session (supabase/functions/borrar-cuenta). It never gets to delete anything here.
    const borrar = await pedir("/functions/v1/borrar-cuenta", { metodo: "POST", cuerpo: { password: "auditoria-prueba" } });
    if (borrar.status === 404) avisos.push(seg("Falta publicar la función `borrar-cuenta` en Supabase: el botón «Eliminar cuenta» no funciona."));
    else if (borrar.status < 300) errores.push(seg("¡La función `borrar-cuenta` acepta peticiones sin iniciar sesión!"));
    else if (borrar.status !== 401) avisos.push(seg(`La función «Eliminar cuenta» no responde como debe (${borrar.status}).`));

    // Sign-up must require confirming the email.
    const ajustes = await (await fetch(`${SB}/auth/v1/settings`, { headers: { apikey: KEY } })).json();
    if (ajustes.mailer_autoconfirm) avisos.push(seg("La confirmación por email está desactivada: alguien podría registrarse con el email de otra persona."));

    // HTTPS on every page: the http:// address must send to https://, and no page may load anything over http://.
    const host = new URL(BASE).host;
    const plano = await fetch(`http://${host}/`, { redirect: "manual" }).catch(() => null);
    const destino = plano?.headers.get("location") || "";
    if (!plano) avisos.push(seg(`No se pudo comprobar la dirección http://${host}/`));
    else if (!(plano.status >= 300 && plano.status < 400 && destino.startsWith("https://")))
      errores.push(seg(`http://${host}/ no redirige a https:// (responde ${plano.status}${destino ? ` hacia ${destino}` : ""}). Activa «Always Use HTTPS» en Cloudflare → ${host} → SSL/TLS → Edge Certificates.`));
    if (inseguras.size) errores.push(seg(`La web carga cosas sin cifrar (http://): ${[...inseguras].slice(0, 3).join(", ")}`));

    // No secret keys anywhere in the repository (code, scripts, SQL, history of the checkout).
    try {
      const hallado = execFileSync("git", ["grep", "-nIE",
        String.raw`github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}|sb_secret_[A-Za-z0-9_-]{10,}|[0-9]{8,10}:AA[A-Za-z0-9_-]{30,}|"role"\s*:\s*"service_role"`,
        "--", ".", ":!vendor"], { encoding: "utf8" });
      errores.push(seg(`Hay una clave secreta en el repositorio (cámbiala ya y quítala del código): ${hallado.split("\n")[0].split(":").slice(0, 2).join(":")}`));
    } catch (e) { if (e.status !== 1) throw e; }   // git grep: 1 = nothing found

    // The «juegos» site: its `games` table is private (each account only its own games, nothing without a session).
    const antesJuegos = errores.length;
    const juegos = await pedir("/rest/v1/games?select=id&limit=50");
    if (filas(juegos).length) errores.push(seg(`Sin iniciar sesión se pueden leer ${filas(juegos).length}+ juegos de la tabla \`games\` (web de juegos).`));
    const juegoNuevo = await pedir("/rest/v1/games", { metodo: "POST",
      cuerpo: { user_id: miId || "00000000-0000-0000-0000-000000000000", title: "auditoria-prueba" } });
    if (juegoNuevo.status < 300) errores.push(seg("¡Sin iniciar sesión se pueden añadir juegos! Borra el juego «auditoria-prueba» de la tabla `games`."));
    // Changing or deleting a game that does not exist: harmless, but it must be refused outright.
    const ninguno = "/rest/v1/games?id=eq.00000000-0000-0000-0000-000000000000";
    const juegoCambio = await pedir(ninguno, { metodo: "PATCH", cuerpo: { notes: "auditoria" } });
    const juegoBorrar = await pedir(ninguno, { metodo: "DELETE" });
    // juegos.sql takes every permission on `games` away from anonymous visitors. If one answers OK, the rules
    // still hide other people's games, but that permission should not be there.
    const permisos = [["leer", juegos], ["cambiar", juegoCambio], ["borrar", juegoBorrar]].filter(([, r]) => r.status < 300).map(([n]) => n);
    if (permisos.length && !filas(juegos).length) avisos.push(seg(`La tabla \`games\` deja intentar ${permisos.join(", ")} sin sesión (no se ve ni cambia nada, pero no debería). Vuelve a ejecutar \`supabase/juegos.sql\` del repositorio de juegos en Supabase → SQL Editor.`));
    // Its published files: public key only, no secret keys; and its address goes to https://.
    try {
      const cfgJ = {}; vm.createContext(cfgJ);
      vm.runInContext((await (await fetch(JUEGOS.web + "config.js")).text()).replace("window.MC_CONFIG", "this.c"), cfgJ);
      const kJ = cfgJ.c?.key || "";
      if (!/^sb_publishable_/.test(kJ) && !/"role":"anon"/.test(Buffer.from(kJ.split(".")[1] || "", "base64").toString()))
        errores.push(seg("La clave de `config.js` de la web de juegos no es la pública. ¡Cámbiala ya y regenera la secreta en Supabase!"));
    } catch (e) { avisos.push(seg(`No se pudo leer el config.js de la web de juegos: ${e.message.split("\n")[0]}`)); }
    const htmlJ = await (await fetch(JUEGOS.web)).text();
    if (/sb_secret_|service_role/.test(htmlJ)) errores.push(seg("La web de juegos publicada contiene una clave secreta de Supabase. Regenérala en Supabase y quítala del código."));
    const planoJ = await fetch(JUEGOS.web.replace("https://", "http://"), { redirect: "manual" }).catch(() => null);
    if (planoJ && !(planoJ.status >= 300 && planoJ.status < 400 && (planoJ.headers.get("location") || "").startsWith("https://")))
      errores.push(seg(`La web de juegos no redirige de http:// a https://. Activa «Always Use HTTPS» en Cloudflare → tcgtracker.es → SSL/TLS → Edge Certificates.`));
    // Its repository: no secret keys in any file. Once it is private it cannot be read from here, and that is fine.
    const dir = fs.mkdtempSync("/tmp/juegos-");
    let repoJ = true;
    try { execFileSync("git", ["clone", "-q", "--depth", "1", `https://github.com/${JUEGOS.repo}.git`, dir], { stdio: "pipe", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }); }
    catch { repoJ = false; }
    if (repoJ) {
      try {
        const hallado = execFileSync("git", ["-C", dir, "grep", "-nIE",
          String.raw`github_pat_[A-Za-z0-9_]{20,}|ghp_[A-Za-z0-9]{30,}|sb_secret_[A-Za-z0-9_-]{10,}|[0-9]{8,10}:AA[A-Za-z0-9_-]{30,}|"role"\s*:\s*"service_role"`,
          "--", ".", ":!vendor"], { encoding: "utf8" });
        errores.push(seg(`Hay una clave secreta en el repositorio de juegos (cámbiala ya y quítala del código): ${hallado.split("\n")[0].split(":").slice(0, 2).join(":")}`));
      } catch (e) { if (e.status !== 1) throw e; }
    }
    if (errores.length === antesJuegos) ok.push(seg(`Web de juegos: sin sesión no se puede leer, añadir, cambiar ni borrar ningún juego, usa la clave pública, va por HTTPS y no hay claves secretas en la web${repoJ ? " ni en su repositorio" : ""}.`));

    if (errores.length === antes) ok.push(seg("Seguridad: no se pueden leer emails ni listar perfiles, las colecciones solo se ven por su nombre exacto, sin sesión no se puede escribir nada, todo va por HTTPS y no hay claves secretas en la web ni en el repositorio."));

    // Everything up to date: the copy of supabase-js in vendor/ against the latest published version.
    try {
      const local = (fs.readFileSync("vendor/supabase.js", "utf8").match(/supabase-js\/(\d+\.\d+\.\d+)/) || [])[1];
      const ultima = (await (await fetch("https://registry.npmjs.org/@supabase/supabase-js/latest")).json()).version;
      if (local && ultima && local !== ultima) avisos.push(`Hay una versión nueva de la librería de Supabase (${ultima}; la web usa ${local}). Pide que se actualice vendor/supabase.js.`);
      else if (local) ok.push(`La librería de Supabase está al día (${local}).`);
    } catch { avisos.push("No se pudo comprobar la versión de la librería de Supabase."); }
  } catch (e) { avisos.push(seg(`No se pudieron hacer las comprobaciones de seguridad: ${e.message.split("\n")[0]}`)); }
}

// Growth (scripts/crecimiento.mjs runs just before): no numbers here, this report is public.
if (process.env.GITHUB_ACTIONS) {
  try {
    const { pasados, fallos } = JSON.parse(fs.readFileSync("crecimiento.json", "utf8"));
    if (pasados.length) avisos.push(`Cerca de los límites gratis: ${pasados.join(", ")}. El detalle, en Telegram con /almacenamiento y /usuarios.`);
    if (fallos.length) avisos.push(`No se pudo revisar el crecimiento de: ${fallos.join(", ")}.`);
    if (!pasados.length && !fallos.length) ok.push("Crecimiento: lejos de los límites gratis de Supabase y GitHub.");
  } catch { avisos.push("No se pudo revisar si la web se acerca a los límites gratis."); }
}

const estado = errores.length ? "❌ Hay errores" : avisos.length ? "⚠️ Todo funciona, con avisos" : "✅ Todo correcto";
const lista = a => a.map(x => `- ${x}`).join("\n");
const md = `## Auditoría semanal — ${new Date().toISOString().slice(0, 10)}\n\n**${estado}** (web revisada: ${BASE})\n\n` +
  (errores.length ? `### Errores\n${lista(errores)}\n\n` : "") +
  (avisos.length ? `### Avisos\n${lista(avisos)}\n\n` : "") +
  (acciones.length ? `### Se puede arreglar desde Telegram\n${lista(acciones.map(a => a.texto))}\n\n` : "") +
  `### Revisado sin problemas\n${lista(ok)}\n`;
// The fixes go at the end as a hidden comment, so /estado in the bot can offer the same buttons,
// and as a Telegram keyboard for the message the workflow sends.
fs.writeFileSync("auditoria.md", md + (acciones.length ? `\n<!-- acciones: ${JSON.stringify(acciones)} -->\n` : ""));
fs.writeFileSync("telegram-botones.json", JSON.stringify(acciones.length
  ? { inline_keyboard: acciones.map(a => [{ text: a.texto, callback_data: `fix:${a.id}` }]) } : {}));
console.log(md);
process.exit(errores.length ? 1 : 0);

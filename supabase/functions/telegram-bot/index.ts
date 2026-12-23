// Bot de Telegram de la auditoría (sin IA): responde a órdenes fijas.
//   /auditoria → lanza ahora la auditoría en GitHub Actions (el informe llega por Telegram en unos minutos)
//   /estado    → envía el último informe y los minutos gastados este mes en GitHub Actions y en Cloudflare
//   /usuarios  → cuántos usuarios tiene la web y cuántos han entrado últimamente
//   /almacenamiento → cuánto ocupan la base de datos, las imágenes y los repositorios de GitHub
//   /copia     → cuándo se hizo la última copia de seguridad, cuánto ocupa y cuántas hay guardadas
//   /ayuda     → lista de órdenes
// Si la auditoría encuentra un fallo con arreglo conocido, el informe trae botones (también en /estado):
//   🔄 Reintentar precios · 📚 Actualizar catálogo · 🔄 Volver a publicar la web · 💾 Hacer una copia ahora
// Al pulsarlos, el bot lanza el arreglo en GitHub Actions (mismo GITHUB_TOKEN que /auditoria).
// Además avisa cuando alguien se registra (lo llama la base de datos: supabase/aviso-registro.sql).
//
// Secretos de la función (Supabase → Edge Functions → Secrets):
//   TELEGRAM_TOKEN    token del bot (de @BotFather)
//   TELEGRAM_CHAT_ID  tu chat: el bot ignora a cualquier otra persona
//   GITHUB_TOKEN      token de GitHub con permiso «Actions: read and write» solo en el repositorio tcg
//                     (si juegos pasa a ser privado, necesitará también permiso sobre ese repositorio para contar sus minutos)
//   CLOUDFLARE_TOKEN  (opcional) token de usuario de Cloudflare con un solo permiso, «Workers Builds Configuration: Read»,
//                     para contar en /estado los minutos de publicación. Sin él, /estado funciona y dice que falta.
// Supabase ya da a la función su propia dirección y clave secreta (no hay que añadirlas): las usa
// /usuarios y /almacenamiento para llamar a bot_estadisticas() (supabase/estadisticas.sql).
// Seguridad: Telegram firma cada llamada con una clave derivada del token del bot (la configura
// el workflow «Configurar bot de Telegram»), así que nadie más puede hacerse pasar por Telegram.

const REPO = "Cami985/tcg";
// Repositorios cuyo tamaño da /almacenamiento (los públicos se leen sin permisos extra).
const REPOS_TAMANO: [string, string][] = [["Cami985/tcg", "Cartas (tcg)"], ["Cami985/juegos", "Juegos"]];
const WORKFLOW = "auditoria.yml";
const TOKEN = Deno.env.get("TELEGRAM_TOKEN") ?? "";
const CHAT = Deno.env.get("TELEGRAM_CHAT_ID") ?? "";
const GH = Deno.env.get("GITHUB_TOKEN") ?? "";
const CF = Deno.env.get("CLOUDFLARE_TOKEN") ?? "";
const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
// Clave secreta del proyecto: la nueva (SUPABASE_SECRET_KEYS) o, si no existe, la antigua service_role.
function claveSecreta(): string {
  try {
    const nuevas = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const primera = Object.values(nuevas)[0];
    if (typeof primera === "string" && primera) return primera;
  } catch { /* sin claves nuevas */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

// Límites del plan gratuito, para dar el porcentaje usado.
const LIMITE_BD = 500 * 1024 ** 2;        // 500 MB de base de datos
const LIMITE_IMAGENES = 1024 ** 3;        // 1 GB de almacenamiento de archivos
const LIMITE_REPO = 1024 ** 3;            // GitHub recomienda repositorios de menos de 1 GB

function tamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
const pct = (usado: number, limite: number) => `${((usado / limite) * 100).toFixed(1)} %`;

async function estadisticas(): Promise<Record<string, number>> {
  const clave = claveSecreta();
  const r = await fetch(`${SB_URL}/rest/v1/rpc/bot_estadisticas`, {
    method: "POST",
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
    body: "{}",
  });
  if (r.status === 404) throw new Error("falta ejecutar supabase/estadisticas.sql en el SQL Editor de Supabase");
  if (!r.ok) throw new Error(`Supabase respondió ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return await r.json();
}

async function usuarios(): Promise<string> {
  const e = await estadisticas();
  return [
    "👥 Usuarios (las dos webs comparten cuentas)",
    `Registrados: ${e.usuarios} (con el email confirmado: ${e.confirmados})`,
    `Han entrado en los últimos 7 días: ${e.activos_7d}`,
    `Han entrado en los últimos 30 días: ${e.activos_30d}`,
    `Nuevos en los últimos 30 días: ${e.nuevos_30d}`,
    "",
    "🃏 Cartas (tcg):",
    `Con nombre de usuario: ${e.perfiles} (colección pública: ${e.publicos})`,
    `Con alguna carta guardada: ${e.con_cartas}`,
    `Cartas guardadas entre todos: ${e.cartas_total} (${e.cartas_distintas} distintas)`,
    "",
    "🎮 Juegos:",
    `Con algún juego guardado: ${e.con_juegos ?? "?"}`,
    `Juegos guardados entre todos: ${e.juegos_total ?? "?"}`,
  ].join("\n");
}

async function almacenamiento(): Promise<string> {
  const e = await estadisticas();
  const lineas = [
    "💾 Almacenamiento",
    "",
    "Supabase (plan gratuito):",
    `• Base de datos: ${tamano(e.bd_bytes)} de 500 MB (${pct(e.bd_bytes, LIMITE_BD)})`,
    `   – cartas, precios e histórico (tcg): ${tamano(e.docs_bytes)}`,
    `   – juegos: ${e.games_bytes === undefined ? "falta actualizar supabase/estadisticas.sql" : tamano(e.games_bytes)}`,
    `   – resto (cuentas, sistema de Supabase…): ${tamano(e.bd_bytes - e.docs_bytes - (e.games_bytes ?? 0))}`,
    `• Imágenes: ${tamano(e.imagenes_bytes)} de 1 GB (${pct(e.imagenes_bytes, LIMITE_IMAGENES)}), ${e.imagenes_archivos} archivos`,
  ];
  lineas.push("", "GitHub (1 GB recomendado por repositorio):");
  for (const [nombre, etiqueta] of REPOS_TAMANO) {
    try {
      const r = await fetch(`https://api.github.com/repos/${nombre}`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "tcg-auditoria-bot", ...(GH ? { Authorization: `Bearer ${GH}` } : {}) },
      });
      if (!r.ok) throw new Error();
      const bytes = ((await r.json()).size ?? 0) * 1024;   // GitHub lo da en KB
      lineas.push(`• ${etiqueta}: ${tamano(bytes)} (${pct(bytes, LIMITE_REPO)})`);
    } catch {
      lineas.push(`• ${etiqueta}: no se pudo consultar`);
    }
  }
  return lineas.join("\n");
}

// Misma clave que calcula el workflow: sha256 del token del bot, en hexadecimal.
async function claveWebhook(): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(TOKEN));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type Respuesta = string | { texto: string; botones?: { id: string; texto: string }[] };

async function telegram(metodo: string, datos: Record<string, unknown>) {
  await fetch(`https://api.telegram.org/bot${TOKEN}/${metodo}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(datos),
  });
}

async function responder(r: Respuesta) {
  const { texto, botones = [] } = typeof r === "string" ? { texto: r } : r;
  await telegram("sendMessage", {
    chat_id: CHAT, text: texto.slice(0, 4000), disable_web_page_preview: true,
    ...(botones.length ? { reply_markup: { inline_keyboard: botones.map((b) => [{ text: b.texto, callback_data: `fix:${b.id}` }]) } } : {}),
  });
}

function github(ruta: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${REPO}${ruta}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "tcg-auditoria-bot",
      ...(GH ? { Authorization: `Bearer ${GH}` } : {}),
      ...(init.headers ?? {}),
    },
  });
}

// Arreglos con solución conocida (los botones de la auditoría). Solo se aceptan estas formas exactas.
async function arreglar(id: string): Promise<string> {
  if (!GH) return "Falta el secreto GITHUB_TOKEN en Supabase: no puedo lanzar el arreglo.";
  const lanzar = (archivo: string, inputs?: Record<string, string>) =>
    github(`/actions/workflows/${archivo}/dispatches`, { method: "POST", body: JSON.stringify({ ref: "main", ...(inputs ? { inputs } : {}) }) });
  let r: Response, hecho: string;
  if (id === "precios") {
    r = await lanzar("precios.yml", { mode: "full" });
    hecho = "🔄 Reintentando la actualización de precios (tarda unos minutos).";
  } else if (id === "catalogo") {
    r = await lanzar("catalogo.yml");
    hecho = "📚 Actualizando el catálogo (tarda unos minutos).";
  } else if (id === "copia") {
    r = await lanzar("copia.yml");
    hecho = "💾 Haciendo una copia de seguridad (tarda un par de minutos).";
  } else if (/^publicar:\d{1,20}$/.test(id)) {
    r = await github(`/actions/runs/${id.split(":")[1]}/rerun-failed-jobs`, { method: "POST" });
    hecho = "🔄 Volviendo a publicar la web (tarda uno o dos minutos).";
  } else {
    return "No conozco ese arreglo.";
  }
  if (r.status === 201 || r.status === 204) return `${hecho}\nCuando termine, escribe /auditoria para comprobar que ya está bien.`;
  return `No se pudo lanzar el arreglo (GitHub respondió ${r.status}). Revisa que GITHUB_TOKEN tenga permiso «Actions: read and write» en el repositorio tcg.`;
}

const fechaMadrid = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" });

// Copias de seguridad (workflow copia.yml): la última ejecución y las copias guardadas (artifacts de 30 días).
async function copias(): Promise<Respuesta> {
  if (!GH) return "Falta el secreto GITHUB_TOKEN en Supabase: no puedo consultar las copias.";
  const runs = (await (await github("/actions/workflows/copia.yml/runs?per_page=10")).json())?.workflow_runs ?? [];
  const hechas = runs.filter((r: { status: string; conclusion: string }) => r.status === "completed" && r.conclusion !== "cancelled");
  const enCurso = runs.find((r: { status: string }) => r.status !== "completed");
  const arts = ((await (await github("/actions/artifacts?per_page=100")).json())?.artifacts ?? [])
    .filter((a: { name: string; expired: boolean }) => a.name.startsWith("copia-") && !a.expired)
    .sort((a: { created_at: string }, b: { created_at: string }) => b.created_at.localeCompare(a.created_at));
  const lineas = ["💾 Copias de seguridad", ""];
  const ultima = hechas[0];
  if (!ultima) lineas.push("Todavía no se ha hecho ninguna copia.");
  else if (ultima.conclusion === "success") lineas.push(`✅ Última copia: ${fechaMadrid(ultima.updated_at)}`);
  else lineas.push(`❌ La última copia falló (${fechaMadrid(ultima.updated_at)})`, ultima.html_url);
  if (enCurso) lineas.push("⏳ Ahora mismo se está haciendo una copia.");
  if (arts.length) {
    const total = arts.reduce((n: number, a: { size_in_bytes: number }) => n + a.size_in_bytes, 0);
    lineas.push(
      `Tamaño de la última guardada: ${tamano(arts[0].size_in_bytes)}`,
      `Copias guardadas: ${arts.length} (${tamano(total)} en total)`,
      `La más antigua: ${fechaMadrid(arts[arts.length - 1].created_at)}`,
      "", "Se hace una cada noche y cada copia se guarda 30 días.",
      "Para descargarlas: GitHub → Actions → «Copia de seguridad» → una ejecución → Artifacts.");
  } else if (ultima) lineas.push("No hay ninguna copia guardada.");
  const fallo = !ultima || ultima.conclusion !== "success";
  return { texto: lineas.join("\n"), botones: fallo && !enCurso ? [{ id: "copia", texto: "💾 Hacer una copia ahora" }] : [] };
}

async function lanzarAuditoria(): Promise<string> {
  if (!GH) return "Falta el secreto GITHUB_TOKEN en Supabase: no puedo lanzar la auditoría.";
  const r = await github(`/actions/workflows/${WORKFLOW}/dispatches`, {
    method: "POST",
    body: JSON.stringify({ ref: "main" }),
  });
  if (r.status === 204) return "🔎 Auditoría lanzada. En 2-3 minutos te llega el informe por aquí.";
  return `No se pudo lanzar la auditoría (GitHub respondió ${r.status}). Revisa que GITHUB_TOKEN tenga permiso «Actions: read and write» en el repositorio tcg.`;
}

// Minutos de GitHub Actions del mes: 2.000 gratis para todos los repositorios privados juntos.
// GitHub no descuenta nada mientras un repositorio es público, así que se calcula con la duración de cada
// ejecución, redondeada al minuto como hace GitHub (cada tarea de estas webs tiene un solo trabajo).
const LIMITE_MINUTOS = 2000;
const miles = (x: number) => String(x).replace(/\B(?=(\d{3})+$)/g, ".");

type Ejecucion = { path: string; status: string; run_started_at: string; updated_at: string; repository?: { private?: boolean } };

async function minutosRepo(repo: string, ahora: Date): Promise<{ minutos: number; privado: boolean }> {
  const mes = ahora.toISOString().slice(0, 7);
  const pedir = async (rango: string, pagina: number) => {
    const r = await fetch(`https://api.github.com/repos/${repo}/actions/runs?created=${rango}&per_page=100&page=${pagina}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "tcg-auditoria-bot", ...(GH ? { Authorization: `Bearer ${GH}` } : {}) },
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
    return await r.json() as { total_count: number; workflow_runs: Ejecucion[] };
  };
  // GitHub da como mucho 1.000 ejecuciones por búsqueda: se pide el mes en tramos de 5 días.
  const tramos: string[] = [];
  for (let dia = 1; dia <= ahora.getUTCDate(); dia += 5) {
    const d = (n: number) => `${mes}-${String(n).padStart(2, "0")}`;
    tramos.push(`${d(dia)}..${dia >= 26 ? `${mes}-31` : d(dia + 4)}`);
  }
  const ejecuciones = (await Promise.all(tramos.map(async (rango) => {
    const primera = await pedir(rango, 1);
    const paginas = Math.min(10, Math.ceil(primera.total_count / 100));
    const resto = await Promise.all(Array.from({ length: Math.max(0, paginas - 1) }, (_, i) => pedir(rango, i + 2)));
    return [primera, ...resto].flatMap((p) => p.workflow_runs);
  }))).flat();
  let minutos = 0;
  for (const e of ejecuciones) {
    // «dynamic/…» son tareas propias de GitHub (Pages y Dependabot), no las de estas webs.
    if (e.status !== "completed" || e.path.startsWith("dynamic/")) continue;
    minutos += Math.max(1, Math.ceil((Date.parse(e.updated_at) - Date.parse(e.run_started_at)) / 60000));
  }
  return { minutos, privado: ejecuciones[0]?.repository?.private ?? false };
}

async function minutosActions(): Promise<string> {
  const ahora = new Date();
  const partes = await Promise.all(REPOS_TAMANO.map(async ([repo, etiqueta]) => {
    try { return { etiqueta, ...(await minutosRepo(repo, ahora)) }; } catch { return { etiqueta, minutos: null, privado: false }; }
  }));
  const leidos = partes.filter((p) => p.minutos !== null);
  if (!leidos.length) return "⏱ Minutos de GitHub: no se pudieron consultar.";
  const total = leidos.reduce((t, p) => t + (p.minutos ?? 0), 0);
  const faltan = leidos.length < partes.length;
  const lineas = [
    "⏱ Minutos de GitHub este mes (estimación)",
    `${faltan ? "Al menos " : ""}${miles(total)} de ${miles(LIMITE_MINUTOS)} (${pct(total, LIMITE_MINUTOS)})`,
    total <= LIMITE_MINUTOS ? `Quedan: ${faltan ? "como mucho " : ""}${miles(LIMITE_MINUTOS - total)}` : `⚠️ Pasado del límite por ${miles(total - LIMITE_MINUTOS)}`,
    ...partes.map((p) => `• ${p.etiqueta}: ${p.minutos === null ? "no se pudo consultar" : miles(p.minutos)}`),
  ];
  const publicos = leidos.filter((p) => !p.privado);
  if (publicos.length === partes.length) lineas.push("Ahora los repositorios son públicos y GitHub no descuenta nada: es lo que gastarían si fueran privados.");
  else if (publicos.length) lineas.push(`GitHub no descuenta los de ${publicos.map((p) => p.etiqueta).join(" ni ")}: es público.`);
  return lineas.join("\n");
}

// Minutos de publicación de Cloudflare (Workers Builds): 3.000 gratis al mes entre las dos webs.
// Cloudflare no da el total gastado, solo si se ha llegado al límite: se suma lo que ha durado cada publicación.
const LIMITE_MINUTOS_CF = 3000;
// Identificadores, no claves: la cuenta y la etiqueta fija de cada web (cambia si se borra y se vuelve a crear).
const CF_CUENTA = "b3046a8139f643b797f63a44b0de1c06";
const CF_WEBS: [string, string][] = [["bfd0a1e4b613419e92925c3020dc8ce0", "Cartas (tcg)"], ["5a5a3c5e7c0f450a8632f483f7d7cc66", "Juegos"]];

type Publicacion = { created_on: string; initializing_on: string | null; stopped_on: string | null };

async function cloudflare(ruta: string) {
  const r = await fetch(`https://api.cloudflare.com/client/v4/accounts/${CF_CUENTA}/builds${ruta}`, {
    headers: { Authorization: `Bearer ${CF}` },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`Cloudflare respondió ${r.status}`);
  return await r.json();
}

async function segundosWeb(etiquetaCf: string, inicioMes: number): Promise<number> {
  let segundos = 0;
  for (let pagina = 1; pagina <= 20; pagina++) {
    const datos = await cloudflare(`/workers/${etiquetaCf}/builds?per_page=50&page=${pagina}`);
    const lista: Publicacion[] = datos.result ?? [];
    for (const b of lista) {
      if (Date.parse(b.created_on) < inicioMes || !b.initializing_on || !b.stopped_on) continue;
      segundos += Math.max(0, Date.parse(b.stopped_on) - Date.parse(b.initializing_on)) / 1000;
    }
    // Vienen de la más nueva a la más antigua: al llegar al mes anterior, se para.
    if (!lista.length || pagina >= (datos.result_info?.total_pages ?? 1) || Date.parse(lista[lista.length - 1].created_on) < inicioMes) break;
  }
  return segundos;
}

async function minutosCloudflare(): Promise<string> {
  if (!CF) return "☁️ Minutos de Cloudflare: falta el secreto CLOUDFLARE_TOKEN en Supabase.";
  const ahora = new Date();
  const inicioMes = Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth(), 1);
  const [webs, limite] = await Promise.all([
    Promise.all(CF_WEBS.map(async ([id, etiqueta]) => {
      try { return { etiqueta, segundos: await segundosWeb(id, inicioMes) as number | null }; } catch { return { etiqueta, segundos: null }; }
    })),
    cloudflare("/account/limits").catch(() => null),
  ]);
  const leidas = webs.filter((w) => w.segundos !== null);
  if (!leidas.length) return "☁️ Minutos de Cloudflare: no se pudieron consultar. Revisa que CLOUDFLARE_TOKEN siga siendo válido.";
  const total = Math.ceil(leidas.reduce((t, w) => t + (w.segundos ?? 0), 0) / 60);
  const faltan = leidas.length < webs.length;
  return [
    "☁️ Minutos de publicar en Cloudflare este mes (estimación)",
    `${faltan ? "Al menos " : ""}${miles(total)} de ${miles(LIMITE_MINUTOS_CF)} (${pct(total, LIMITE_MINUTOS_CF)})`,
    limite?.result?.has_reached_build_minutes_limit === true
      ? "⚠️ Cloudflare dice que se ha llegado al límite: no publicará cambios hasta el mes que viene."
      : `Quedan: ${faltan ? "como mucho " : ""}${miles(Math.max(0, LIMITE_MINUTOS_CF - total))}`,
    ...webs.map((w) => `• ${w.etiqueta}: ${w.segundos === null ? "no se pudo consultar" : (w.segundos / 60).toFixed(1).replace(".", ",")}`),
  ].join("\n");
}

// /estado: el último informe y, encima, los minutos del mes. Si falla una parte, se envía la otra.
async function estado(): Promise<Respuesta> {
  const [informe, github, publicar] = await Promise.all([
    ultimoInforme().catch((): Respuesta => "No se pudo leer el último informe."),
    minutosActions().catch(() => "⏱ Minutos de GitHub: no se pudieron consultar."),
    minutosCloudflare().catch(() => "☁️ Minutos de Cloudflare: no se pudieron consultar."),
  ]);
  const { texto, botones } = typeof informe === "string" ? { texto: informe, botones: [] } : informe;
  // Los minutos van primero: si el mensaje pasa de 4.000 caracteres, responder() corta por el final.
  return { texto: `${github}\n\n${publicar}\n\n${texto}`, botones };
}

async function ultimoInforme(): Promise<Respuesta> {
  const issues = await (await github("/issues?state=open&labels=informe-auditoria&per_page=1")).json();
  const num = Array.isArray(issues) && issues[0]?.number;
  if (!num) return "Todavía no hay ningún informe.";
  // Los comentarios salen del más antiguo al más nuevo: pide la última página.
  const total = issues[0].comments ?? 0;
  if (!total) return "Todavía no hay ningún informe.";
  // Only comments posted by the audit workflow (GITHUB_TOKEN => github-actions[bot]); ignore anyone else's.
  // Walk pages from the newest (last) one backwards until one of them has a matching comment.
  const ultimaPagina = Math.ceil(total / 100);
  let c: any = null;
  for (let pagina = ultimaPagina; pagina >= 1 && pagina > ultimaPagina - 5 && !c; pagina--) {
    const comentarios = await (await github(`/issues/${num}/comments?per_page=100&page=${pagina}`)).json();
    if (!Array.isArray(comentarios)) break;
    c = [...comentarios].reverse().find((x: any) => x?.user?.login === "github-actions[bot]") ?? null;
  }
  if (!c) return "Todavía no hay ningún informe.";
  const cuerpo = String(c.body);
  // Arreglos que la auditoría dejó al final del informe, en un comentario oculto.
  let botones: { id: string; texto: string }[] = [];
  const marca = cuerpo.match(/<!-- acciones: (.*) -->/);
  if (marca) try { botones = JSON.parse(marca[1]); } catch { /* sin botones */ }
  const texto = cuerpo.replace(/<!--[\s\S]*?-->/g, "").replace(/\*\*/g, "").replace(/`/g, "").replace(/^#+ /gm, "").trim();
  return { texto: `${texto.slice(0, 3500)}\n\nInforme completo: ${c.html_url}`, botones };
}

// Pista del email sin mostrarlo entero: carles@gmail.com → c***@g***.com
function pistaEmail(email: string): string {
  const [nombre, dominio = ""] = email.split("@");
  const partes = dominio.split(".");
  const ext = partes.length > 1 ? partes.pop() : "";
  return `${nombre.slice(0, 1)}***@${(partes.join(".") || "").slice(0, 1)}***${ext ? "." + ext : ""}`;
}

// Aviso de registro. Solo llega el identificador de la cuenta: se comprueba con Supabase que existe
// y que se ha creado hace menos de 10 minutos, así nadie puede inventarse avisos.
async function avisoRegistro(userId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) return;
  const clave = claveSecreta();
  const r = await fetch(`${SB_URL}/auth/v1/admin/users/${userId}`, {
    headers: { apikey: clave, Authorization: `Bearer ${clave}` },
  });
  if (!r.ok) return;
  const u = await r.json();
  const creado = new Date(u.created_at ?? 0);
  if (Date.now() - creado.getTime() > 10 * 60 * 1000) return;
  // Only one notice per account: anyone can call this endpoint, so a repeated call must not spam the chat.
  // The mark lives in app_metadata, which only the secret key can change (users cannot edit it).
  if (u.app_metadata?.aviso_registro) return;
  const marca = await fetch(`${SB_URL}/auth/v1/admin/users/${userId}`, {
    method: "PUT",
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
    body: JSON.stringify({ app_metadata: { aviso_registro: true } }),
  });
  if (!marca.ok) return;
  let total = "";
  try { total = `\nUsuarios registrados en total: ${(await estadisticas()).usuarios}`; } catch { /* sin total */ }
  const fecha = creado.toLocaleString("es-ES", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" });
  await responder(`👤 Nuevo usuario registrado\nEmail: ${pistaEmail(String(u.email ?? "?"))}\nFecha: ${fecha}` +
    `\nTiene que confirmar su email antes de poder entrar.${total}`);
}

const AYUDA = "Órdenes:\n/auditoria – lanza la auditoría ahora\n/estado – último informe y minutos gastados (GitHub y Cloudflare)\n" +
  "/usuarios – usuarios de la web\n/almacenamiento – espacio ocupado en Supabase y GitHub\n" +
  "/copia – última copia de seguridad\n/ayuda – esta lista";

Deno.serve(async (req) => {
  // Solo Telegram, con la clave correcta, y solo mensajes de tu chat.
  if (req.method !== "POST" || !TOKEN || !CHAT) return new Response("no", { status: 404 });
  const peticion = await req.json().catch(() => ({}));
  // Aviso de la base de datos (no viene de Telegram): se verifica dentro de avisoRegistro.
  if (peticion?.tipo === "nuevo_usuario") {
    try { await avisoRegistro(String(peticion.user_id ?? "")); } catch { /* sin aviso */ }
    return new Response("ok");
  }
  if (req.headers.get("x-telegram-bot-api-secret-token") !== await claveWebhook()) {
    return new Response("no", { status: 401 });
  }
  // Botón pulsado (solo los de tu chat).
  const boton = peticion.callback_query;
  if (boton) {
    if (String(boton.message?.chat?.id) !== CHAT || String(boton.from?.id) !== CHAT) return new Response("ok");
    const datos = String(boton.data ?? "");
    await telegram("answerCallbackQuery", { callback_query_id: boton.id, text: "Recibido" });
    try {
      await responder(datos.startsWith("fix:") ? await arreglar(datos.slice(4)) : "No conozco ese botón.");
    } catch (e) {
      await responder(`Algo ha fallado: ${e instanceof Error ? e.message : e}`);
    }
    return new Response("ok");
  }

  const msg = peticion.message;
  if (!msg || String(msg.chat?.id) !== CHAT) return new Response("ok"); // otra persona: se ignora en silencio

  const orden = String(msg.text ?? "").trim().split(/[\s@]/)[0].toLowerCase();
  try {
    if (orden === "/auditoria") await responder(await lanzarAuditoria());
    else if (orden === "/estado") await responder(await estado());
    else if (orden === "/usuarios") await responder(await usuarios());
    else if (orden === "/almacenamiento") await responder(await almacenamiento());
    else if (orden === "/copia") await responder(await copias());
    else await responder(AYUDA);
  } catch (e) {
    await responder(`Algo ha fallado: ${e instanceof Error ? e.message : e}`);
  }
  return new Response("ok");
});

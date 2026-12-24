// Growth check (run daily by .github/workflows/auditoria.yml, no AI involved): tells the owner by Telegram, once per level,
// when the site gets close to the limits of the free plans (Supabase, GitHub) or to the time limit of «Precios».
// Usage: node scripts/crecimiento.mjs [--simular]   --simular sends nothing and saves nothing.
// The repository is public, so its logs and labels never carry the real numbers: those only go to Telegram.
// What has already been sent is kept in repository labels («aviso-…»): deleting one makes that warning be sent again.
// The result for the audit report (also without numbers) is left in crecimiento.json.
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const REPO = process.env.GITHUB_REPOSITORY || "Cami985/tcg";
const REPOS = [REPO, "Cami985/juegos"];
const MB = 1024 ** 2;

// Levels at which it warns (each one once; the minutes, once a month).
export const NIVELES = {
  usuarios: [200, 400],
  base: [250 * MB, 400 * MB],        // 500 MB
  imagenes: [512 * MB, 820 * MB],    // 1 GB
  minutos: [1500, 1900],             // 2,000 a month
  copias: [400 * MB, 480 * MB],      // 500 MB of Actions storage
  precios: [20, 26],                 // the task is cut at 28 minutes (precios.yml)
};

export const nivel = (id, valor) => NIVELES[id].filter(n => valor >= n).length;

// The label keeps «<period> <level>»; a new period (month) starts from zero.
export function toca(guardado, periodo, n) {
  const [p, antes] = (guardado || "").split(" ");
  return n > (p === periodo ? Number(antes) || 0 : 0);
}

// Minutes as GitHub counts them: each run rounded up. «dynamic/…» are GitHub's own tasks.
export const minutosDe = runs => runs
  .filter(r => r.status === "completed" && !r.path.startsWith("dynamic/"))
  .reduce((t, r) => t + Math.max(1, Math.ceil((Date.parse(r.updated_at) - Date.parse(r.run_started_at)) / 60000)), 0);

// GitHub returns at most 1,000 runs per search: the month is asked for in stretches of 5 days.
export function tramos(ahora) {
  const mes = ahora.toISOString().slice(0, 7), dia = n => `${mes}-${String(n).padStart(2, "0")}`;
  const ultimo = new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() + 1, 0)).getUTCDate(), r = [];
  for (let d = 1; d <= ahora.getUTCDate(); d += 5) r.push(`${dia(d)}..${dia(Math.min(d + 4, ultimo))}`);
  return r;
}

async function gh(ruta, metodo = "GET", cuerpo) {
  const r = await fetch(`https://api.github.com/repos/${ruta}`, {
    method: metodo, signal: AbortSignal.timeout(20000), body: cuerpo && JSON.stringify(cuerpo),
    headers: { Accept: "application/vnd.github+json", "User-Agent": "tcg-auditoria",
      ...(process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}) },
  });
  if (r.status === 404 && metodo === "GET") return null;
  if (!r.ok) throw new Error(`GitHub respondió ${r.status}`);
  return r.json();
}

async function paginas(ruta, campo) {
  const todo = [];
  for (let p = 1; p <= 10; p++) {
    const j = await gh(`${ruta}${ruta.includes("?") ? "&" : "?"}per_page=100&page=${p}`);
    if (!j) throw new Error("GitHub respondió 404");
    todo.push(...j[campo]);
    if (j[campo].length < 100) break;
  }
  return todo;
}

async function supabase() {
  const clave = process.env.SUPABASE_SECRET_KEY;
  if (!clave) throw new Error("falta SUPABASE_SECRET_KEY");
  const r = await fetch(`${process.env.SUPABASE_URL}/rest/v1/rpc/bot_estadisticas`, {
    method: "POST", body: "{}", signal: AbortSignal.timeout(20000),
    headers: { apikey: clave, Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
  });
  if (!r.ok) throw new Error(`Supabase respondió ${r.status}`);
  return r.json();
}

async function minutosMes(ahora) {
  let total = 0, privados = 0, leidos = 0;
  for (const repo of REPOS) {
    try {
      const runs = [];
      for (const t of tramos(ahora)) runs.push(...await paginas(`${repo}/actions/runs?created=${t}`, "workflow_runs"));
      total += minutosDe(runs); leidos++;
      if (runs[0]?.repository?.private) privados++;
    } catch (e) { if (repo === REPO) throw e; }   // once private, «juegos» cannot be read from here
  }
  return { total, privados, leidos };
}

// Longest «Precios» of the last week. The run time includes waiting in the queue, so long ones are checked in their job.
async function minutosPrecios(ahora) {
  const desde = new Date(ahora - 7 * 864e5).toISOString().slice(0, 10);
  const runs = await paginas(`${REPO}/actions/workflows/precios.yml/runs?branch=main&status=completed&created=>=${desde}`, "workflow_runs");
  const min = (a, b) => (Date.parse(b) - Date.parse(a)) / 60000;
  let max = 0;
  for (const r of runs) {
    let m = min(r.run_started_at, r.updated_at);
    if (m >= NIVELES.precios[0]) {
      const { jobs } = await gh(`${REPO}/actions/runs/${r.id}/jobs`);
      m = Math.max(0, ...jobs.filter(j => j.started_at && j.completed_at).map(j => min(j.started_at, j.completed_at)));
    }
    max = Math.max(max, m);
  }
  return max;
}

async function telegram(texto) {
  const { TELEGRAM_TOKEN: t, TELEGRAM_CHAT_ID: chat } = process.env;
  if (!t || !chat) throw new Error("faltan los secretos de Telegram");
  let r;
  // The address carries the token: an error must never show it.
  try {
    r = await fetch(`https://api.telegram.org/bot${t}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ chat_id: chat, text: texto }),
    });
  } catch { throw new Error("no se pudo conectar con Telegram"); }
  if (!r.ok) throw new Error(`Telegram respondió ${r.status}`);
}

async function main() {
  const simular = process.argv.includes("--simular"), ahora = new Date();
  const fallos = [], pasados = [];
  const PRO = "Es el momento de pasar a Supabase Pro (de pago). Díselo a Claude y lo preparáis; el pago lo decides tú.";
  const mb = b => `${Math.round(b / MB)} MB`;

  async function mirar(id, nombre, valor, texto, periodo = "siempre") {
    const n = nivel(id, valor);
    console.log(`${nombre}: ${n ? `por encima del aviso ${n}` : "lejos del límite"}`);
    if (!n) return;
    pasados.push(nombre);
    if (simular) return;
    const etiqueta = `aviso-${id}`, ya = await gh(`${REPO}/labels/${etiqueta}`);
    if (!toca(ya?.description, periodo, n)) return;
    await telegram(`📈 Cartuka crece\n\n${texto}`);
    const description = `${periodo} ${n}`;
    if (ya) await gh(`${REPO}/labels/${etiqueta}`, "PATCH", { description });
    else await gh(`${REPO}/labels`, "POST", { name: etiqueta, description, color: "fbca04" });
    console.log("  aviso enviado");
  }
  // One check failing must not stop the others.
  const probar = async (nombre, f) => {
    try { await f(); } catch (e) { fallos.push(`${nombre} (${e.message})`); console.log(`${nombre}: no se pudo revisar (${e.message})`); }
  };

  let e;
  await probar("Supabase", async () => { e = await supabase(); });
  if (e) {
    await probar("usuarios", () => mirar("usuarios", "Usuarios", e.confirmados,
      `Ya hay ${e.confirmados} usuarios con el email confirmado.\n${PRO}`));
    await probar("base de datos", () => mirar("base", "Base de datos", e.bd_bytes,
      `La base de datos ocupa ${mb(e.bd_bytes)} de los 500 MB gratis.\n${PRO}`));
    await probar("imágenes", () => mirar("imagenes", "Imágenes", e.imagenes_bytes,
      `Las imágenes ocupan ${mb(e.imagenes_bytes)} de los 1.024 MB gratis.\n${PRO}`));
  }
  await probar("minutos de GitHub", async () => {
    const m = await minutosMes(ahora);
    await mirar("minutos", "Minutos de GitHub", m.total,
      `Las tareas automáticas llevan unos ${m.total} minutos de GitHub este mes, de 2.000 gratis (estimación${m.leidos < REPOS.length ? ", sin contar la web de juegos" : ""}).\n` +
      (m.privados ? "Si se acaban, los precios y las copias de seguridad se paran hasta el mes que viene. Díselo a Claude para gastar menos o ampliar el plan."
        : "Ahora no pasa nada: los repositorios son públicos y GitHub no descuenta minutos. Conviene gastar menos antes de hacerlos privados."),
      ahora.toISOString().slice(0, 7));
  });
  await probar("espacio de GitHub", async () => {
    const b = (await paginas(`${REPO}/actions/artifacts`, "artifacts")).filter(a => !a.expired).reduce((t, a) => t + a.size_in_bytes, 0);
    await mirar("copias", "Espacio de GitHub", b,
      `Las copias de seguridad guardadas en GitHub ocupan ${mb(b)}. Con el repositorio privado, el límite gratis es de 500 MB.\nDíselo a Claude: se arregla guardando menos días de copias.`);
  });
  await probar("duración de Precios", async () => {
    const m = await minutosPrecios(ahora);
    await mirar("precios", "Duración de Precios", m,
      `La tarea de precios ha llegado a tardar ${Math.round(m)} minutos, y se corta a los 28.\nDíselo a Claude antes de que algunas cartas se queden sin actualizar.`);
  });
  fs.writeFileSync("crecimiento.json", JSON.stringify({ pasados, fallos }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

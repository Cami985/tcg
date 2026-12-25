// «Eliminar cuenta» de Cartuka: borra la cuenta de quien la pide, y solo esa.
//
// La llama la web (index.html) con la sesión de la persona y su contraseña. Aquí se vuelve a comprobar todo:
//   1. la sesión es válida y dice de quién es la cuenta (nunca se acepta un identificador que mande el navegador);
//   2. la contraseña es la de esa misma cuenta (un móvil prestado con la sesión abierta no basta).
// Al borrar la cuenta, la base de datos borra con ella sus filas (ON DELETE CASCADE): perfil, cartas, precios, lo pagado,
// sellados, foto, lista de deseos y los juegos de la otra web, que usa la misma cuenta. Después se borran sus imágenes de la carpeta `img`.
//
// «Verify JWT» va DESACTIVADO: solo entiende las claves antiguas de Supabase. La sesión se comprueba en este código.
// Las claves las pone Supabase solo; no hay ningún secreto que configurar.

const URL_SB = Deno.env.get("SUPABASE_URL") ?? "";
function clave(nuevas: string, antigua: string): string {
  try {
    const primera = Object.values(JSON.parse(Deno.env.get(nuevas) ?? "{}"))[0];
    if (typeof primera === "string" && primera) return primera;
  } catch { /* sin claves nuevas */ }
  return Deno.env.get(antigua) ?? "";
}
const PUBLICA = clave("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const SECRETA = clave("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
// The new keys (sb_...) go only in `apikey`; the old ones are also sent as Bearer.
const admin = () => ({ apikey: SECRETA, "Content-Type": "application/json", ...(SECRETA.startsWith("sb_") ? {} : { Authorization: `Bearer ${SECRETA}` }) });

const ORIGENES = ["https://cartuka.com", "https://tcgtracker.es", "https://cami985.github.io"];
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

async function borrarImagenes(id: string) {
  // Always reads the first page again: the previous one has just been deleted
  for (let vuelta = 0; vuelta < 30; vuelta++) {
    const r = await fetch(`${URL_SB}/storage/v1/object/list/img`, { method: "POST", headers: admin(), body: JSON.stringify({ prefix: id, limit: 1000, offset: 0 }) });
    if (!r.ok) throw new Error(`listar imágenes: ${r.status}`);
    const lista = await r.json() as { name: string }[];
    if (!lista.length) return;
    const d = await fetch(`${URL_SB}/storage/v1/object/img`, { method: "DELETE", headers: admin(), body: JSON.stringify({ prefixes: lista.map(f => `${id}/${f.name}`) }) });
    if (!d.ok) throw new Error(`borrar imágenes: ${d.status}`);
  }
}

Deno.serve(async (req: Request) => {
  const origen = req.headers.get("Origin") ?? "";
  const cors = {
    "Access-Control-Allow-Origin": ORIGENES.includes(origen) ? origen : ORIGENES[0], Vary: "Origin",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": req.headers.get("Access-Control-Request-Headers") ?? "authorization, apikey, content-type, x-client-info, x-tcg-user",
  };
  const responder = (status: number, cuerpo: Record<string, unknown>) =>
    new Response(JSON.stringify(cuerpo), { status, headers: { ...cors, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return responder(405, { error: "metodo" });

  try {
    // 1. Who is asking, according to Supabase
    const sesion = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!sesion) return responder(401, { error: "sesion" });
    const u = await fetch(`${URL_SB}/auth/v1/user`, { headers: { apikey: PUBLICA, Authorization: `Bearer ${sesion}` } });
    if (u.status >= 500) throw new Error(`comprobar sesión: ${u.status}`);
    const usuario = u.ok ? await u.json() : null;
    if (!UUID.test(usuario?.id ?? "") || !usuario.email) return responder(401, { error: "sesion" });

    // 2. The password, checked as a normal sign-in
    const { password } = await req.json().catch(() => ({})) as { password?: unknown };
    if (typeof password !== "string" || !password || password.length > 200) return responder(403, { error: "clave" });
    const p = await fetch(`${URL_SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: PUBLICA, "Content-Type": "application/json" }, body: JSON.stringify({ email: usuario.email, password }) });
    if (p.status === 429) return responder(429, { error: "intentos" });
    if (p.status >= 500) throw new Error(`comprobar contraseña: ${p.status}`);
    if (!p.ok || (await p.json())?.user?.id !== usuario.id) return responder(403, { error: "clave" });

    // 3. Delete the account; its rows go with it
    const d = await fetch(`${URL_SB}/auth/v1/admin/users/${usuario.id}`, { method: "DELETE", headers: admin(), body: JSON.stringify({ should_soft_delete: false }) });
    if (!d.ok) throw new Error(`borrar cuenta: ${d.status}`);

    // 4. Its pictures. The account no longer exists, so a failure here is only logged.
    try { await borrarImagenes(usuario.id); } catch (e) { console.error(`cuenta borrada, quedan imágenes en img/${usuario.id}:`, String(e)); }
    return responder(200, { ok: true });
  } catch (e) {
    console.error(String(e));
    return responder(500, { error: "fallo" });
  }
});

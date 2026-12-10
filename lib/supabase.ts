// Base de predios propia (Supabase + PostGIS). La clave publicable es pública por diseño:
// la tabla solo permite lectura y la carga exige una clave secreta aparte.
export const SUPABASE_URL = "https://yshqejsichpgdmecizgp.supabase.co";
export const SUPABASE_KEY = "sb_publishable_xrIiDDvcFWi5S913KoD5Zg_o7v43qS2";

export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>, timeoutMs = 15000): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  return r.json() as Promise<T>;
}

import { SUPABASE_URL, SUPABASE_KEY } from "@/lib/supabase";

// Teselas vectoriales (MVT) de linderos de predios desde Supabase.
// Vercel las guarda en su CDN, así que después de la primera vez cargan casi al instante.
export async function GET(_req: Request, ctx: { params: Promise<{ z: string; x: string; y: string }> }) {
  const { z, x, y } = await ctx.params;
  const [zi, xi, yi] = [z, x, y.replace(/\.pbf$/, "")].map(Number);
  if (![zi, xi, yi].every(Number.isInteger) || zi < 12 || zi > 18) return new Response(null, { status: 204 });

  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/predios_mvt_b64?z=${zi}&x=${xi}&y=${yi}&mun=medellin`, {
    headers: { apikey: SUPABASE_KEY },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) {
    console.error("teselas", r.status, (await r.text()).slice(0, 300));
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  }
  const b64 = (await r.json()) as string;
  return new Response(Buffer.from(b64 ?? "", "base64"), {
    headers: {
      "Content-Type": "application/vnd.mapbox-vector-tile",
      "Cache-Control": "public, max-age=86400, s-maxage=2592000, stale-while-revalidate=86400",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

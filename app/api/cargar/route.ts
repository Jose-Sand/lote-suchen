import { rpc } from "@/lib/supabase";

// Copia el catastro de Medellín a la base propia en Supabase, por páginas.
// Uso interno: /api/cargar?clave=...&desde=0  → devuelve la siguiente página a pedir.
export const maxDuration = 300;

const MDL = "https://www.medellin.gov.co/servidormapas/rest/services/ServiciosCatastro/ide_catastro/MapServer/5/query";
const POR_PAGINA = 1000;

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  if (!process.env.CARGA_CLAVE || sp.get("clave") !== process.env.CARGA_CLAVE) {
    return Response.json({ error: "no autorizado" }, { status: 401 });
  }

  if (sp.get("contar")) {
    const r = await fetch(`${MDL}?where=1%3D1&returnCountOnly=true&f=json`, { signal: AbortSignal.timeout(30000) });
    return Response.json(await r.json());
  }

  const inicio = Date.now();
  let pagina = Number(sp.get("desde") ?? 0);
  const hasta = Number(sp.get("hasta") ?? 1e9);
  let cargados = 0;
  let fin = false;
  const errores: string[] = [];

  while (Date.now() - inicio < 240_000 && pagina < hasta) {
    const params = new URLSearchParams({
      where: "1=1",
      outFields: "cbml,area_lote,tipo_lote",
      returnGeometry: "true",
      outSR: "4326",
      geometryPrecision: "7",
      orderByFields: "objectid",
      resultOffset: String(pagina * POR_PAGINA),
      resultRecordCount: String(POR_PAGINA),
      f: "geojson",
    });
    try {
      const r = await fetch(`${MDL}?${params}`, { signal: AbortSignal.timeout(60000) });
      const j = await r.json();
      const feats = j.features ?? [];
      if (!feats.length) {
        fin = true;
        break;
      }
      cargados += await rpc<number>(
        "cargar_predios",
        { p_clave: process.env.CARGA_CLAVE, mun: "medellin", capa_in: "terreno", pagina, features: feats },
        60000,
      );
      pagina++;
    } catch (e) {
      errores.push(`página ${pagina}: ${(e as Error).message.slice(0, 200)}`);
      if (errores.length >= 3) break;
    }
  }
  return Response.json({ siguiente: pagina, cargados, fin, errores, segundos: Math.round((Date.now() - inicio) / 1000) });
}

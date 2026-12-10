import { fuentePorId } from "@/lib/fuentes";

// Devuelve el polígono del predio (catastro de Medellín) que contiene el punto.
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const lng = Number(sp.get("lng"));
  const lat = Number(sp.get("lat"));
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return Response.json({ error: "coordenadas inválidas" }, { status: 400 });
  }
  const f = fuentePorId("catastro_mdl")!;
  const params = new URLSearchParams({
    geometry: JSON.stringify({ x: lng, y: lat, spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "cbml,area_lote,tipo_lote,subtipo_lote,numero_predio",
    returnGeometry: "true",
    outSR: "4326",
    f: "geojson",
  });
  try {
    const r = await fetch(`${f.url}/${f.capas}/query?${params}`, { signal: AbortSignal.timeout(15000) });
    const j = await r.json();
    const feat = j?.features?.[0];
    if (!feat) return Response.json({ encontrado: false });
    return Response.json({ encontrado: true, feature: feat });
  } catch (e) {
    return Response.json({ encontrado: false, error: "El catastro de Medellín no respondió" }, { status: 502 });
  }
}

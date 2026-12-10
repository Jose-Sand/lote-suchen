import { FUENTES, type Fuente } from "@/lib/fuentes";

type Resultado = {
  id: string;
  nombre: string;
  entidad: string;
  tipo: Fuente["tipo"];
  estado: "ok" | "error";
  hallazgos: { capa: string; atributos: Record<string, unknown> }[];
};

// Cruza el polígono del lote con cada fuente usando "identify" del MapServer.
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const anillo: number[][] | undefined = body?.anillo;
  if (!Array.isArray(anillo) || anillo.length < 4 || anillo.length > 2000) {
    return Response.json({ error: "polígono inválido" }, { status: 400 });
  }
  const xs = anillo.map((p) => p[0]);
  const ys = anillo.map((p) => p[1]);
  const ext = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const pad = 0.01;

  // Si el usuario eligió un municipio, solo se consultan las fuentes nacionales y las de ese municipio.
  const municipio: string | undefined = body?.municipio || undefined;
  const fuentes = FUENTES.filter((f) => f.tipo !== "predios" && (!municipio || !f.municipio || f.municipio === municipio));
  const resultados = await Promise.all(
    fuentes.map((f) => (f.modo === "vector" ? consultarVector(f, anillo) : identificar(f, anillo, ext, pad))),
  );
  return Response.json({ resultados });
}

async function identificar(f: Fuente, anillo: number[][], ext: number[], pad: number): Promise<Resultado> {
  const base = { id: f.id, nombre: f.nombre, entidad: f.entidad, tipo: f.tipo };
  const params = new URLSearchParams({
    geometry: JSON.stringify({ rings: [anillo], spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryPolygon",
    sr: "4326",
    layers: f.capas ? `all:${f.capas}` : "all",
    tolerance: "0",
    mapExtent: [ext[0] - pad, ext[1] - pad, ext[2] + pad, ext[3] + pad].join(","),
    imageDisplay: "800,600,96",
    returnGeometry: "false",
    f: "json",
  });
  try {
    const r = await fetch(`${f.url}/identify`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: params,
      signal: AbortSignal.timeout(15000),
    });
    const j = await r.json();
    if (j.error || !Array.isArray(j.results)) return { ...base, estado: "error", hallazgos: [] };
    const vistos = new Set<string>();
    const hallazgos = [];
    for (const res of j.results) {
      const atributos = limpiar(res.attributes ?? {});
      const clave = res.layerName + JSON.stringify(atributos);
      if (vistos.has(clave)) continue;
      vistos.add(clave);
      hallazgos.push({ capa: res.layerName as string, atributos });
      if (hallazgos.length >= 25) break;
    }
    return { ...base, estado: "ok", hallazgos };
  } catch {
    return { ...base, estado: "error", hallazgos: [] };
  }
}

// Fuentes publicadas como FeatureServer (ArcGIS Online): query por intersección con el lote.
async function consultarVector(f: Fuente, anillo: number[][]): Promise<Resultado> {
  const base = { id: f.id, nombre: f.nombre, entidad: f.entidad, tipo: f.tipo };
  const params = new URLSearchParams({
    geometry: JSON.stringify({ rings: [anillo], spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryPolygon",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: (f.campos ?? ["*"]).join(","),
    returnGeometry: "false",
    resultRecordCount: "25",
    f: "json",
  });
  try {
    const capas = (f.capas ?? "0").split(",");
    const hallazgos: Resultado["hallazgos"] = [];
    const vistos = new Set<string>();
    for (const c of capas) {
      const r = await fetch(`${f.url}/${c}/query`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params,
        signal: AbortSignal.timeout(12000),
      });
      const j = await r.json();
      if (j.error || !Array.isArray(j.features)) return { ...base, estado: "error", hallazgos: [] };
      for (const ft of j.features) {
        const atributos = limpiar(ft.attributes ?? {});
        const clave = JSON.stringify(atributos);
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        hallazgos.push({ capa: f.nombre, atributos });
      }
    }
    return { ...base, estado: "ok", hallazgos };
  } catch {
    return { ...base, estado: "error", hallazgos: [] };
  }
}

// Quita campos técnicos (ids, geometría, áreas internas) para mostrar solo lo útil.
function limpiar(a: Record<string, unknown>) {
  const fuera = /^(objectid|fid|oid|t_id|shape|st_area|st_perimeter|shape_length|shape_area|shape\.|globalid|local_id)/i;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a)) {
    if (fuera.test(k) || v === null || v === "" || v === "Null") continue;
    out[k] = v;
  }
  return out;
}

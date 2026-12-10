import { fuentePorId } from "@/lib/fuentes";
import { rpc } from "@/lib/supabase";

type Predio = {
  fuente: string;
  codigo?: string;
  area?: number;
  tipo?: string;
  matricula?: string;
  ficha?: string;
};

// Devuelve el polígono del predio que contiene el punto, buscando en los
// catastros disponibles (Medellín y El Retiro).
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const lng = Number(sp.get("lng"));
  const lat = Number(sp.get("lat"));
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) {
    return Response.json({ error: "coordenadas inválidas" }, { status: 400 });
  }

  const municipio = sp.get("municipio");

  // 1) Base propia en Supabase (rápida). 2) Si no está ahí, el catastro en vivo.
  try {
    const f = await rpc<GeoJSON.Feature | null>("predio_en_punto", { lng, lat, mun: municipio || null }, 6000);
    if (f && f.geometry) {
      const p = (f.properties ?? {}) as Record<string, unknown>;
      const esRetiro = p.municipio === "retiro";
      const props: Predio = {
        fuente: esRetiro ? "Catastro de El Retiro" : "Catastro de Medellín",
        codigo: p.codigo ? `${esRetiro ? "NPN" : "CBML"} ${p.codigo}` : undefined,
        area: p.area != null ? Number(p.area) : undefined,
        tipo: (p.tipo as string) ?? undefined,
        matricula: (p.matricula as string) ?? undefined,
        ficha: (p.ficha as string) ?? undefined,
      };
      return Response.json({ encontrado: true, feature: { ...f, properties: props }, origen: "supabase" });
    }
  } catch {
    // se sigue con el catastro en vivo
  }

  const consultas: (() => Promise<GeoJSON.Feature | null>)[] = [];
  if (!municipio || municipio === "medellin") consultas.push(() => medellin(lng, lat));
  if (!municipio || municipio === "retiro") consultas.push(() => retiro(lng, lat, "4"), () => retiro(lng, lat, "5"));
  // Se consultan en paralelo y se toma el primero que tenga predio.
  const res = await Promise.allSettled(consultas.map((c) => c()));
  for (const r of res) {
    if (r.status === "fulfilled" && r.value) return Response.json({ encontrado: true, feature: r.value });
  }
  const todosFallaron = res.every((r) => r.status === "rejected");
  return Response.json(
    todosFallaron ? { encontrado: false, error: "Los catastros no respondieron en este momento." } : { encontrado: false },
  );
}

async function consultar(url: string, outFields: string, lng: number, lat: number) {
  const params = new URLSearchParams({
    geometry: `${lng},${lat}`,
    geometryType: "esriGeometryPoint",
    inSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields,
    returnGeometry: "true",
    outSR: "4326",
    f: "geojson",
  });
  const r = await fetch(`${url}/query?${params}`, { signal: AbortSignal.timeout(12000) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message ?? "error");
  return (j.features?.[0] as GeoJSON.Feature | undefined) ?? null;
}

async function medellin(lng: number, lat: number) {
  const f = fuentePorId("catastro_mdl")!;
  const feat = await consultar(`${f.url}/${f.capas}`, "cbml,area_lote,tipo_lote", lng, lat);
  if (!feat) return null;
  const p = feat.properties ?? {};
  const props: Predio = {
    fuente: "Catastro de Medellín",
    codigo: p.cbml ? `CBML ${p.cbml}` : undefined,
    area: p.area_lote ?? undefined,
    tipo: p.tipo_lote ?? undefined,
  };
  return { ...feat, properties: props };
}

async function retiro(lng: number, lat: number, capa: string) {
  const f = fuentePorId("catastro_retiro")!;
  const feat = await consultar(`${f.url}/${capa}`, "npn,area_geo,matricula,ficha", lng, lat);
  if (!feat) return null;
  const p = feat.properties ?? {};
  const props: Predio = {
    fuente: "Catastro de El Retiro",
    codigo: p.npn ? `NPN ${p.npn}` : undefined,
    area: p.area_geo ?? undefined,
    tipo: capa === "4" ? "rural" : "urbano",
    matricula: p.matricula ? String(p.matricula) : undefined,
    ficha: p.ficha ? String(p.ficha) : undefined,
  };
  return { ...feat, properties: props };
}

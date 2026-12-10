import { fuentePorId } from "@/lib/fuentes";

// Proxy de imágenes: convierte una petición de tesela (bbox EPSG:3857) en un
// /export del MapServer correspondiente y devuelve el PNG con CORS habilitado.
export async function GET(req: Request, ctx: { params: Promise<{ capa: string }> }) {
  const { capa } = await ctx.params;
  const fuente = fuentePorId(capa);
  if (!fuente) return new Response("capa desconocida", { status: 404 });

  const bbox = new URL(req.url).searchParams.get("bbox") ?? "";
  if (!/^-?[\d.]+,-?[\d.]+,-?[\d.]+,-?[\d.]+$/.test(bbox)) {
    return new Response("bbox inválido", { status: 400 });
  }

  const params = new URLSearchParams({
    bbox,
    bboxSR: "3857",
    imageSR: "3857",
    size: "256,256",
    format: "png32",
    transparent: "true",
    f: "image",
  });
  if (fuente.capas) params.set("layers", `show:${fuente.capas}`);

  try {
    const r = await fetch(`${fuente.url}/export?${params}`, {
      signal: AbortSignal.timeout(12000),
      headers: { "User-Agent": "lote-suchen/0.1" },
    });
    const tipo = r.headers.get("content-type") ?? "";
    if (!r.ok || !tipo.startsWith("image/")) return vacia();
    return new Response(await r.arrayBuffer(), {
      headers: {
        "Content-Type": tipo,
        "Cache-Control": "public, max-age=86400, s-maxage=604800",
        "Access-Control-Allow-Origin": "*",
      },
    });
  } catch {
    return vacia();
  }
}

// PNG transparente de 1x1 para que el mapa no muestre errores si la fuente cae.
const PNG_VACIO = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (c) => c.charCodeAt(0),
);
function vacia() {
  return new Response(PNG_VACIO, {
    headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=300" },
  });
}

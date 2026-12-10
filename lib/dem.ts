// Lectura de elevación desde las teselas públicas "Terrarium" (AWS Terrain Tiles,
// derivadas de SRTM y otras fuentes, ~30 m en Colombia) y cálculo de pendiente.
import * as turf from "@turf/turf";
import type { Feature, Polygon } from "geojson";

export const TERRARIUM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
const Z = 14;
const cache = new Map<string, Promise<ImageData>>();

function tileXY(lng: number, lat: number, z: number) {
  const n = 2 ** z;
  const x = ((lng + 180) / 360) * n;
  const r = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  return { x, y };
}

function cargar(x: number, y: number): Promise<ImageData> {
  const k = `${x}/${y}`;
  if (!cache.has(k)) {
    cache.set(
      k,
      new Promise((ok, mal) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          const c = document.createElement("canvas");
          c.width = c.height = 256;
          const ctx = c.getContext("2d")!;
          ctx.drawImage(img, 0, 0);
          ok(ctx.getImageData(0, 0, 256, 256));
        };
        img.onerror = mal;
        img.src = TERRARIUM.replace("{z}", String(Z)).replace("{x}", String(x)).replace("{y}", String(y));
      }),
    );
  }
  return cache.get(k)!;
}

export async function elevacion(lng: number, lat: number): Promise<number> {
  const { x, y } = tileXY(lng, lat, Z);
  const tx = Math.floor(x), ty = Math.floor(y);
  const d = await cargar(tx, ty);
  const px = Math.min(255, Math.floor((x - tx) * 256));
  const py = Math.min(255, Math.floor((y - ty) * 256));
  const i = (py * 256 + px) * 4;
  return d.data[i] * 256 + d.data[i + 1] + d.data[i + 2] / 256 - 32768;
}

export type Relieve = {
  pendientePromedio: number; // %
  pendienteMax: number; // %
  elevMin: number;
  elevMax: number;
  elevMedia: number;
  muestras: number;
  /** m³ aproximados de corte + relleno para dejar el lote a nivel de su elevación media */
  movimientoTierra: number;
};

/** Muestrea una grilla dentro del polígono y calcula pendiente con diferencias finitas. */
export async function analizarRelieve(poly: Feature<Polygon>): Promise<Relieve> {
  const area = turf.area(poly);
  const paso = Math.max(15, Math.min(120, Math.sqrt(area / 60))); // metros
  const bbox = turf.bbox(poly);
  let grilla = turf.pointGrid(bbox, paso / 1000, { units: "kilometers", mask: poly });
  if (grilla.features.length === 0) grilla = turf.featureCollection([turf.centroid(poly)]);
  const pts = grilla.features.slice(0, 400).map((f) => f.geometry.coordinates as [number, number]);

  const h = 20; // metros para la derivada
  const dLat = h / 111320;
  const pendientes: number[] = [];
  const elevs: number[] = [];
  for (const [lng, lat] of pts) {
    const dLng = h / (111320 * Math.cos((lat * Math.PI) / 180));
    const [c, e, w, n, s] = await Promise.all([
      elevacion(lng, lat),
      elevacion(lng + dLng, lat),
      elevacion(lng - dLng, lat),
      elevacion(lng, lat + dLat),
      elevacion(lng, lat - dLat),
    ]);
    const gx = (e - w) / (2 * h);
    const gy = (n - s) / (2 * h);
    pendientes.push(Math.hypot(gx, gy) * 100);
    elevs.push(c);
  }
  const prom = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
  const media = prom(elevs);
  return {
    movimientoTierra: prom(elevs.map((e) => Math.abs(e - media))) * area,
    pendientePromedio: prom(pendientes),
    pendienteMax: Math.max(...pendientes),
    elevMin: Math.min(...elevs),
    elevMax: Math.max(...elevs),
    elevMedia: media,
    muestras: pts.length,
  };
}

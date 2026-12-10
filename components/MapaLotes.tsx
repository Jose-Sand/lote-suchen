"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import maplibregl, { type GeoJSONSource, type Map as MLMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import * as turf from "@turf/turf";
import type { Feature, Polygon } from "geojson";
import { FUENTES, MUNICIPIOS, type Fuente, type MunicipioId } from "@/lib/fuentes";

const FUENTES_IMAGEN = FUENTES.filter((f) => !f.modo || f.modo === "imagen");
const FUENTES_TESELAS = FUENTES.filter((f) => f.modo === "teselas");
const FUENTES_VECTOR = FUENTES.filter((f) => f.modo === "vector");
const ZOOM_VECTOR = 14;
const ANTIOQUIA: [number, number, number, number] = [-77.2, 5.4, -73.8, 8.9];
const aplica = (f: Fuente, m: MunicipioId | "") => !m || !f.municipio || f.municipio === m;
import { TERRARIUM, analizarRelieve, type Relieve } from "@/lib/dem";
import { rpc } from "@/lib/supabase";

type Hallazgo = { capa: string; atributos: Record<string, unknown> };
type ResultadoFuente = {
  id: string;
  nombre: string;
  entidad: string;
  tipo: string;
  estado: "ok" | "error";
  hallazgos: Hallazgo[];
};
type Modo = "predio" | "dibujar";

const VACIO = turf.featureCollection([]);
const fmt = (n: number, d = 0) => n.toLocaleString("es-CO", { maximumFractionDigits: d });
const cop = (n: number) => n.toLocaleString("es-CO", { style: "currency", currency: "COP", maximumFractionDigits: 0 });

export default function MapaLotes() {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<MLMap | null>(null);
  const modoRef = useRef<Modo>("predio");
  const verticesRef = useRef<[number, number][]>([]);

  const [listo, setListo] = useState(false);
  const [modo, setModo] = useState<Modo>("predio");
  // Por ahora la app trabaja solo con Medellín.
  const municipio: MunicipioId | "" = "medellin";
  const municipioRef = useRef<MunicipioId | "">("medellin");
  const [satelite, setSatelite] = useState(true);
  const [vista3d, setVista3d] = useState(false);
  const [capasOn, setCapasOn] = useState<Record<string, boolean>>({
    areas_protegidas: true,
    amenaza_sgc: false,
    precios_upra: false,
    catastro_mdl: true,
    catastro_retiro: true,
    tratamientos_retiro: false,
    norma_mdl: false,
    pomca_retiro: false,
    amenaza_mdl: false,
    suelo_mdl: false,
  });
  const [vertices, setVertices] = useState<[number, number][]>([]);
  const [lote, setLote] = useState<Feature<Polygon> | null>(null);
  const [infoPredio, setInfoPredio] = useState<Record<string, unknown> | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [resultados, setResultados] = useState<ResultadoFuente[] | null>(null);
  const [relieve, setRelieve] = useState<Relieve | null>(null);
  const [valorM2, setValorM2] = useState<string>("");

  // Parámetros de la obra proyectada
  const [pisos, setPisos] = useState(3);
  const [alturaPiso, setAlturaPiso] = useState(3);
  const [ocupacion, setOcupacion] = useState(60);
  const [retiro, setRetiro] = useState(3);

  // ---------- Inicialización del mapa ----------
  useEffect(() => {
    if (!contenedor.current || mapa.current) return;
    const origen = window.location.origin;
    const m = new maplibregl.Map({
      container: contenedor.current,
      center: [-75.58, 6.25],
      zoom: 12,
      minZoom: 11,
      maxPitch: 80,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          osm: {
            type: "raster",
            tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
            tileSize: 256,
            maxzoom: 19,
            attribution: "© OpenStreetMap",
          },
          sat: {
            type: "raster",
            tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
            tileSize: 256,
            maxzoom: 19,
            attribution: "Imágenes © Esri, Maxar, Earthstar Geographics",
          },
          nombres: {
            type: "raster",
            tiles: [
              "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
            ],
            tileSize: 256,
            maxzoom: 19,
            attribution: "Nombres © Esri",
          },
          dem: {
            type: "raster-dem",
            tiles: [TERRARIUM],
            encoding: "terrarium",
            tileSize: 256,
            maxzoom: 14,
            attribution: "Elevación: AWS Terrain Tiles (SRTM)",
          },
          ...Object.fromEntries(
            FUENTES_IMAGEN.map((f) => [
              `f_${f.id}`,
              {
                type: "raster" as const,
                tiles: [`${origen}/api/tiles/${f.id}?bbox={bbox-epsg-3857}`],
                tileSize: 256,
                attribution: f.entidad,
              },
            ]),
          ),
        },
        layers: [
          { id: "osm", type: "raster", source: "osm", layout: { visibility: "none" } },
          { id: "sat", type: "raster", source: "sat" },
          {
            id: "sombras",
            type: "hillshade",
            source: "dem",
            paint: { "hillshade-exaggeration": 0.35, "hillshade-shadow-color": "#2b2118" },
          },
          ...FUENTES_IMAGEN.map((f) => ({
            id: `f_${f.id}`,
            type: "raster" as const,
            source: `f_${f.id}`,
            minzoom: f.cobertura === "Medellín" ? 13 : 0,
            paint: { "raster-opacity": f.opacidadDefecto },
          })),
          { id: "nombres", type: "raster", source: "nombres" },
        ],
      },
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
    m.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");
    m.addControl(new maplibregl.GeolocateControl({}), "top-right");

    m.on("load", () => {
      for (const f of FUENTES_VECTOR) {
        m.addSource(`v_${f.id}`, { type: "geojson", data: VACIO });
        if (f.estilo === "relleno") {
          m.addLayer({
            id: `v_${f.id}`,
            type: "fill",
            source: `v_${f.id}`,
            minzoom: ZOOM_VECTOR,
            paint: { "fill-color": f.color, "fill-opacity": f.opacidadDefecto, "fill-outline-color": f.color },
          });
        } else {
          m.addLayer({
            id: `v_${f.id}`,
            type: "line",
            source: `v_${f.id}`,
            minzoom: ZOOM_VECTOR,
            paint: { "line-color": f.color, "line-width": 1.2, "line-opacity": f.opacidadDefecto },
          });
        }
      }
      for (const f of FUENTES_TESELAS) {
        m.addSource(`t_${f.id}`, {
          type: "vector",
          tiles: [`${window.location.origin}/api/teselas/{z}/{x}/{y}`],
          minzoom: 14,
          maxzoom: 16,
          attribution: f.entidad,
        });
        m.addLayer({
          id: `t_${f.id}`,
          type: "line",
          source: `t_${f.id}`,
          "source-layer": "predios",
          minzoom: 14,
          paint: { "line-color": f.color, "line-width": ["interpolate", ["linear"], ["zoom"], 14, 0.4, 17, 1.4], "line-opacity": f.opacidadDefecto },
        });
      }
      m.addSource("lote", { type: "geojson", data: VACIO });
      m.addSource("borrador", { type: "geojson", data: VACIO });
      m.addSource("obra", { type: "geojson", data: VACIO });
      m.addLayer({ id: "lote-relleno", type: "fill", source: "lote", paint: { "fill-color": "#facc15", "fill-opacity": 0.18 } });
      m.addLayer({ id: "lote-borde", type: "line", source: "lote", paint: { "line-color": "#facc15", "line-width": 3 } });
      m.addLayer({
        id: "borrador-linea",
        type: "line",
        source: "borrador",
        filter: ["==", "$type", "LineString"],
        paint: { "line-color": "#fde047", "line-width": 2, "line-dasharray": [2, 1] },
      });
      m.addLayer({
        id: "borrador-puntos",
        type: "circle",
        source: "borrador",
        filter: ["==", "$type", "Point"],
        paint: { "circle-radius": 5, "circle-color": "#fde047", "circle-stroke-color": "#1c1917", "circle-stroke-width": 1.5 },
      });
      m.addLayer({
        id: "obra-3d",
        type: "fill-extrusion",
        source: "obra",
        paint: {
          "fill-extrusion-color": "#f5f5f4",
          "fill-extrusion-height": ["get", "altura"],
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.92,
          "fill-extrusion-vertical-gradient": true,
        },
      });
      setListo(true);
    });

    m.on("click", (e) => {
      const p: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      if (modoRef.current === "dibujar") {
        verticesRef.current = [...verticesRef.current, p];
        setVertices(verticesRef.current);
      } else {
        buscarPredio(p);
      }
    });

    m.on("moveend", () => cargarVectores());

    mapa.current = m;
    return () => {
      m.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    modoRef.current = modo;
    if (mapa.current) mapa.current.getCanvas().style.cursor = modo === "dibujar" ? "crosshair" : "pointer";
  }, [modo, listo]);

  // ---------- Capas y vistas ----------
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    m.setLayoutProperty("sat", "visibility", satelite ? "visible" : "none");
    m.setLayoutProperty("osm", "visibility", satelite ? "none" : "visible");
    m.setLayoutProperty("nombres", "visibility", satelite ? "visible" : "none");
    const ver = (f: Fuente) => (capasOn[f.id] && aplica(f, municipio) ? "visible" : "none");
    for (const f of FUENTES_IMAGEN) m.setLayoutProperty(`f_${f.id}`, "visibility", ver(f));
    for (const f of FUENTES_VECTOR) m.setLayoutProperty(`v_${f.id}`, "visibility", ver(f));
    for (const f of FUENTES_TESELAS) m.setLayoutProperty(`t_${f.id}`, "visibility", ver(f));
    municipioRef.current = municipio;
    capasRef.current = capasOn;
    cargarVectores();
  }, [satelite, capasOn, municipio, listo]);

  // Al elegir un municipio: centrar el mapa allí y no dejar salir de sus límites.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const mun = MUNICIPIOS.find((x) => x.id === municipio);
    const lim = mun?.limites ?? ANTIOQUIA;
    const pad = mun ? 0.03 : 0.5;
    m.setMaxBounds(null);
    m.fitBounds(lim, { padding: 30, duration: 900 });
    m.once("moveend", () =>
      m.setMaxBounds([
        [lim[0] - pad, lim[1] - pad],
        [lim[2] + pad, lim[3] + pad],
      ]),
    );
  }, [municipio, listo]);

  // Linderos de catastros publicados como FeatureServer: se piden solo para la zona visible.
  const capasRef = useRef(capasOn);
  const pedidoVector = useRef(0);
  async function cargarVectores() {
    const m = mapa.current;
    if (!m || !m.isStyleLoaded() || m.getZoom() < ZOOM_VECTOR) return;
    const b = m.getBounds();
    const env = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].join(",");
    const id = ++pedidoVector.current;
    for (const f of FUENTES_VECTOR) {
      if (!capasRef.current[f.id] || !aplica(f, municipioRef.current)) continue;
      if (f.supabase) {
        // Linderos desde la base propia: más rápido y simplificados según el zoom.
        const z = m.getZoom();
        const tolerancia = z >= 17 ? 0.000001 : z >= 16 ? 0.000003 : z >= 15 ? 0.000008 : 0.00002;
        try {
          const fc = await rpc<GeoJSON.FeatureCollection>("predios_bbox", {
            minx: b.getWest(), miny: b.getSouth(), maxx: b.getEast(), maxy: b.getNorth(),
            mun: f.municipio ?? null, tolerancia, limite: 6000,
          });
          if (id !== pedidoVector.current) return;
          (m.getSource(`v_${f.id}`) as GeoJSONSource | undefined)?.setData(fc);
        } catch {
          /* si falla, se deja lo que había */
        }
        continue;
      }
      const capas = (f.capas ?? "0").split(",");
      const partes = await Promise.allSettled(
        capas.map(async (c) => {
          const params = new URLSearchParams({
            geometry: env,
            geometryType: "esriGeometryEnvelope",
            inSR: "4326",
            spatialRel: "esriSpatialRelIntersects",
            outFields: (f.campos ?? []).join(",") || "OBJECTID",
            returnGeometry: "true",
            outSR: "4326",
            maxAllowableOffset: "0.000005",
            resultRecordCount: "2000",
            f: "geojson",
          });
          const r = await fetch(`${f.url}/${c}/query?${params}`);
          const j = await r.json();
          return (j.features ?? []) as GeoJSON.Feature[];
        }),
      );
      if (id !== pedidoVector.current) return; // hubo un movimiento más reciente
      const feats = partes.flatMap((p) => (p.status === "fulfilled" ? p.value : []));
      (m.getSource(`v_${f.id}`) as GeoJSONSource | undefined)?.setData(turf.featureCollection(feats));
    }
  }

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    if (vista3d) {
      m.setTerrain({ source: "dem", exaggeration: 1.4 });
      m.easeTo({ pitch: 62, duration: 900 });
    } else {
      m.setTerrain(null);
      m.easeTo({ pitch: 0, duration: 700 });
    }
  }, [vista3d, listo]);

  // Borrador del dibujo
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const feats: GeoJSON.Feature[] = vertices.map((v) => turf.point(v));
    if (vertices.length > 1) feats.push(turf.lineString(vertices));
    (m.getSource("borrador") as GeoJSONSource).setData(turf.featureCollection(feats));
  }, [vertices, listo]);

  // Lote seleccionado
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    (m.getSource("lote") as GeoJSONSource).setData(lote ?? VACIO);
  }, [lote, listo]);

  // ---------- Obra proyectada ----------
  const obra = useMemo(() => {
    if (!lote) return null;
    const areaLote = turf.area(lote);
    let huella: Feature<Polygon> | null = null;
    try {
      const b = retiro > 0 ? turf.buffer(lote, -retiro, { units: "meters" }) : lote;
      if (b && b.geometry.type === "Polygon") huella = b as Feature<Polygon>;
      else if (b && b.geometry.type === "MultiPolygon") {
        const partes = b.geometry.coordinates.map((c) => turf.polygon(c));
        huella = partes.sort((a, z) => turf.area(z) - turf.area(a))[0];
      }
    } catch {
      huella = null;
    }
    if (!huella) return { areaLote, huella: null, areaHuella: 0, areaConstruida: 0, altura: 0 };
    const objetivo = areaLote * (ocupacion / 100);
    let areaHuella = turf.area(huella);
    if (areaHuella > objetivo) {
      huella = turf.transformScale(huella, Math.sqrt(objetivo / areaHuella)) as Feature<Polygon>;
      areaHuella = turf.area(huella);
    }
    const altura = pisos * alturaPiso;
    return { areaLote, huella, areaHuella, areaConstruida: areaHuella * pisos, altura };
  }, [lote, retiro, ocupacion, pisos, alturaPiso]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const data =
      obra?.huella && vista3d
        ? turf.featureCollection([{ ...obra.huella, properties: { altura: obra.altura } }])
        : VACIO;
    (m.getSource("obra") as GeoJSONSource).setData(data);
  }, [obra, vista3d, listo]);

  // ---------- Acciones ----------
  async function buscarPredio(p: [number, number]) {
    setAviso("Buscando el predio en el catastro…");
    try {
      const mun = municipioRef.current ? `&municipio=${municipioRef.current}` : "";
      const r = await fetch(`/api/predio?lng=${p[0]}&lat=${p[1]}${mun}`);
      const j = await r.json();
      if (!j.encontrado) {
        setAviso(
          j.error ??
            "No hay predio de los catastros disponibles (Medellín y El Retiro) en ese punto. En otros municipios, usa «Dibujar lote» para marcar el terreno.",
        );
        return;
      }
      const f = j.feature as Feature;
      const poly =
        f.geometry.type === "Polygon"
          ? (f as Feature<Polygon>)
          : turf.polygon((f.geometry as GeoJSON.MultiPolygon).coordinates[0]);
      setInfoPredio(f.properties ?? null);
      seleccionarLote(poly);
    } catch {
      setAviso("No se pudo consultar el catastro en este momento.");
    }
  }

  function cerrarDibujo() {
    const v = verticesRef.current;
    if (v.length < 3) return;
    const poly = turf.polygon([[...v, v[0]]]);
    verticesRef.current = [];
    setVertices([]);
    setInfoPredio(null);
    seleccionarLote(poly);
  }

  function limpiar() {
    verticesRef.current = [];
    setVertices([]);
    setLote(null);
    setResultados(null);
    setRelieve(null);
    setInfoPredio(null);
    setAviso(null);
  }

  async function seleccionarLote(poly: Feature<Polygon>) {
    setLote(poly);
    setAviso(null);
    setResultados(null);
    setRelieve(null);
    setCargando(true);
    mapa.current?.fitBounds(turf.bbox(poly) as [number, number, number, number], { padding: 120, maxZoom: 18, duration: 900 });
    const anillo = poly.geometry.coordinates[0];
    const [res, rel] = await Promise.allSettled([
      fetch("/api/analizar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anillo, municipio: municipioRef.current }),
      }).then((r) => r.json()),
      analizarRelieve(poly),
    ]);
    if (res.status === "fulfilled") setResultados(res.value.resultados ?? []);
    else setResultados([]);
    if (rel.status === "fulfilled") setRelieve(rel.value);
    setCargando(false);
  }

  // ---------- Veredicto preliminar ----------
  const veredicto = useMemo(() => {
    if (!resultados) return null;
    const alertas: string[] = [];
    const dudas: string[] = [];
    for (const r of resultados) {
      if (r.estado === "error") {
        dudas.push(`${r.nombre} (${r.entidad}) no respondió`);
        continue;
      }
      if (r.tipo === "restriccion" && r.hallazgos.length) alertas.push("Cruza con un área protegida");
      if (r.tipo === "amenaza") {
        const txt = JSON.stringify(r.hallazgos).toLowerCase();
        if (/\balta\b|"a"|muy alta/.test(txt)) alertas.push(`Amenaza alta por movimientos en masa (${r.entidad})`);
        else if (/\bmedia\b/.test(txt)) dudas.push(`Amenaza media por movimientos en masa (${r.entidad})`);
      }
      if (r.tipo === "norma") {
        const txt = JSON.stringify(r.hallazgos).toLowerCase();
        if (txt.includes("protecci")) alertas.push(`Suelo de protección: ${r.nombre} (${r.entidad})`);
        else if (r.id === "tratamientos_retiro" && txt.includes("conservaci"))
          dudas.push("Tratamiento de conservación en el PBOT: confirmar si permite construir");
      }
    }
    if (relieve && relieve.pendientePromedio > 45) alertas.push(`Pendiente muy fuerte (${fmt(relieve.pendientePromedio)} % promedio)`);
    else if (relieve && relieve.pendientePromedio > 25) dudas.push(`Pendiente considerable (${fmt(relieve.pendientePromedio)} % promedio)`);
    const nivel = alertas.length ? "rojo" : dudas.length ? "amarillo" : "verde";
    return { nivel, alertas, dudas };
  }, [resultados, relieve]);

  const precioUpra = resultados?.find((r) => r.id === "precios_upra");

  // Norma de aprovechamiento según el POT/PBOT disponible (Medellín o El Retiro)
  const normaPisos = useMemo(() => {
    const num = (v: unknown) => {
      const n = Number(String(v ?? "").replace(",", "."));
      return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null;
    };
    const min = (a: (number | null)[]) => {
      const v = a.filter((n): n is number => n !== null);
      return v.length ? Math.min(...v) : null;
    };
    const retiro = resultados?.find((r) => r.id === "tratamientos_retiro" && r.estado === "ok" && r.hallazgos.length);
    if (retiro) {
      return {
        fuente: "PBOT El Retiro",
        max: min(retiro.hallazgos.map((h) => num(h.atributos.NO_PISOS))),
        tratamientos: [...new Set(retiro.hallazgos.map((h) => `${h.atributos.Tratamient ?? ""} ${h.atributos.CODIGO ?? ""}`.trim()))],
        ic: null as number | null,
        densidad: null as number | null,
        alturaTexto: null as string | null,
      };
    }
    const mdl = resultados?.find((r) => r.id === "norma_mdl" && r.estado === "ok" && r.hallazgos.length);
    if (mdl) {
      const at = mdl.hallazgos.map((h) => h.atributos);
      const alturas = [...new Set(at.map((a) => String(a.alturanormativa ?? "").trim()).filter((v) => v && v !== "N/A"))];
      return {
        fuente: "POT Medellín",
        max: min(at.map((a) => num(a.alturanormativa))),
        tratamientos: [...new Set(at.map((a) => `${a.tratamiento ?? ""} (${a.codigo_tramiento ?? ""})`.trim()))],
        ic: min(at.map((a) => num(a.indiceconstruccmax))),
        densidad: min(at.map((a) => num(a.densidadmax))),
        alturaTexto: alturas.filter((v) => num(v) === null).join(", ") || null,
      };
    }
    return null;
  }, [resultados]);
  useEffect(() => {
    if (normaPisos?.max && normaPisos.max > 0) setPisos(normaPisos.max);
  }, [normaPisos]);
  const areaLote = lote ? turf.area(lote) : 0;
  const valorNum = Number(valorM2.replace(/\D/g, ""));

  return (
    <div className="app">
      <aside className="panel">
        <header>
          <h1>
            Lote Suchen <span>Medellín · MVP</span>
          </h1>
          <p>Busca un terreno, revisa sus restricciones y proyecta la obra.</p>
        </header>

        <section>
          <h2>1. Elige el lote</h2>
          <div className="seg">
            <button className={modo === "predio" ? "on" : ""} onClick={() => setModo("predio")}>
              Tocar predio
            </button>
            <button className={modo === "dibujar" ? "on" : ""} onClick={() => setModo("dibujar")}>
              Dibujar lote
            </button>
          </div>
          <p className="ayuda">
            {modo === "predio"
              ? "Toca un predio en Medellín (acércate hasta ver los linderos)."
              : "Toca el mapa para marcar las esquinas del terreno y luego ciérralo."}
          </p>
          {modo === "dibujar" && (
            <div className="fila">
              <button className="primario" disabled={vertices.length < 3} onClick={cerrarDibujo}>
                Cerrar lote ({vertices.length} puntos)
              </button>
              <button onClick={limpiar}>Borrar</button>
            </div>
          )}
          {aviso && <p className="aviso">{aviso}</p>}
        </section>

        {lote && (
          <section>
            <h2>2. Diagnóstico preliminar</h2>
            <div className="datos">
              <div>
                <b>{fmt(areaLote)} m²</b>
                <small>{fmt(areaLote / 10000, 2)} ha</small>
              </div>
              {relieve && (
                <div>
                  <b>{fmt(relieve.pendientePromedio)} %</b>
                  <small>pendiente prom. (máx {fmt(relieve.pendienteMax)} %)</small>
                </div>
              )}
              {relieve && (
                <div>
                  <b>{fmt(relieve.elevMedia)} m</b>
                  <small>
                    altitud ({fmt(relieve.elevMin)}–{fmt(relieve.elevMax)})
                  </small>
                </div>
              )}
            </div>
            {infoPredio && (
              <p className="meta">
                {String(infoPredio.fuente ?? "Catastro")}: {String(infoPredio.codigo ?? "predio sin código")}
                {infoPredio.tipo ? ` · ${String(infoPredio.tipo)}` : ""}
                {infoPredio.area ? ` · área catastral ${fmt(Number(infoPredio.area))} m²` : ""}
                {infoPredio.matricula ? ` · matrícula inmobiliaria ${String(infoPredio.matricula)}` : ""}
                {infoPredio.ficha ? ` · ficha ${String(infoPredio.ficha)}` : ""}
              </p>
            )}

            {cargando && <p className="cargando">Consultando fuentes oficiales…</p>}

            {veredicto && (
              <div className={`veredicto ${veredicto.nivel}`}>
                <strong>
                  {veredicto.nivel === "verde"
                    ? "Sin restricciones encontradas"
                    : veredicto.nivel === "amarillo"
                      ? "Revisar antes de comprar"
                      : "Restricciones importantes"}
                </strong>
                <ul>
                  {veredicto.alertas.map((a) => (
                    <li key={a}>⛔ {a}</li>
                  ))}
                  {veredicto.dudas.map((a) => (
                    <li key={a}>⚠️ {a}</li>
                  ))}
                </ul>
                <small>
                  Cruce automático con datos públicos. No reemplaza el certificado de tradición, el concepto de
                  norma urbanística ni un estudio de suelos.
                </small>
              </div>
            )}

            {resultados && (
              <details className="fuentes" open={false}>
                <summary>Detalle por fuente</summary>
                {resultados.map((r) => (
                  <div key={r.id} className="fuente">
                    <div className="fuente-cab">
                      <span>{r.nombre}</span>
                      <em className={r.estado}>
                        {r.estado === "error" ? "sin respuesta" : r.hallazgos.length ? `${r.hallazgos.length} hallazgo(s)` : "nada"}
                      </em>
                    </div>
                    {r.hallazgos.slice(0, 4).map((h, i) => (
                      <dl key={i}>
                        {Object.entries(h.atributos)
                          .slice(0, 6)
                          .map(([k, v]) => (
                            <div key={k}>
                              <dt>{k}</dt>
                              <dd>{String(v)}</dd>
                            </div>
                          ))}
                      </dl>
                    ))}
                  </div>
                ))}
              </details>
            )}
          </section>
        )}

        {lote && (
          <section>
            <h2>3. Precio estimado</h2>
            {precioUpra?.estado === "ok" && precioUpra.hallazgos.length > 0 ? (
              <p className="meta">
                Rango UPRA (tierra rural, millones COP/ha):{" "}
                <b>{Object.values(precioUpra.hallazgos[0].atributos).map(String).join(" · ")}</b>
              </p>
            ) : (
              <p className="meta">
                {precioUpra?.estado === "error"
                  ? "El servicio de precios de la UPRA no respondió."
                  : "Sin rango de precio UPRA para este punto (solo cubre tierra rural agropecuaria)."}
              </p>
            )}
            <label className="campo">
              Valor de referencia por m² (COP)
              <input
                inputMode="numeric"
                placeholder="ej. ventas parecidas en la zona"
                value={valorM2}
                onChange={(e) => setValorM2(e.target.value)}
              />
            </label>
            {valorNum > 0 && (
              <p className="precio">
                ≈ <b>{cop(valorNum * areaLote)}</b>
              </p>
            )}
          </section>
        )}

        {lote && obra && (
          <section>
            <h2>4. Proyección de la obra</h2>
            <div className="rejilla">
              <label className="campo">
                Pisos
                <input type="number" min={1} max={40} value={pisos} onChange={(e) => setPisos(+e.target.value || 1)} />
              </label>
              <label className="campo">
                Altura por piso (m)
                <input type="number" min={2.4} max={6} step={0.1} value={alturaPiso} onChange={(e) => setAlturaPiso(+e.target.value || 3)} />
              </label>
              <label className="campo">
                Índice de ocupación (%)
                <input type="number" min={5} max={100} value={ocupacion} onChange={(e) => setOcupacion(+e.target.value || 60)} />
              </label>
              <label className="campo">
                Retiro a linderos (m)
                <input type="number" min={0} max={30} value={retiro} onChange={(e) => setRetiro(+e.target.value || 0)} />
              </label>
            </div>
            <div className="datos">
              <div>
                <b>{fmt(obra.areaHuella)} m²</b>
                <small>huella</small>
              </div>
              <div>
                <b>{fmt(obra.areaConstruida)} m²</b>
                <small>área construida</small>
              </div>
              <div>
                <b>{fmt(obra.altura, 1)} m</b>
                <small>altura</small>
              </div>
            </div>
            {relieve && (
              <p className="meta">
                Explanación aproximada para nivelar el lote: <b>{fmt(relieve.movimientoTierra)} m³</b> de corte y relleno.
              </p>
            )}
            {normaPisos && (
              <div className={normaPisos.max !== null && normaPisos.max > 0 && pisos > normaPisos.max ? "aviso" : "norma"}>
                <b>{normaPisos.fuente}</b>: {normaPisos.tratamientos.join(", ")}
                <ul>
                  <li>
                    Altura:{" "}
                    {normaPisos.max
                      ? `máximo ${normaPisos.max} pisos`
                      : normaPisos.alturaTexto
                        ? `${normaPisos.alturaTexto} (depende del frente y la vía; ver ficha normativa)`
                        : "sin altura asignada en esta zona"}
                  </li>
                  {normaPisos.ic !== null && (
                    <li>
                      Índice de construcción máx. {String(normaPisos.ic).replace(".", ",")} → hasta{" "}
                      <b>{fmt(normaPisos.ic * areaLote)} m²</b> construidos
                      {obra.areaConstruida > normaPisos.ic * areaLote ? " (tu proyección lo supera)" : ""}
                    </li>
                  )}
                  {normaPisos.densidad !== null && (
                    <li>
                      Densidad máx. {fmt(normaPisos.densidad)} viviendas/ha → hasta{" "}
                      <b>{fmt(Math.floor((normaPisos.densidad * areaLote) / 10000))} viviendas</b>
                    </li>
                  )}
                </ul>
                {normaPisos.max !== null && normaPisos.max > 0 && pisos > normaPisos.max && (
                  <small>Estás proyectando más pisos de los permitidos.</small>
                )}
              </div>
            )}
            {!obra.huella && <p className="aviso">Con ese retiro no queda área para construir.</p>}
            <button className="primario ancho" onClick={() => setVista3d((v) => !v)}>
              {vista3d ? "Volver a vista 2D" : "Ver el lote con la obra en 3D"}
            </button>
            <p className="ayuda">Usa clic derecho (o dos dedos) para girar la cámara.</p>
          </section>
        )}

        <section>
          <h2>Capas</h2>
          <div className="seg">
            <button className={satelite ? "on" : ""} onClick={() => setSatelite(true)}>
              Satélite
            </button>
            <button className={!satelite ? "on" : ""} onClick={() => setSatelite(false)}>
              Mapa
            </button>
          </div>
          {FUENTES.filter((f) => aplica(f, municipio)).map((f) => (
            <label key={f.id} className="capa">
              <input
                type="checkbox"
                checked={!!capasOn[f.id]}
                onChange={(e) => setCapasOn((c) => ({ ...c, [f.id]: e.target.checked }))}
              />
              <i style={{ background: f.color }} />
              <span>
                {f.nombre}
                <small>
                  {f.entidad} · {f.cobertura}
                </small>
              </span>
            </label>
          ))}
        </section>

        <footer>
          Datos: Minambiente (RUNAP), SGC, UPRA, Alcaldías de Medellín y El Retiro, AWS Terrain Tiles, Esri, OpenStreetMap. Pendientes
          calculadas con un modelo de ~30 m: sirven para comparar lotes, no para diseñar.
        </footer>
      </aside>
      <div ref={contenedor} className="mapa" />
    </div>
  );
}

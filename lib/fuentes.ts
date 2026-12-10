// Catálogo de fuentes públicas (servicios ArcGIS REST) usadas por el MVP.
// Todas se consultan desde el servidor (rutas /api) para evitar problemas de CORS.

export type MunicipioId = "medellin" | "retiro";

export const MUNICIPIOS: { id: MunicipioId; nombre: string; limites: [number, number, number, number] }[] = [
  { id: "medellin", nombre: "Medellín", limites: [-75.72, 6.16, -75.47, 6.38] },
  { id: "retiro", nombre: "El Retiro", limites: [-75.58, 5.93, -75.37, 6.12] },
];

export type Fuente = {
  id: string;
  nombre: string;
  entidad: string;
  cobertura: string;
  /** URL base del MapServer */
  url: string;
  /** Capas a mostrar/consultar ("show:2" en export, "all:2" en identify). Vacío = todas */
  capas?: string;
  /** Qué significa encontrar algo aquí para el lote */
  tipo: "restriccion" | "amenaza" | "norma" | "precio" | "predios";
  color: string;
  opacidadDefecto: number;
  /** "imagen" = MapServer /export vía proxy; "vector" = FeatureServer consultado como GeoJSON */
  modo?: "imagen" | "vector";
  /** Campos a pedir/mostrar (solo fuentes vector) */
  campos?: string[];
  /** Municipio al que pertenece la fuente (vacío = cubre todo el departamento o el país) */
  municipio?: MunicipioId;
  /** Linderos servidos desde la base propia (Supabase) en vez del servicio original */
  supabase?: boolean;
  /** Cómo dibujar una fuente vector: solo borde o relleno suave */
  estilo?: "linea" | "relleno";
};

const RETIRO_PBOT =
  "https://services5.arcgis.com/sW8pTuQa4miJB8KJ/arcgis/rest/services/CARTOGRAFÍA_MUNICIPIO_DE_EL_RETIRO_WFL1/FeatureServer";

export const FUENTES: Fuente[] = [
  {
    id: "areas_protegidas",
    nombre: "Áreas protegidas (RUNAP)",
    entidad: "Minambiente / Parques Nacionales",
    cobertura: "Colombia",
    url: "https://geo.minambiente.gov.co/server/rest/services/OTL/OTL_Area_Protegida/MapServer",
    capas: "0",
    tipo: "restriccion",
    color: "#2f8f4e",
    opacidadDefecto: 0.55,
  },
  {
    id: "amenaza_sgc",
    nombre: "Amenaza por movimientos en masa 1:100.000",
    entidad: "Servicio Geológico Colombiano",
    cobertura: "Colombia",
    url: "https://srvags.sgc.gov.co/arcgis/rest/services/Mapa_Nacional_Amenaza_Mov_Masa_100K/Mapa_Nacional_Amenaza_Movimientos_Masa_100K/MapServer",
    tipo: "amenaza",
    color: "#c2410c",
    opacidadDefecto: 0.45,
  },
  {
    id: "precios_upra",
    nombre: "Precios comerciales tierra rural",
    entidad: "UPRA",
    cobertura: "Antioquia (rural)",
    url: "https://geoservicios.upra.gov.co/arcgis/rest/services/mercado_tierras_rurales/rango_precios_antioquia/MapServer",
    tipo: "precio",
    color: "#a16207",
    opacidadDefecto: 0.45,
  },
  {
    id: "catastro_mdl",
    nombre: "Predios (catastro Medellín)",
    entidad: "Alcaldía de Medellín",
    cobertura: "Medellín",
    municipio: "medellin",
    url: "https://www.medellin.gov.co/servidormapas/rest/services/ServiciosCatastro/ide_catastro/MapServer",
    capas: "5",
    tipo: "predios",
    color: "#1d4ed8",
    opacidadDefecto: 0.9,
    modo: "vector",
    estilo: "linea",
    supabase: true,
  },
  {
    id: "catastro_retiro",
    nombre: "Predios (catastro El Retiro)",
    entidad: "Alcaldía de El Retiro",
    cobertura: "El Retiro",
    municipio: "retiro",
    url: "https://services5.arcgis.com/sW8pTuQa4miJB8KJ/arcgis/rest/services/Catastro/FeatureServer",
    capas: "4,5", // 4 = terreno rural, 5 = terreno urbano
    tipo: "predios",
    color: "#0891b2",
    opacidadDefecto: 0.9,
    modo: "vector",
    campos: ["npn"],
    estilo: "linea",
    supabase: true,
  },
  {
    id: "tratamientos_retiro",
    nombre: "Tratamientos urbanísticos y pisos (PBOT)",
    entidad: "Alcaldía de El Retiro",
    cobertura: "El Retiro (urbano)",
    municipio: "retiro",
    url: RETIRO_PBOT,
    capas: "3",
    tipo: "norma",
    color: "#db2777",
    opacidadDefecto: 0.35,
    modo: "vector",
    campos: ["Tratamient", "CODIGO", "NO_PISOS"],
    estilo: "relleno",
  },
  {
    id: "pomca_retiro",
    nombre: "Zonificación ambiental POMCA",
    entidad: "Cornare / Alcaldía de El Retiro",
    cobertura: "El Retiro",
    municipio: "retiro",
    url: RETIRO_PBOT,
    capas: "15",
    tipo: "norma",
    color: "#65a30d",
    opacidadDefecto: 0.3,
    modo: "vector",
    campos: ["ZONIFICACI", "ZON_USO", "SUBZON_USO", "CUENCA"],
    estilo: "relleno",
  },
  {
    id: "amenaza_mdl",
    nombre: "Amenaza movimientos en masa (POT)",
    entidad: "Alcaldía de Medellín",
    cobertura: "Medellín",
    municipio: "medellin",
    url: "https://www.medellin.gov.co/servidormapas/rest/services/ordenamiento_ter/VM_05_Amenazas_Movimientos_Masa/MapServer",
    capas: "2",
    tipo: "amenaza",
    color: "#dc2626",
    opacidadDefecto: 0.45,
  },
  {
    id: "norma_mdl",
    nombre: "Tratamientos y aprovechamientos (POT)",
    entidad: "Alcaldía de Medellín",
    cobertura: "Medellín",
    municipio: "medellin",
    url: "https://www.medellin.gov.co/servidormapas/rest/services/ordenamiento_ter/VM_22_Tratamientos_Urbanos/MapServer",
    capas: "0",
    tipo: "norma",
    color: "#ea580c",
    opacidadDefecto: 0.4,
  },
  {
    id: "suelo_mdl",
    nombre: "Clasificación del suelo (POT)",
    entidad: "Alcaldía de Medellín",
    cobertura: "Medellín",
    municipio: "medellin",
    url: "https://www.medellin.gov.co/servidormapas/rest/services/ordenamiento_ter/VM_02_Clasificacion_Suelo/MapServer",
    capas: "0",
    tipo: "norma",
    color: "#7c3aed",
    opacidadDefecto: 0.4,
  },
];

export const fuentePorId = (id: string) => FUENTES.find((f) => f.id === id);

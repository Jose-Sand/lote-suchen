# Lote Suchen · Antioquia (MVP)

Mapa para encontrar terrenos en Antioquia, revisar sus restricciones con datos públicos y proyectar la obra en 3D.

## Qué hace
1. **Elegir el lote**: tocar un predio del catastro de Medellín o de El Retiro o dibujar el terreno en cualquier parte del departamento.
2. **Diagnóstico preliminar**: cruza el polígono con áreas protegidas (RUNAP), amenaza por movimientos en masa (SGC 1:100.000 y POT de Medellín) y clasificación del suelo (POT Medellín); calcula área, pendiente y altitud con un modelo de elevación de ~30 m.
3. **Precio estimado**: rango de precios de tierra rural de la UPRA (cuando el servicio responde) y valor de referencia por m² que ingresa el usuario.
4. **Proyección de la obra**: pisos, altura, índice de ocupación y retiros → huella, área construida, explanación aproximada y volumen en 3D sobre el terreno.

## Fuentes
Definidas en `lib/fuentes.ts`. Todas se consultan desde el servidor (`app/api/*`) para evitar CORS:
- `/api/tiles/[capa]` – proxy de imágenes (`MapServer/export`).
- `/api/predio` – predio del catastro de Medellín en un punto.
- `/api/analizar` – `identify` del polígono contra cada fuente.

Elevación: AWS Terrain Tiles (Terrarium). Mapa base: Esri World Imagery y OpenStreetMap.

## Desarrollo
```bash
npm install
npm run dev
```

## Pendiente
- PBOT rural de El Retiro (suelos de protección, retiros a quebradas): está en un servidor propio de la alcaldía que no responde desde fuera.
- Catastro departamental (Gerencia de Catastro de Antioquia) para predios fuera de Medellín y El Retiro.
- Rondas hídricas y determinantes de Cornare / Corantioquia.
- Lotes en venta (alianzas con inmobiliarias o publicación directa).

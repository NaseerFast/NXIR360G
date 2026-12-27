import { addProtocol, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';

export type BasemapPreset = 'satellite-hybrid' | 'vector' | 'pmtiles';

export const MAPLIBRE_WORKER_URL = maplibreWorkerUrl;

let workerConfigured = false;

/**
 * Configures MapLibre GL to load its bundled ES module worker from the explicit
 * asset URL emitted by Vite (avoids broken relative lookup inside .vite/deps/).
 */
export function ensureMaplibreWorker(): void {
  if (workerConfigured || typeof window === 'undefined') return;
  try {
    setWorkerUrl(MAPLIBRE_WORKER_URL);
    workerConfigured = true;
  } catch (err) {
    console.warn('MapLibre worker URL configuration skipped:', err);
  }
}

ensureMaplibreWorker();

export const NIGERIA_DEFAULT_VIEW = {
  longitude: 8.6753,
  latitude: 9.082,
  zoom: 5.4,
  pitch: 0,
  bearing: 0,
};

/**
 * Free glyph endpoint hosted by OpenFreeMap (no API key required) so GeoJSON
 * symbol layers (KM chainage markers, cluster counts, corridor labels) render
 * natively across Satellite Hybrid, Engineering Vector, and Offline PMTiles modes.
 */
export const OPENFREEMAP_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

/**
 * Free vector tile style optimized for CAD/polygon inspection & executive printing.
 */
export const ENGINEERING_VECTOR_STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';

/**
 * Free raster tile endpoints for the default Satellite Hybrid basemap.
 * Zero Google Maps or Mapbox API keys required.
 */
export const SATELLITE_HYBRID_STYLE: StyleSpecification = {
  version: 8,
  name: 'NXIR360 Satellite Hybrid',
  glyphs: OPENFREEMAP_GLYPHS_URL,
  sources: {
    'esri-world-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Tiles © Esri — World Imagery',
    },
    'esri-transportation': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Roads © Esri',
    },
    'carto-reference-labels': {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
        'https://b.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
        'https://c.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
        'https://d.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}@2x.png',
      ],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Labels © CARTO © OpenStreetMap',
    },
  },
  layers: [
    {
      id: 'satellite-base',
      type: 'raster',
      source: 'esri-world-imagery',
      minzoom: 0,
      maxzoom: 22,
    },
    {
      id: 'satellite-roads',
      type: 'raster',
      source: 'esri-transportation',
      minzoom: 4,
      maxzoom: 22,
      paint: {
        'raster-opacity': 0.72,
      },
    },
    {
      id: 'satellite-labels',
      type: 'raster',
      source: 'carto-reference-labels',
      minzoom: 3,
      maxzoom: 22,
      paint: {
        'raster-opacity': 0.96,
      },
    },
  ],
};

export const BASEMAP_OPTIONS: {
  id: BasemapPreset;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'satellite-hybrid',
    label: 'Satellite Hybrid',
    shortLabel: 'Satellite',
    description: 'Esri aerial imagery with road corridors and city/LGA labels.',
  },
  {
    id: 'vector',
    label: 'Engineering Vector',
    shortLabel: 'Vector',
    description: 'High-contrast OpenFreeMap style for polygon inspection & print.',
  },
  {
    id: 'pmtiles',
    label: 'Offline PMTiles',
    shortLabel: 'PMTiles',
    description: 'Self-hosted regional .pmtiles vector archive (pmtiles://).',
  },
];

const STORAGE_PMTILES_KEY = 'nxir360_pmtiles_url';
const STORAGE_BASEMAP_KEY = 'nxir360_basemap_preset';

let protocolRegistered = false;

/**
 * Safely registers the pmtiles:// protocol once with MapLibre GL
 * so self-hosted regional Nigeria .pmtiles archives load seamlessly.
 */
export function ensurePmtilesProtocol(): void {
  if (protocolRegistered) return;
  try {
    const protocol = new Protocol();
    addProtocol('pmtiles', protocol.tile);
    protocolRegistered = true;
  } catch (err) {
    console.warn('PMTiles protocol registration skipped:', err);
  }
}

export function getCustomPmtilesUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(STORAGE_PMTILES_KEY);
    if (saved && saved.trim()) return saved.trim();
  }
  return (import.meta.env.VITE_PMTILES_URL as string | undefined)?.trim() || '';
}

export function setCustomPmtilesUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const clean = url.trim();
  if (!clean) {
    localStorage.removeItem(STORAGE_PMTILES_KEY);
  } else {
    localStorage.setItem(STORAGE_PMTILES_KEY, clean);
  }
}

export function getSavedBasemapPreset(): BasemapPreset {
  if (typeof window !== 'undefined') {
    const raw = localStorage.getItem(STORAGE_BASEMAP_KEY);
    if (raw === 'satellite-hybrid' || raw === 'vector' || raw === 'pmtiles') {
      return raw;
    }
    // Migrate legacy OpenFreeMap style keys cleanly to vector mode
    if (raw === 'liberty' || raw === 'positron' || raw === 'bright') {
      return 'vector';
    }
  }
  return 'satellite-hybrid';
}

export function saveBasemapPreset(preset: BasemapPreset): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_BASEMAP_KEY, preset);
}

/**
 * Returns a MapLibre style URL or StyleSpecification object for the chosen basemap preset.
 */
export function resolveMapStyle(
  preset: BasemapPreset,
  pmtilesUrl?: string
): string | StyleSpecification {
  const customUrl = (pmtilesUrl ?? getCustomPmtilesUrl()).trim();

  if (preset === 'pmtiles') {
    if (customUrl) {
      ensurePmtilesProtocol();
      if (customUrl.endsWith('.json')) {
        return customUrl;
      }
      const normalized = customUrl.startsWith('pmtiles://') ? customUrl : `pmtiles://${customUrl}`;
      return {
        version: 8,
        name: 'NXIR360 Offline PMTiles',
        glyphs: OPENFREEMAP_GLYPHS_URL,
        sources: {
          protomaps: {
            type: 'vector',
            url: normalized,
            attribution: '© OpenStreetMap contributors · Protomaps',
          },
        },
        layers: [
          {
            id: 'background',
            type: 'background',
            paint: { 'background-color': '#eef2f6' },
          },
          {
            id: 'earth',
            type: 'fill',
            source: 'protomaps',
            'source-layer': 'earth',
            paint: { 'fill-color': '#f5f7fa' },
          },
          {
            id: 'landuse',
            type: 'fill',
            source: 'protomaps',
            'source-layer': 'landuse',
            paint: { 'fill-color': '#e2e8f0', 'fill-opacity': 0.45 },
          },
          {
            id: 'water',
            type: 'fill',
            source: 'protomaps',
            'source-layer': 'water',
            paint: { 'fill-color': '#bfdbfe' },
          },
          {
            id: 'roads',
            type: 'line',
            source: 'protomaps',
            'source-layer': 'roads',
            paint: { 'line-color': '#94a3b8', 'line-width': 1.25 },
          },
          {
            id: 'boundaries',
            type: 'line',
            source: 'protomaps',
            'source-layer': 'boundaries',
            paint: { 'line-color': '#475569', 'line-width': 1, 'line-dasharray': [2, 2] },
          },
        ],
      };
    }
    // Clean offline fallback vector grid if no .pmtiles URL has been set yet
    return ENGINEERING_VECTOR_STYLE_URL;
  }

  if (preset === 'vector') {
    return ENGINEERING_VECTOR_STYLE_URL;
  }

  return SATELLITE_HYBRID_STYLE;
}

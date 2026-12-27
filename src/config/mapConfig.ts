import { addProtocol, setWorkerUrl, type StyleSpecification } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { Protocol } from 'pmtiles';

export type BasemapPreset = 'liberty' | 'positron' | 'bright' | 'pmtiles';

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
};

/**
 * Free vector tile styles served via OpenFreeMap (https://openfreemap.org) — no API key required.
 */
export const OPENFREEMAP_STYLES: Record<'liberty' | 'positron' | 'bright', string> = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  positron: 'https://tiles.openfreemap.org/styles/positron',
  bright: 'https://tiles.openfreemap.org/styles/bright',
};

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
    const raw = localStorage.getItem(STORAGE_BASEMAP_KEY) as BasemapPreset | null;
    if (raw === 'liberty' || raw === 'positron' || raw === 'bright' || raw === 'pmtiles') {
      return raw;
    }
  }
  return getCustomPmtilesUrl() ? 'pmtiles' : 'liberty';
}

export function saveBasemapPreset(preset: BasemapPreset): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_BASEMAP_KEY, preset);
}

/**
 * Returns a MapLibre style URL or minimal vector style object pointing to a self-hosted PMTiles source.
 */
export function resolveMapStyle(
  preset: BasemapPreset,
  pmtilesUrl?: string
): string | StyleSpecification {
  const customUrl = (pmtilesUrl ?? getCustomPmtilesUrl()).trim();
  if (preset === 'pmtiles' && customUrl) {
    ensurePmtilesProtocol();
    const normalized = customUrl.startsWith('pmtiles://') ? customUrl : `pmtiles://${customUrl}`;
    // If the URL points to a style JSON (not a .pmtiles archive), pass it straight through.
    if (customUrl.endsWith('.json')) {
      return customUrl;
    }
    return {
      version: 8,
      name: 'NXIR360 Protomaps Archive',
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
          id: 'water',
          type: 'fill',
          source: 'protomaps',
          'source-layer': 'water',
          paint: { 'fill-color': '#cbd5e1' },
        },
        {
          id: 'roads',
          type: 'line',
          source: 'protomaps',
          'source-layer': 'roads',
          paint: { 'line-color': '#94a3b8', 'line-width': 1.2 },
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
  const key = preset === 'pmtiles' ? 'liberty' : preset;
  return OPENFREEMAP_STYLES[key];
}

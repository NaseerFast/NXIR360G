import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapLibreMap, {
  FullscreenControl,
  Layer,
  NavigationControl,
  Popup,
  ScaleControl,
  Source,
  type MapLayerMouseEvent,
  type MapRef,
  type ViewStateChangeEvent,
} from 'react-map-gl/maplibre';
import type { GeoJSONSource } from 'maplibre-gl';
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  FileText,
  Globe,
  Layers,
  MapPin,
  MousePointer2,
  Pentagon,
  Ruler,
  Search,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import {
  BASEMAP_OPTIONS,
  MAPLIBRE_WORKER_URL,
  NIGERIA_DEFAULT_VIEW,
  getCustomPmtilesUrl,
  getSavedBasemapPreset,
  resolveMapStyle,
  saveBasemapPreset,
  setCustomPmtilesUrl,
  type BasemapPreset,
} from '../config/mapConfig';
import {
  WORK_ZONE_COLORS,
  buildOverlayFeatureCollections,
  type WorkZoneStage,
} from '../data/gisSiteOverlays';
import {
  computePolygonAreaSqm,
  computePolygonPerimeterMeters,
  computePolylineDistanceMeters,
  computeSegmentLabels,
  formatArea,
  formatCoord6,
  formatDistance,
  type LngLatTuple,
} from '../utils/gisMeasure';
import { formatNaira } from '../utils/calculations';
import { PageHeader, ProgressBar, SafeImage, StatusTag } from './ui/Primitives';

type PinCategory = 'projects' | 'sites' | 'reports' | 'issues' | 'photos';
type MeasureMode = 'none' | 'distance' | 'area';

interface GisPointItem {
  id: string;
  category: PinCategory;
  projectId: string;
  siteId?: string;
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  status: string;
  color: string;
  meta: string;
  imageUrl?: string;
}

const PIN_CATEGORY_META: Record<
  PinCategory,
  { label: string; shortLabel: string; color: string }
> = {
  projects: { label: 'Projects', shortLabel: 'Projects', color: '#0f766e' },
  sites: { label: 'Sites', shortLabel: 'Sites', color: '#0284c7' },
  reports: { label: 'Field Reports', shortLabel: 'Reports', color: '#475569' },
  issues: { label: 'Safety / Critical Issues', shortLabel: 'Issues', color: '#dc2626' },
  photos: { label: 'Verified Photos', shortLabel: 'Photos', color: '#d97706' },
};

const WORK_ZONE_STAGES: WorkZoneStage[] = ['Cleared', 'Earthworks', 'Structural', 'Completed'];

function statusPinColor(status: string, category: PinCategory): string {
  const s = (status || '').toLowerCase();
  if (category === 'issues') {
    if (s.includes('critical') || s.includes('overdue') || s.includes('high')) return '#dc2626';
    return '#ea580c';
  }
  if (category === 'photos') {
    if (s.includes('verified')) return '#0f766e';
    if (s.includes('clarification') || s.includes('pending')) return '#d97706';
    return '#b91c1c';
  }
  if (s.includes('healthy') || s.includes('verified') || s.includes('completed') || s === 'active') {
    return category === 'sites' ? '#0284c7' : '#0f766e';
  }
  if (
    s.includes('attention') ||
    s.includes('pending') ||
    s.includes('submitted') ||
    s.includes('review') ||
    s.includes('mobilising') ||
    s.includes('clarification')
  ) {
    return '#d97706';
  }
  return '#dc2626';
}

function detectWebGL2Support(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    return true;
  } catch {
    return false;
  }
}

function FallbackSvgGisMap({
  items,
  selectedId,
  onSelect,
  onOpenWorkspace,
  activeItem,
  activeMetrics,
  reason,
}: {
  items: GisPointItem[];
  selectedId: string | null;
  onSelect: (item: GisPointItem) => void;
  onOpenWorkspace: (item: GisPointItem) => void;
  activeItem?: GisPointItem;
  activeMetrics?: { physicalProgress: number; plannedProgress: number; healthScore: number };
  reason: string;
}) {
  // Default bounding box covering Nigeria (2.6°E–14.8°E, 4.1°N–13.9°N), expanding if pins sit outside
  const bounds = useMemo(() => {
    let minLng = 2.6;
    let maxLng = 14.8;
    let minLat = 4.1;
    let maxLat = 13.9;
    items.forEach((pt) => {
      if (pt.lng < minLng) minLng = pt.lng - 0.5;
      if (pt.lng > maxLng) maxLng = pt.lng + 0.5;
      if (pt.lat < minLat) minLat = pt.lat - 0.5;
      if (pt.lat > maxLat) maxLat = pt.lat + 0.5;
    });
    return { minLng, maxLng, minLat, maxLat };
  }, [items]);

  const width = 800;
  const height = 520;
  const pad = 42;
  const project = (lng: number, lat: number) => {
    const x = pad + ((lng - bounds.minLng) / Math.max(0.01, bounds.maxLng - bounds.minLng)) * (width - pad * 2);
    const y = height - pad - ((lat - bounds.minLat) / Math.max(0.01, bounds.maxLat - bounds.minLat)) * (height - pad * 2);
    return { x, y };
  };

  // Approximate reference grid lines (every 2°)
  const lngLines = [];
  for (let g = Math.ceil(bounds.minLng / 2) * 2; g <= bounds.maxLng; g += 2) lngLines.push(g);
  const latLines = [];
  for (let g = Math.ceil(bounds.minLat / 2) * 2; g <= bounds.maxLat; g += 2) latLines.push(g);

  return (
    <div className="w-full h-full bg-slate-900 text-slate-100 relative flex flex-col">
      <div className="px-4 py-2.5 bg-slate-800/95 border-b border-slate-700 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="truncate text-slate-200">{reason}</span>
        </div>
        <span className="text-[11px] font-mono text-slate-400 shrink-0">
          {items.length} pin{items.length === 1 ? '' : 's'} plotted
        </span>
      </div>

      <div className="flex-1 relative overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full block"
          role="img"
          aria-label="Fallback coordinate plot of active projects and sites"
        >
          <rect width={width} height={height} fill="#0f172a" />
          {/* Lat/Lng graticule */}
          {lngLines.map((lng) => {
            const p1 = project(lng, bounds.minLat);
            const p2 = project(lng, bounds.maxLat);
            return (
              <g key={`lng-${lng}`}>
                <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#1e293b" strokeWidth="1" />
                <text x={p1.x} y={height - 14} fill="#64748b" fontSize="10" textAnchor="middle" fontFamily="monospace">
                  {lng}°E
                </text>
              </g>
            );
          })}
          {latLines.map((lat) => {
            const p1 = project(bounds.minLng, lat);
            const p2 = project(bounds.maxLng, lat);
            return (
              <g key={`lat-${lat}`}>
                <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#1e293b" strokeWidth="1" />
                <text x={10} y={p1.y + 3} fill="#64748b" fontSize="10" fontFamily="monospace">
                  {lat}°N
                </text>
              </g>
            );
          })}

          {/* Reference city labels for orientation */}
          {[
            { name: 'Abuja', lng: 7.4951, lat: 9.0579 },
            { name: 'Lagos', lng: 3.3792, lat: 6.5244 },
            { name: 'Kano', lng: 8.5167, lat: 12.0022 },
            { name: 'Port Harcourt', lng: 7.0134, lat: 4.8156 },
            { name: 'Enugu', lng: 7.5105, lat: 6.4584 },
          ].map((city) => {
            const pt = project(city.lng, city.lat);
            return (
              <g key={city.name} opacity="0.55">
                <circle cx={pt.x} cy={pt.y} r="2.2" fill="#94a3b8" />
                <text x={pt.x + 6} y={pt.y + 3} fill="#94a3b8" fontSize="10" fontFamily="sans-serif">
                  {city.name}
                </text>
              </g>
            );
          })}

          {/* Plotted project/site/report/issue/photo pins */}
          {items.map((item) => {
            const pt = project(item.lng, item.lat);
            const isSelected = item.id === selectedId;
            return (
              <g
                key={`${item.category}-${item.id}`}
                onClick={() => onSelect(item)}
                style={{ cursor: 'pointer' }}
              >
                {isSelected && (
                  <circle cx={pt.x} cy={pt.y} r="15" fill={item.color} opacity="0.28" />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 9 : 6.5}
                  fill={item.color}
                  stroke="#ffffff"
                  strokeWidth={isSelected ? 2.5 : 1.6}
                />
                {item.category === 'projects' && (
                  <text
                    x={pt.x}
                    y={pt.y - 11}
                    fill="#f8fafc"
                    fontSize="10"
                    fontWeight="600"
                    textAnchor="middle"
                    fontFamily="monospace"
                  >
                    {item.subtitle.split(' · ')[0]}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {activeItem && (
          <div className="absolute top-3 right-3 w-[240px] sm:w-[270px] bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 p-3.5 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  {PIN_CATEGORY_META[activeItem.category].label} · {activeItem.status}
                </div>
                <h4 className="text-xs font-bold text-slate-900 leading-snug mt-0.5 line-clamp-2">
                  {activeItem.title}
                </h4>
              </div>
            </div>
            <div className="text-[11px] text-slate-600">{activeItem.subtitle}</div>
            <div className="text-[10px] font-mono tabular-nums bg-slate-50 border border-slate-200 rounded px-2 py-1 text-slate-700">
              {formatCoord6(activeItem.lat)}, {formatCoord6(activeItem.lng)}
            </div>
            {activeMetrics && (
              <ProgressBar
                actual={activeMetrics.physicalProgress}
                planned={activeMetrics.plannedProgress}
                showLabels
              />
            )}
            <button
              type="button"
              onClick={() => onOpenWorkspace(activeItem)}
              className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              Open Project Workspace
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function GisMapView() {
  const {
    projects,
    sites,
    fieldReports,
    issues,
    evidence,
    projectMetricsMap,
    selectedProjectId,
    navigate,
  } = useApp();
  const { activeTenant, terms } = useTenant();
  const mapRef = useRef<MapRef | null>(null);

  // Basemap & PMTiles state
  const [basemap, setBasemap] = useState<BasemapPreset>(() => getSavedBasemapPreset());
  const [pmtilesUrl, setPmtilesUrl] = useState<string>(() => getCustomPmtilesUrl());
  const [pmtilesDraft, setPmtilesDraft] = useState<string>(() => getCustomPmtilesUrl());
  const [pmtilesSavedNotice, setPmtilesSavedNotice] = useState('');

  // Floating panel & layer controls
  const [panelOpen, setPanelOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 1024
  );
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [showZones, setShowZones] = useState(true);
  const [showCorridors, setShowCorridors] = useState(true);
  const [showDroneOrtho, setShowDroneOrtho] = useState(true);
  const [orthoOpacity, setOrthoOpacity] = useState(82);

  // Visible pin layers (multi-select for rich clustered overlay)
  const [visibleLayers, setVisibleLayers] = useState<Record<PinCategory, boolean>>({
    projects: true,
    sites: true,
    reports: false,
    issues: true,
    photos: true,
  });

  // Left list panel filter state
  const [listTab, setListTab] = useState<PinCategory>('projects');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [listCompact, setListCompact] = useState(false);
  const [listDisplayLimit, setListDisplayLimit] = useState(40);
  const [selectedId, setSelectedId] = useState<string | null>(selectedProjectId);

  // Live cursor & viewport telemetry readout
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [viewMeta, setViewMeta] = useState<{ zoom: number; pitch: number; bearing: number }>({
    zoom: activeTenant.defaultMapCenter?.zoom ?? NIGERIA_DEFAULT_VIEW.zoom,
    pitch: 0,
    bearing: 0,
  });
  const [isHoveringFeature, setIsHoveringFeature] = useState(false);

  // Interactive spatial measurement tool state
  const [measureMode, setMeasureMode] = useState<MeasureMode>('none');
  const [measurePoints, setMeasurePoints] = useState<LngLatTuple[]>([]);

  // Graceful fallback when browser/device does not expose WebGL2
  const [webgl2Available] = useState<boolean>(() => detectWebGL2Support());
  const [mapRuntimeError, setMapRuntimeError] = useState<string | null>(null);

  const mapStyle = useMemo(() => resolveMapStyle(basemap, pmtilesUrl), [basemap, pmtilesUrl]);
  const isLightMap = basemap === 'vector' || (basemap === 'pmtiles' && Boolean(pmtilesUrl));

  // Filter projects by region first
  const regions = useMemo(
    () => Array.from(new Set(projects.map((p) => p.state))).sort(),
    [projects]
  );

  const filteredProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          (regionFilter === 'ALL' || p.state === regionFilter) &&
          Number.isFinite(p.latitude) &&
          Number.isFinite(p.longitude)
      ),
    [projects, regionFilter]
  );

  const allowedProjectIds = useMemo(
    () => new Set(filteredProjects.map((p) => p.id)),
    [filteredProjects]
  );

  // Engineering GeoJSON Overlays + Drone Orthomosaics
  const overlays = useMemo(
    () => buildOverlayFeatureCollections(filteredProjects),
    [filteredProjects]
  );

  // Latest verified photo thumbnail per project for rich popups
  const latestPhotoByProject = useMemo(() => {
    const map: Record<string, string> = {};
    const sorted = [...evidence].sort((a, b) =>
      `${b.captureDate} ${b.captureTime}`.localeCompare(`${a.captureDate} ${a.captureTime}`)
    );
    sorted.forEach((ev) => {
      if (!ev.imageUrl) return;
      if (ev.verificationStatus === 'Verified' && !map[ev.projectId]) {
        map[ev.projectId] = ev.imageUrl;
      }
    });
    // Fallback to any photo if no verified one exists yet
    sorted.forEach((ev) => {
      if (ev.imageUrl && !map[ev.projectId]) {
        map[ev.projectId] = ev.imageUrl;
      }
    });
    return map;
  }, [evidence]);

  // Build unified catalog of mappable points across all 5 categories
  const allPointsByCategory = useMemo(() => {
    const projectLookup = new Map(projects.map((p) => [p.id, p]));
    const siteLookup = new Map(sites.map((s) => [s.id, s]));

    const projectItems: GisPointItem[] = filteredProjects.map((p) => {
      const m = projectMetricsMap[p.id];
      const badge = m?.healthLevel || p.status;
      return {
        id: p.id,
        category: 'projects',
        projectId: p.id,
        lat: p.latitude,
        lng: p.longitude,
        title: p.name,
        subtitle: `${p.code} · ${p.state} / ${p.lga}`,
        status: badge,
        color: statusPinColor(badge, 'projects'),
        meta: `Progress ${m?.physicalProgress ?? 0}% · Health ${m?.healthScore ?? '—'}/100 · ${formatNaira(p.contractValue, true)}`,
        imageUrl: latestPhotoByProject[p.id],
      };
    });

    const siteItems: GisPointItem[] = sites
      .filter(
        (s) =>
          allowedProjectIds.has(s.projectId) &&
          Number.isFinite(s.latitude) &&
          Number.isFinite(s.longitude)
      )
      .map((s) => {
        const p = projectLookup.get(s.projectId);
        return {
          id: s.id,
          category: 'sites',
          projectId: s.projectId,
          siteId: s.id,
          lat: s.latitude,
          lng: s.longitude,
          title: s.name,
          subtitle: `${p?.code || 'Site'} · ${s.state} / ${s.lga}`,
          status: s.siteStatus,
          color: statusPinColor(s.siteStatus, 'sites'),
          meta: `Last report: ${s.lastReportDate || 'None logged'}`,
          imageUrl: latestPhotoByProject[s.projectId],
        };
      });

    const reportItems: GisPointItem[] = fieldReports
      .filter(
        (r) =>
          allowedProjectIds.has(r.projectId) &&
          Number.isFinite(r.gpsLat) &&
          Number.isFinite(r.gpsLng)
      )
      .map((r) => ({
        id: r.id,
        category: 'reports',
        projectId: r.projectId,
        siteId: r.siteId,
        lat: Number(r.gpsLat),
        lng: Number(r.gpsLng),
        title: r.siteName || r.projectName,
        subtitle: `${r.reportDate} · ${r.reporterName}`,
        status: r.submissionStatus,
        color: statusPinColor(r.submissionStatus, 'reports'),
        meta: `${r.weather} · Labour ${r.labourCount}${r.gpsAccuracy ? ` · ±${r.gpsAccuracy}m GPS` : ''}`,
        imageUrl: latestPhotoByProject[r.projectId],
      }));

    // Anchor issues to their site GPS (with a tiny deterministic jitter so co-located pins stay distinct)
    const issueItems: GisPointItem[] = issues
      .filter(
        (iss) =>
          allowedProjectIds.has(iss.projectId) &&
          iss.status !== 'Closed' &&
          iss.status !== 'Resolved'
      )
      .map((iss, idx): GisPointItem | null => {
        const s = siteLookup.get(iss.siteId);
        const p = projectLookup.get(iss.projectId);
        const baseLat = s?.latitude ?? p?.latitude;
        const baseLng = s?.longitude ?? p?.longitude;
        if (!Number.isFinite(baseLat) || !Number.isFinite(baseLng)) return null;
        // Slight offset (~35-65m) so issue pins sit clearly beside the primary site marker
        const angle = (idx * 1.9 + 0.6) % (Math.PI * 2);
        const jitterLat = (baseLat as number) + Math.sin(angle) * 0.00055;
        const jitterLng = (baseLng as number) + Math.cos(angle) * 0.00062;
        return {
          id: iss.id,
          category: 'issues',
          projectId: iss.projectId,
          siteId: iss.siteId,
          lat: jitterLat,
          lng: jitterLng,
          title: iss.description,
          subtitle: `${p?.code || ''} · ${s?.name || 'Site'}`,
          status: `${iss.priority} · ${iss.status}`,
          color: statusPinColor(`${iss.priority} ${iss.status}`, 'issues'),
          meta: `Due ${iss.dueDate} · Owner: ${iss.ownerName}`,
          imageUrl: latestPhotoByProject[iss.projectId],
        };
      })
      .filter((x): x is GisPointItem => x !== null);

    const photoItems: GisPointItem[] = evidence
      .filter(
        (ev) =>
          allowedProjectIds.has(ev.projectId) &&
          Number.isFinite(ev.gpsLat) &&
          Number.isFinite(ev.gpsLng)
      )
      .map((ev, idx) => {
        const p = projectLookup.get(ev.projectId);
        // Tiny deterministic offset (~25m) so verified photos don't stack directly underneath report pins
        const angle = (idx * 2.1 + 1.8) % (Math.PI * 2);
        return {
          id: ev.id,
          category: 'photos',
          projectId: ev.projectId,
          siteId: ev.siteId,
          lat: Number(ev.gpsLat) + Math.sin(angle) * 0.00028,
          lng: Number(ev.gpsLng) + Math.cos(angle) * 0.00032,
          title: ev.title,
          subtitle: `${p?.code || ''} · ${ev.activityName}`,
          status: ev.verificationStatus,
          color: statusPinColor(ev.verificationStatus, 'photos'),
          meta: `${ev.captureDate} ${ev.captureTime} · ${ev.uploaderName}`,
          imageUrl: ev.imageUrl,
        };
      });

    return {
      projects: projectItems,
      sites: siteItems,
      reports: reportItems,
      issues: issueItems,
      photos: photoItems,
    };
  }, [
    projects,
    sites,
    fieldReports,
    issues,
    evidence,
    filteredProjects,
    allowedProjectIds,
    projectMetricsMap,
    latestPhotoByProject,
  ]);

  const itemLookup = useMemo(() => {
    const dict: Record<string, GisPointItem> = {};
    (Object.keys(allPointsByCategory) as PinCategory[]).forEach((cat) => {
      allPointsByCategory[cat].forEach((item) => {
        dict[item.id] = item;
      });
    });
    return dict;
  }, [allPointsByCategory]);

  // GeoJSON FeatureCollection for all currently enabled pin layers (fed into MapLibre cluster source)
  const clusteredPointsGeoJson = useMemo<FeatureCollection<Point>>(() => {
    const features: Feature<Point>[] = [];
    (Object.keys(visibleLayers) as PinCategory[]).forEach((cat) => {
      if (!visibleLayers[cat]) return;
      allPointsByCategory[cat].forEach((item) => {
        features.push({
          type: 'Feature',
          properties: {
            id: item.id,
            category: item.category,
            projectId: item.projectId,
            title: item.title,
            shortLabel: item.category === 'projects' ? item.subtitle.split(' · ')[0] : '',
            status: item.status,
            color: item.color,
            isSelected: item.id === selectedId ? 1 : 0,
          },
          geometry: {
            type: 'Point',
            coordinates: [item.lng, item.lat],
          },
        });
      });
    });
    return { type: 'FeatureCollection', features };
  }, [allPointsByCategory, visibleLayers, selectedId]);

  const visibleFallbackItems = useMemo(() => {
    const out: GisPointItem[] = [];
    (Object.keys(visibleLayers) as PinCategory[]).forEach((cat) => {
      if (!visibleLayers[cat]) return;
      allPointsByCategory[cat].forEach((item) => out.push(item));
    });
    return out;
  }, [allPointsByCategory, visibleLayers]);

  // Synchronized left list panel items
  const listItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const base = allPointsByCategory[listTab];
    if (!q) return base;
    return base.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.status.toLowerCase().includes(q)
    );
  }, [allPointsByCategory, listTab, searchQuery]);

  useEffect(() => {
    setListDisplayLimit(40);
  }, [listTab, regionFilter, searchQuery]);

  const activeItem = selectedId ? itemLookup[selectedId] : undefined;
  const activeOrtho = activeItem ? overlays.orthoByProjectId[activeItem.projectId] : undefined;
  const activeMetrics = activeItem ? projectMetricsMap[activeItem.projectId] : undefined;

  // Measurement GeoJSON layers
  const measureLineGeoJson = useMemo<FeatureCollection<LineString>>(() => {
    if (measurePoints.length < 2) return { type: 'FeatureCollection', features: [] };
    const coords =
      measureMode === 'area' && measurePoints.length >= 3
        ? [...measurePoints, measurePoints[0]]
        : measurePoints;
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: coords },
        },
      ],
    };
  }, [measurePoints, measureMode]);

  const measurePolygonGeoJson = useMemo<FeatureCollection<Polygon>>(() => {
    if (measureMode !== 'area' || measurePoints.length < 3) {
      return { type: 'FeatureCollection', features: [] };
    }
    return {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: {},
          geometry: { type: 'Polygon', coordinates: [[...measurePoints, measurePoints[0]]] },
        },
      ],
    };
  }, [measurePoints, measureMode]);

  const measureVerticesGeoJson = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: measurePoints.map((pt, idx) => ({
        type: 'Feature',
        properties: { index: idx + 1 },
        geometry: { type: 'Point', coordinates: pt },
      })),
    }),
    [measurePoints]
  );

  const measureSegmentLabelsGeoJson = useMemo<FeatureCollection<Point>>(() => {
    const pts =
      measureMode === 'area' && measurePoints.length >= 3
        ? [...measurePoints, measurePoints[0]]
        : measurePoints;
    const segments = computeSegmentLabels(pts);
    return {
      type: 'FeatureCollection',
      features: segments.map((s) => ({
        type: 'Feature',
        properties: { label: s.label },
        geometry: { type: 'Point', coordinates: s.midpoint },
      })),
    };
  }, [measurePoints, measureMode]);

  const totalDistanceM = useMemo(
    () =>
      measureMode === 'area'
        ? computePolygonPerimeterMeters(measurePoints)
        : computePolylineDistanceMeters(measurePoints),
    [measurePoints, measureMode]
  );

  const totalAreaSqm = useMemo(
    () => (measureMode === 'area' ? computePolygonAreaSqm(measurePoints) : 0),
    [measurePoints, measureMode]
  );

  // Camera flight helpers
  const flyToFootprint = useCallback((lng: number, lat: number, zoom = 16, pitch = 35) => {
    mapRef.current?.flyTo({
      center: [lng, lat],
      zoom,
      pitch,
      bearing: pitch > 0 ? -12 : 0,
      duration: 1150,
      essential: true,
    });
  }, []);

  const handleResetView = useCallback(() => {
    setSelectedId(null);
    const center = activeTenant.defaultMapCenter || NIGERIA_DEFAULT_VIEW;
    mapRef.current?.flyTo({
      center: [center.longitude, center.latitude],
      zoom: center.zoom,
      pitch: 0,
      bearing: 0,
      duration: 950,
      essential: true,
    });
  }, [activeTenant.defaultMapCenter]);

  const handleSelectItem = useCallback(
    (item: GisPointItem) => {
      setSelectedId(item.id);
      if (!visibleLayers[item.category]) {
        setVisibleLayers((prev) => ({ ...prev, [item.category]: true }));
      }
      flyToFootprint(item.lng, item.lat, 16, 35);
    },
    [flyToFootprint, visibleLayers]
  );

  // Sync deep-linked project selection or tenant switch
  useEffect(() => {
    if (selectedProjectId && projects.some((p) => p.id === selectedProjectId)) {
      const target = projects.find((p) => p.id === selectedProjectId);
      setRegionFilter('ALL');
      setListTab('projects');
      setSelectedId(selectedProjectId);
      setVisibleLayers((prev) => ({ ...prev, projects: true }));
      if (target && Number.isFinite(target.latitude) && Number.isFinite(target.longitude)) {
        flyToFootprint(target.longitude, target.latitude, 16, 35);
      }
    } else if (!selectedProjectId) {
      setSelectedId(null);
      const center = activeTenant.defaultMapCenter || NIGERIA_DEFAULT_VIEW;
      mapRef.current?.flyTo({
        center: [center.longitude, center.latitude],
        zoom: center.zoom,
        pitch: 0,
        bearing: 0,
        duration: 850,
        essential: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, activeTenant.id]);

  // 3D Pitch / Tilt toggle button (0° ↔ 45° ↔ 60°)
  const handleTogglePitch = () => {
    const map = mapRef.current;
    if (!map) return;
    const nextPitch = viewMeta.pitch < 20 ? 45 : viewMeta.pitch < 52 ? 60 : 0;
    map.easeTo({
      pitch: nextPitch,
      bearing: nextPitch > 0 ? viewMeta.bearing || -15 : 0,
      duration: 600,
    });
  };

  const handleBasemapChange = (next: BasemapPreset) => {
    setBasemap(next);
    saveBasemapPreset(next);
    setPmtilesSavedNotice('');
  };

  const handleApplyPmtilesUrl = () => {
    const trimmed = pmtilesDraft.trim();
    setCustomPmtilesUrl(trimmed);
    setPmtilesUrl(trimmed);
    setBasemap('pmtiles');
    saveBasemapPreset('pmtiles');
    setPmtilesSavedNotice(trimmed ? 'Archive applied' : 'Reset to default vector fallback');
  };

  const handleMeasureModeChange = (mode: MeasureMode) => {
    setMeasureMode(mode);
    setMeasurePoints([]);
  };

  // Unified map click handler (supports measurement points, cluster expansion, and feature selection)
  const handleMapClick = (e: MapLayerMouseEvent) => {
    if (measureMode !== 'none') {
      const nextPt: LngLatTuple = [e.lngLat.lng, e.lngLat.lat];
      setMeasurePoints((prev) => [...prev, nextPt]);
      return;
    }

    const clickedFeature = e.features?.[0];
    if (!clickedFeature) {
      return;
    }

    if (clickedFeature.layer.id === 'gis-clusters') {
      const clusterId = clickedFeature.properties?.cluster_id as number | undefined;
      const source = mapRef.current?.getSource('gis-points') as GeoJSONSource | undefined;
      if (clusterId !== undefined && source && clickedFeature.geometry.type === 'Point') {
        const coords = clickedFeature.geometry.coordinates as [number, number];
        source
          .getClusterExpansionZoom(clusterId)
          .then((zoom) => {
            mapRef.current?.easeTo({
              center: coords,
              zoom: Math.min(18, zoom + 0.5),
              duration: 600,
            });
          })
          .catch(() => {
            mapRef.current?.easeTo({ center: coords, zoom: viewMeta.zoom + 2, duration: 500 });
          });
      }
      return;
    }

    if (clickedFeature.layer.id === 'gis-unclustered-point') {
      const id = clickedFeature.properties?.id as string | undefined;
      if (id && itemLookup[id]) {
        handleSelectItem(itemLookup[id]);
      }
      return;
    }

    if (clickedFeature.layer.id === 'gis-zone-fill' || clickedFeature.layer.id === 'gis-boundary-line') {
      const pId = clickedFeature.properties?.projectId as string | undefined;
      if (pId && itemLookup[pId]) {
        handleSelectItem(itemLookup[pId]);
      }
    }
  };

  const handleMapMove = (e: ViewStateChangeEvent) => {
    setViewMeta({
      zoom: e.viewState.zoom,
      pitch: e.viewState.pitch,
      bearing: e.viewState.bearing,
    });
  };

  const interactiveLayerIds = useMemo(() => {
    if (measureMode !== 'none') return [];
    const ids = ['gis-clusters', 'gis-unclustered-point'];
    if (showZones) ids.push('gis-zone-fill');
    return ids;
  }, [measureMode, showZones]);

  const activeBasemapLabel =
    BASEMAP_OPTIONS.find((b) => b.id === basemap)?.label || 'Satellite Hybrid';

  const initialView = activeTenant.defaultMapCenter || NIGERIA_DEFAULT_VIEW;

  return (
    <div className="space-y-4">
      <PageHeader
        title="GIS Project Monitor"
        subtitle={`Satellite hybrid & vector infrastructure map with site polygons, drone orthomosaics, and spatial measurement — ${activeTenant.name}.`}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={regionFilter}
              onChange={(e) => {
                setRegionFilter(e.target.value);
                setSelectedId(null);
              }}
              className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800"
              aria-label={`Filter map by ${terms.regionUnitLabel}`}
            >
              <option value="ALL">{terms.stateLabelAll}</option>
              {regions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              title="Reset map to tenant portfolio view"
            >
              <Crosshair className="w-3.5 h-3.5 text-slate-600" />
              Reset View
            </button>
          </div>
        }
      />

      <div className="grid lg:grid-cols-12 gap-4 items-stretch">
        {/* Synchronized Left List Panel */}
        <aside aria-label="Map alternative project and evidence list" className="lg:col-span-4 order-2 lg:order-1 bg-white border border-slate-200 rounded-xl flex flex-col h-[420px] sm:h-[520px] lg:h-[680px] overflow-hidden">
          <div className="p-3 border-b border-slate-200 space-y-2.5 shrink-0">
            {/* Search input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search ${listTab}...`}
                className="w-full h-9 pl-8 pr-8 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setListCompact((value) => !value)}
              className="min-h-[36px] w-full px-3 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-white cursor-pointer"
              aria-pressed={listCompact}
            >
              {listCompact ? 'Show List Details' : 'Compact List'}
            </button>

            {/* Category filter tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(['projects', 'sites', 'reports', 'issues', 'photos'] as PinCategory[]).map(
                (cat) => {
                  const count = allPointsByCategory[cat].length;
                  const active = listTab === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setListTab(cat)}
                      aria-pressed={active}
                      className={`px-2 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {PIN_CATEGORY_META[cat].shortLabel}{' '}
                      <span className="font-mono tabular-nums text-[10px] text-slate-400">
                        {count}
                      </span>
                    </button>
                  );
                }
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-200">
            {listItems.slice(0, listDisplayLimit).map((item) => {
              const projMetrics = projectMetricsMap[item.projectId];
              const isSelected = selectedId === item.id;
              return (
                <div
                  key={`${item.category}-${item.id}`}
                  className={`${listCompact ? 'p-2.5 space-y-1.5' : 'p-3.5 space-y-2'} transition-colors ${
                    isSelected ? 'bg-amber-50/65' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="text-left font-semibold text-xs text-slate-900 hover:text-amber-800 cursor-pointer leading-snug line-clamp-2"
                    >
                      {item.title}
                    </button>
                    <StatusTag label={item.status.split(' · ')[0]} className="text-[10px] px-1.5 py-0.5" />
                  </div>
                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 truncate">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    <span className="truncate">{item.subtitle}</span>
                  </div>
                  {!listCompact && (
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      {formatCoord6(item.lat)}, {formatCoord6(item.lng)}
                    </div>
                  )}
                  {!listCompact && listTab === 'projects' && projMetrics && (
                    <ProgressBar
                      actual={projMetrics.physicalProgress}
                      planned={projMetrics.plannedProgress}
                      showLabels
                    />
                  )}
                  <div className="flex items-center justify-between pt-0.5">
                    {!listCompact && (
                      <button
                        type="button"
                        onClick={() => handleSelectItem(item)}
                        className="text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                      >
                        Fly to footprint
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        item.siteId && item.category === 'sites'
                          ? navigate('site-details', {
                              projectId: item.projectId,
                              siteId: item.siteId,
                            })
                          : navigate('project-details', { projectId: item.projectId })
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                    >
                      Open {item.category === 'sites' ? 'Site' : 'Workspace'}
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              );
            })}
            {listItems.length > listDisplayLimit && (
              <button
                type="button"
                onClick={() => setListDisplayLimit((limit) => limit + 40)}
                className="min-h-[44px] mx-3 my-2 w-[calc(100%-1.5rem)] text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-white cursor-pointer"
              >
                Load 40 more ({listItems.length - listDisplayLimit} remaining)
              </button>
            )}
            {listItems.length === 0 && (
              <div className="p-8 text-center text-xs text-slate-500">
                No {PIN_CATEGORY_META[listTab].label.toLowerCase()} match your current filter.
              </div>
            )}
          </div>
        </aside>

        {/* Expansive MapLibre GL GIS Canvas (with interactive SVG fallback when WebGL2 is unavailable) */}
        <section aria-label="Interactive GIS map; use the adjacent list for a keyboard-readable alternative" className="lg:col-span-8 order-1 lg:order-2 bg-slate-900 border border-slate-200 rounded-xl overflow-hidden relative h-[460px] sm:h-[580px] lg:h-[680px]">
          {!webgl2Available || mapRuntimeError ? (
            <FallbackSvgGisMap
              items={visibleFallbackItems}
              selectedId={selectedId}
              onSelect={handleSelectItem}
              onOpenWorkspace={(item) =>
                item.siteId && item.category === 'sites'
                  ? navigate('site-details', { projectId: item.projectId, siteId: item.siteId })
                  : navigate('project-details', { projectId: item.projectId })
              }
              activeItem={activeItem}
              activeMetrics={activeMetrics}
              reason={
                mapRuntimeError
                  ? `Interactive 3D map paused (${mapRuntimeError}). Showing 2D coordinate view.`
                  : 'WebGL2 is unavailable in this browser. Showing 2D interactive coordinate map.'
              }
            />
          ) : (
          <MapLibreMap
            ref={mapRef}
            onError={(evt) => {
              const errMsg = evt?.error?.message || '';
              if (/webgl|gpu|context/i.test(errMsg)) {
                setMapRuntimeError('WebGL2 unavailable');
              }
            }}
            initialViewState={{
              longitude: initialView.longitude,
              latitude: initialView.latitude,
              zoom: initialView.zoom,
              pitch: 0,
              bearing: 0,
            }}
            maxPitch={60}
            mapStyle={mapStyle}
            workerUrl={MAPLIBRE_WORKER_URL}
            style={{ width: '100%', height: '100%' }}
            attributionControl={{ compact: true }}
            interactiveLayerIds={interactiveLayerIds}
            cursor={
              measureMode !== 'none'
                ? 'crosshair'
                : isHoveringFeature
                ? 'pointer'
                : 'grab'
            }
            onClick={handleMapClick}
            onMove={handleMapMove}
            onMouseMove={(e) => {
              setCursorCoords({ lat: e.lngLat.lat, lng: e.lngLat.lng });
              setIsHoveringFeature(Boolean(e.features && e.features.length > 0));
            }}
            onMouseLeave={() => {
              setCursorCoords(null);
              setIsHoveringFeature(false);
            }}
          >
            {/* Native MapLibre Controls (Top-Right & Bottom-Right) */}
            <NavigationControl
              position="top-right"
              showCompass
              showZoom
              visualizePitch
            />
            <FullscreenControl position="top-right" />
            <ScaleControl position="bottom-right" unit="metric" maxWidth={130} />

            {/* 1. Georeferenced Drone Orthomosaic Overlays (Image Sources) */}
            {showDroneOrtho &&
              overlays.orthos.map((ortho) => (
                <Source
                  key={ortho.id}
                  id={ortho.id}
                  type="image"
                  url={ortho.url}
                  coordinates={ortho.coordinates}
                >
                  <Layer
                    id={`${ortho.id}-layer`}
                    type="raster"
                    minzoom={10}
                    paint={{
                      'raster-opacity': Math.max(0, Math.min(1, orthoOpacity / 100)),
                      'raster-fade-duration': 180,
                    }}
                  />
                </Source>
              ))}

            {/* 2. Work-Zone Stage Polygons */}
            {showZones && (
              <Source id="gis-zones" type="geojson" data={overlays.zones}>
                <Layer
                  id="gis-zone-fill"
                  type="fill"
                  paint={{
                    'fill-color': ['get', 'color'],
                    'fill-opacity': isLightMap ? 0.34 : 0.28,
                  }}
                />
                <Layer
                  id="gis-zone-outline"
                  type="line"
                  paint={{
                    'line-color': ['get', 'stroke'],
                    'line-width': 1.4,
                    'line-opacity': 0.9,
                  }}
                />
              </Source>
            )}

            {/* 3. Site Boundary Perimeters (Dashed Halo + Core Line) */}
            {showBoundaries && (
              <Source id="gis-boundaries" type="geojson" data={overlays.boundaries}>
                <Layer
                  id="gis-boundary-halo"
                  type="line"
                  paint={{
                    'line-color': isLightMap ? '#ffffff' : '#0f172a',
                    'line-width': 4,
                    'line-opacity': 0.65,
                  }}
                />
                <Layer
                  id="gis-boundary-line"
                  type="line"
                  paint={{
                    'line-color': isLightMap ? '#0f172a' : '#fef3c7',
                    'line-width': 2.2,
                    'line-dasharray': [3, 2],
                  }}
                />
              </Source>
            )}

            {/* 4. Road & Bridge Corridor Centerline Alignments */}
            {showCorridors && (
              <Source id="gis-corridors" type="geojson" data={overlays.corridors}>
                <Layer
                  id="gis-corridor-halo"
                  type="line"
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{
                    'line-color': '#0f172a',
                    'line-width': 5,
                    'line-opacity': 0.55,
                  }}
                />
                <Layer
                  id="gis-corridor-line"
                  type="line"
                  layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                  paint={{
                    'line-color': '#f59e0b',
                    'line-width': 2.6,
                    'line-dasharray': [2, 1.5],
                  }}
                />
              </Source>
            )}

            {/* 5. KM Chainage Station Markers (Visible on corridor zoom) */}
            {showCorridors && (
              <Source id="gis-chainages" type="geojson" data={overlays.chainages}>
                <Layer
                  id="gis-chainage-dot"
                  type="circle"
                  minzoom={11}
                  paint={{
                    'circle-radius': 4,
                    'circle-color': '#ffffff',
                    'circle-stroke-color': '#0f172a',
                    'circle-stroke-width': 1.8,
                  }}
                />
                <Layer
                  id="gis-chainage-label"
                  type="symbol"
                  minzoom={12.5}
                  layout={{
                    'text-field': ['get', 'chainage'],
                    'text-font': ['Noto Sans Bold'],
                    'text-size': 10,
                    'text-offset': [0, -1.2],
                    'text-anchor': 'bottom',
                  }}
                  paint={{
                    'text-color': '#ffffff',
                    'text-halo-color': '#0f172a',
                    'text-halo-width': 1.6,
                  }}
                />
              </Source>
            )}

            {/* 6. Clustered Geotagged Points (Projects, Sites, Reports, Issues, Photos) */}
            <Source
              id="gis-points"
              type="geojson"
              data={clusteredPointsGeoJson}
              cluster
              clusterMaxZoom={13}
              clusterRadius={44}
            >
              <Layer
                id="gis-clusters"
                type="circle"
                filter={['has', 'point_count']}
                paint={{
                  'circle-color': [
                    'step',
                    ['get', 'point_count'],
                    '#0f172a',
                    6,
                    '#b45309',
                    15,
                    '#b91c1c',
                  ],
                  'circle-radius': ['step', ['get', 'point_count'], 17, 6, 21, 15, 25],
                  'circle-stroke-width': 2.5,
                  'circle-stroke-color': '#ffffff',
                }}
              />
              <Layer
                id="gis-cluster-count"
                type="symbol"
                filter={['has', 'point_count']}
                layout={{
                  'text-field': ['get', 'point_count_abbreviated'],
                  'text-font': ['Noto Sans Bold'],
                  'text-size': 11,
                }}
                paint={{
                  'text-color': '#ffffff',
                }}
              />
              <Layer
                id="gis-unclustered-point"
                type="circle"
                filter={['!', ['has', 'point_count']]}
                paint={{
                  'circle-color': ['get', 'color'],
                  'circle-radius': ['case', ['==', ['get', 'isSelected'], 1], 10, 7.5],
                  'circle-stroke-width': ['case', ['==', ['get', 'isSelected'], 1], 3, 2],
                  'circle-stroke-color': '#ffffff',
                }}
              />
              <Layer
                id="gis-unclustered-label"
                type="symbol"
                filter={['all', ['!', ['has', 'point_count']], ['==', ['get', 'category'], 'projects']]}
                minzoom={7}
                layout={{
                  'text-field': ['get', 'shortLabel'],
                  'text-font': ['Noto Sans Bold'],
                  'text-size': 10,
                  'text-offset': [0, 1.35],
                  'text-anchor': 'top',
                }}
                paint={{
                  'text-color': isLightMap ? '#0f172a' : '#ffffff',
                  'text-halo-color': isLightMap ? '#ffffff' : '#0f172a',
                  'text-halo-width': 1.5,
                }}
              />
            </Source>

            {/* 7. Interactive Measurement Overlay (Distance / Area) */}
            <Source id="gis-measure-poly" type="geojson" data={measurePolygonGeoJson}>
              <Layer
                id="gis-measure-poly-fill"
                type="fill"
                paint={{ 'fill-color': '#f59e0b', 'fill-opacity': 0.28 }}
              />
            </Source>
            <Source id="gis-measure-line" type="geojson" data={measureLineGeoJson}>
              <Layer
                id="gis-measure-line-halo"
                type="line"
                paint={{ 'line-color': '#0f172a', 'line-width': 4.5, 'line-opacity': 0.7 }}
              />
              <Layer
                id="gis-measure-line-stroke"
                type="line"
                paint={{
                  'line-color': '#fbbf24',
                  'line-width': 2.5,
                  'line-dasharray': [2, 1.5],
                }}
              />
            </Source>
            <Source id="gis-measure-pts" type="geojson" data={measureVerticesGeoJson}>
              <Layer
                id="gis-measure-pts-circle"
                type="circle"
                paint={{
                  'circle-radius': 5,
                  'circle-color': '#fbbf24',
                  'circle-stroke-width': 2,
                  'circle-stroke-color': '#0f172a',
                }}
              />
            </Source>
            <Source id="gis-measure-labels" type="geojson" data={measureSegmentLabelsGeoJson}>
              <Layer
                id="gis-measure-label-text"
                type="symbol"
                layout={{
                  'text-field': ['get', 'label'],
                  'text-font': ['Noto Sans Bold'],
                  'text-size': 10,
                  'text-offset': [0, -0.8],
                  'text-anchor': 'bottom',
                }}
                paint={{
                  'text-color': '#fef3c7',
                  'text-halo-color': '#0f172a',
                  'text-halo-width': 1.8,
                }}
              />
            </Source>

            {/* 8. Rich Inspection Popup */}
            {activeItem && measureMode === 'none' && (
              <Popup
                longitude={activeItem.lng}
                latitude={activeItem.lat}
                anchor="bottom"
                offset={16}
                closeOnClick={false}
                onClose={() => setSelectedId(null)}
                maxWidth="296px"
              >
                <div className="space-y-2 text-slate-900 p-0.5 w-[236px] sm:w-[264px]">
                  {activeItem.imageUrl && (
                    <SafeImage
                      src={activeItem.imageUrl}
                      alt={activeItem.title}
                      className="w-full h-28 object-cover rounded-md border border-slate-200"
                    />
                  )}
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2 text-[10px] font-medium text-slate-500">
                      <span>{PIN_CATEGORY_META[activeItem.category].label}</span>
                      <span className="font-semibold text-slate-800 truncate">
                        {activeItem.status}
                      </span>
                    </div>
                    <h4 className="font-semibold text-xs leading-snug text-slate-900">
                      {activeItem.title}
                    </h4>
                    <div className="text-[11px] text-slate-600">{activeItem.subtitle}</div>
                  </div>

                  <div className="text-[10px] font-mono tabular-nums text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1">
                    {formatCoord6(activeItem.lat)}, {formatCoord6(activeItem.lng)}
                  </div>

                  {activeMetrics && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-600">
                        <span>Weighted progress</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900">
                          {activeMetrics.physicalProgress}% (Plan {activeMetrics.plannedProgress}%)
                        </span>
                      </div>
                      <ProgressBar
                        actual={activeMetrics.physicalProgress}
                        planned={activeMetrics.plannedProgress}
                      />
                    </div>
                  )}

                  {activeOrtho && (
                    <div className="flex items-center justify-between text-[10px] text-slate-500 border-t border-slate-100 pt-1.5">
                      <span>
                        Drone ortho · {activeOrtho.gsdCm} · {activeOrtho.captureDate}
                      </span>
                      {!showDroneOrtho && (
                        <button
                          type="button"
                          onClick={() => setShowDroneOrtho(true)}
                          className="font-semibold text-amber-800 hover:underline cursor-pointer"
                        >
                          Show
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        flyToFootprint(activeItem.lng, activeItem.lat, 17, 45)
                      }
                      className="text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      Zoom 3D
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        activeItem.siteId && activeItem.category === 'sites'
                          ? navigate('site-details', {
                              projectId: activeItem.projectId,
                              siteId: activeItem.siteId,
                            })
                          : navigate('project-details', { projectId: activeItem.projectId })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                    >
                      Open Project Workspace
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </Popup>
            )}
          </MapLibreMap>
          )}

          {webgl2Available && !mapRuntimeError && (
            <>
          {/* Floating 3D Pitch / Tilt Quick Toggle (Right rail below native controls) */}
          <div className="absolute right-2.5 top-[156px] z-10 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={handleTogglePitch}
              className="w-[29px] h-[29px] rounded-md bg-white border border-slate-300 shadow-sm text-[10px] font-mono font-bold text-slate-900 hover:bg-slate-50 cursor-pointer flex items-center justify-center"
              title="Toggle 2D / 3D camera pitch (0° / 45° / 60°)"
              aria-label="Toggle 3D pitch"
            >
              {viewMeta.pitch < 20 ? '3D' : `${Math.round(viewMeta.pitch)}°`}
            </button>
          </div>

          {/* Floating Spatial Measurement Toolbar (Bottom-left above readout on mobile; Top-center on md+) */}
          <div className="absolute bottom-12 left-3 md:bottom-auto md:top-3 md:left-1/2 md:-translate-x-1/2 z-10 flex flex-col items-start md:items-center gap-1.5 max-w-[calc(100%-24px)] md:max-w-[calc(100%-120px)]">
            <div className="inline-flex items-center gap-0.5 p-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg shadow-md">
              <button
                type="button"
                onClick={() => handleMeasureModeChange('none')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                  measureMode === 'none'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
                title="Inspect features"
              >
                <MousePointer2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Inspect</span>
              </button>
              <button
                type="button"
                onClick={() => handleMeasureModeChange('distance')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                  measureMode === 'distance'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
                title="Measure road or corridor distance"
              >
                <Ruler className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Distance</span>
              </button>
              <button
                type="button"
                onClick={() => handleMeasureModeChange('area')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                  measureMode === 'area'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
                title="Measure site parcel area"
              >
                <Pentagon className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Area</span>
              </button>
              {measureMode !== 'none' && measurePoints.length > 0 && (
                <>
                  <span className="w-px h-5 bg-slate-200 mx-0.5" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() => setMeasurePoints((prev) => prev.slice(0, -1))}
                    className="p-1.5 text-slate-700 hover:bg-slate-100 rounded-md cursor-pointer"
                    title="Undo last point"
                    aria-label="Undo last measurement point"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMeasurePoints([])}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded-md cursor-pointer"
                    title="Clear measurement"
                    aria-label="Clear measurement"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>

            {measureMode !== 'none' && (
              <div className="px-3 py-1.5 bg-slate-900/92 text-white text-[11px] font-mono tabular-nums rounded-md shadow-md border border-slate-700/80 whitespace-nowrap">
                {measurePoints.length === 0 ? (
                  <span>Click map points to measure {measureMode}</span>
                ) : measureMode === 'distance' ? (
                  <span>
                    Length: {formatDistance(totalDistanceM)} · {measurePoints.length} pt
                    {measurePoints.length === 1 ? '' : 's'}
                  </span>
                ) : (
                  <span>
                    Area: {measurePoints.length >= 3 ? formatArea(totalAreaSqm) : 'Add 3+ pts'} ·
                    Perim: {formatDistance(totalDistanceM)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Floating Map Basemap & Layer Control Panel (Top-Left) */}
          <div className="absolute top-3 left-3 z-10 w-[258px] max-w-[calc(100%-70px)]">
            <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl shadow-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setPanelOpen((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 cursor-pointer"
                aria-expanded={panelOpen}
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <Layers className="w-3.5 h-3.5 text-amber-700" />
                  Basemap & Layers
                </span>
                {panelOpen ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </button>

              {panelOpen && (
                <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-200 space-y-3 max-h-[515px] overflow-y-auto text-xs">
                  {/* 1. Basemap Switcher */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 pt-1">
                      <Globe className="w-3 h-3 text-slate-500" />
                      Basemap Mode
                    </div>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {BASEMAP_OPTIONS.map((opt) => {
                        const active = basemap === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => handleBasemapChange(opt.id)}
                            title={opt.description}
                            className={`px-1.5 py-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {opt.shortLabel}
                          </button>
                        );
                      })}
                    </div>

                    {basemap === 'pmtiles' && (
                      <div className="space-y-1.5 pt-1 bg-slate-50 border border-slate-200 rounded-lg p-2">
                        <label
                          htmlFor="pmtiles-url-input"
                          className="block text-[10px] font-medium text-slate-600"
                        >
                          Self-hosted .pmtiles URL
                        </label>
                        <div className="flex gap-1">
                          <input
                            id="pmtiles-url-input"
                            type="text"
                            value={pmtilesDraft}
                            onChange={(e) => setPmtilesDraft(e.target.value)}
                            placeholder="pmtiles://.../nigeria.pmtiles"
                            className="flex-1 min-w-0 h-7 px-2 text-[10px] font-mono bg-white border border-slate-300 rounded"
                          />
                          <button
                            type="button"
                            onClick={handleApplyPmtilesUrl}
                            className="h-7 px-2 text-[10px] font-semibold bg-slate-900 text-white rounded hover:bg-slate-800 cursor-pointer shrink-0"
                          >
                            Apply
                          </button>
                        </div>
                        <div className="text-[10px] text-slate-500 leading-tight">
                          {pmtilesSavedNotice ||
                            (pmtilesUrl
                              ? 'Reading configured PMTiles archive.'
                              : 'No URL set yet — showing offline vector fallback.')}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 2. Engineering Site Overlays */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <div className="text-[11px] font-semibold text-slate-700">
                      Engineering Overlays
                    </div>
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-slate-700">
                      <span>Site Boundary Polygons</span>
                      <input
                        type="checkbox"
                        checked={showBoundaries}
                        onChange={(e) => setShowBoundaries(e.target.checked)}
                        className="accent-slate-900 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-slate-700">
                      <span>Work-Zone Stage Fills</span>
                      <input
                        type="checkbox"
                        checked={showZones}
                        onChange={(e) => setShowZones(e.target.checked)}
                        className="accent-slate-900 cursor-pointer"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-slate-700">
                      <span>Corridors & KM Chainage</span>
                      <input
                        type="checkbox"
                        checked={showCorridors}
                        onChange={(e) => setShowCorridors(e.target.checked)}
                        className="accent-slate-900 cursor-pointer"
                      />
                    </label>
                  </div>

                  {/* 3. Drone Orthomosaic Comparison */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <label className="flex items-center justify-between gap-2 cursor-pointer text-[11px] font-semibold text-slate-700">
                      <span>Drone Orthomosaic</span>
                      <input
                        type="checkbox"
                        checked={showDroneOrtho}
                        onChange={(e) => setShowDroneOrtho(e.target.checked)}
                        className="accent-amber-700 cursor-pointer"
                      />
                    </label>
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>Compare Opacity</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-800">
                          {orthoOpacity}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={orthoOpacity}
                        disabled={!showDroneOrtho}
                        onChange={(e) => setOrthoOpacity(Number(e.target.value))}
                        aria-label="Drone orthomosaic opacity"
                        className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-amber-700 disabled:opacity-40"
                      />
                      <div className="text-[10px] text-slate-500 leading-tight">
                        {activeOrtho
                          ? `${activeOrtho.sensor} · ${activeOrtho.gsdCm}`
                          : 'Select a project to fly onto its ortho.'}
                      </div>
                    </div>
                  </div>

                  {/* 4. Clustered Pin Layers */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <div className="text-[11px] font-semibold text-slate-700">
                      Map Pin Layers (Clustered)
                    </div>
                    {(['projects', 'sites', 'reports', 'issues', 'photos'] as PinCategory[]).map(
                      (cat) => {
                        const meta = PIN_CATEGORY_META[cat];
                        const Icon =
                          cat === 'issues'
                            ? AlertTriangle
                            : cat === 'photos'
                            ? Camera
                            : cat === 'reports'
                            ? FileText
                            : MapPin;
                        return (
                          <label
                            key={cat}
                            className="flex items-center justify-between gap-2 cursor-pointer text-[11px] text-slate-700"
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <Icon
                                className="w-3 h-3 shrink-0"
                                style={{ color: meta.color }}
                              />
                              <span className="truncate">{meta.label}</span>
                              <span className="font-mono tabular-nums text-[10px] text-slate-400">
                                {allPointsByCategory[cat].length}
                              </span>
                            </span>
                            <input
                              type="checkbox"
                              checked={visibleLayers[cat]}
                              onChange={(e) =>
                                setVisibleLayers((prev) => ({
                                  ...prev,
                                  [cat]: e.target.checked,
                                }))
                              }
                              className="accent-slate-900 cursor-pointer shrink-0"
                            />
                          </label>
                        );
                      }
                    )}
                  </div>

                  {/* 5. Work-Zone Legend */}
                  <div className="pt-2 border-t border-slate-100 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-700">Zone Status</div>
                    <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-600">
                      {WORK_ZONE_STAGES.map((stage) => (
                        <span key={stage} className="inline-flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-xs border shrink-0"
                            style={{
                              backgroundColor: WORK_ZONE_COLORS[stage].fill,
                              borderColor: WORK_ZONE_COLORS[stage].stroke,
                            }}
                          />
                          {WORK_ZONE_COLORS[stage].label}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom-Left Live Coordinate, Zoom & Pitch Readout Bar */}
          <div className="absolute bottom-3 left-3 z-10 inline-flex flex-wrap items-center gap-x-2.5 sm:gap-x-3 gap-y-0.5 px-2.5 sm:px-3 py-1 sm:py-1.5 bg-slate-900/90 backdrop-blur-sm border border-slate-700/80 text-white rounded-lg text-[10px] sm:text-[11px] font-mono tabular-nums shadow-md max-w-[calc(100%-110px)] sm:max-w-[calc(100%-175px)]">
            <span>
              {cursorCoords
                ? `${formatCoord6(cursorCoords.lat)}, ${formatCoord6(cursorCoords.lng)}`
                : activeItem
                ? `${formatCoord6(activeItem.lat)}, ${formatCoord6(activeItem.lng)}`
                : `${formatCoord6(initialView.latitude)}, ${formatCoord6(initialView.longitude)}`}
            </span>
            <span className="text-slate-500" aria-hidden="true">
              |
            </span>
            <span>Z{viewMeta.zoom.toFixed(1)}</span>
            <span className="text-slate-500 hidden sm:inline" aria-hidden="true">
              |
            </span>
            <span className="hidden sm:inline">Pitch {Math.round(viewMeta.pitch)}°</span>
            <span className="text-slate-500 hidden md:inline" aria-hidden="true">
              |
            </span>
            <span className="hidden md:inline font-sans text-slate-300">{activeBasemapLabel}</span>
          </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

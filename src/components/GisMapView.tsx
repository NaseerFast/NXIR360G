import React, { useEffect, useMemo, useRef, useState } from 'react';
import MapLibreMap, {
  Marker,
  Popup,
  NavigationControl,
  ScaleControl,
  type MapRef,
} from 'react-map-gl/maplibre';
import 'maplibre-gl/dist/maplibre-gl.css';
import { MapPin, ExternalLink, Layers, Crosshair, Globe } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import {
  MAPLIBRE_WORKER_URL,
  NIGERIA_DEFAULT_VIEW,
  getCustomPmtilesUrl,
  getSavedBasemapPreset,
  resolveMapStyle,
  saveBasemapPreset,
  type BasemapPreset,
} from '../config/mapConfig';
import { formatNaira } from '../utils/calculations';
import { PageHeader, ProgressBar, StatusTag } from './ui/Primitives';

interface MarkerEntry {
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
  badge: string;
  projectId: string;
  siteId?: string;
  imageUrl?: string;
  meta: string;
}

export function GisMapView() {
  const { projects, sites, evidence, projectMetricsMap, selectedProjectId, navigate } = useApp();
  const { activeTenant, terms } = useTenant();
  const mapRef = useRef<MapRef | null>(null);

  const [layer, setLayer] = useState<'projects' | 'sites' | 'evidence'>('projects');
  const [regionFilter, setRegionFilter] = useState('ALL');
  const [selectedKey, setSelectedKey] = useState<string | null>(selectedProjectId);
  const [basemap, setBasemap] = useState<BasemapPreset>(() => getSavedBasemapPreset());
  const customPmtilesUrl = getCustomPmtilesUrl();

  const mapStyle = useMemo(
    () => resolveMapStyle(basemap, customPmtilesUrl),
    [basemap, customPmtilesUrl]
  );

  const flyToPoint = (lng: number, lat: number, zoom: number) => {
    mapRef.current?.flyTo({
      center: [lng, lat],
      zoom,
      duration: 900,
      essential: true,
    });
  };

  useEffect(() => {
    if (selectedProjectId && projects.some((p) => p.id === selectedProjectId)) {
      const target = projects.find((p) => p.id === selectedProjectId);
      setLayer('projects');
      setRegionFilter('ALL');
      setSelectedKey(selectedProjectId);
      if (target && Number.isFinite(target.latitude) && Number.isFinite(target.longitude)) {
        flyToPoint(target.longitude, target.latitude, 9.5);
      }
    } else if (projects.length > 0 && !selectedProjectId) {
      setSelectedKey(null);
      const center = activeTenant.defaultMapCenter || NIGERIA_DEFAULT_VIEW;
      flyToPoint(center.longitude, center.latitude, center.zoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, activeTenant.id]);

  const regions = useMemo(() => Array.from(new Set(projects.map((p) => p.state))).sort(), [projects]);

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

  const filteredSites = useMemo(() => {
    const pIds = new Set(filteredProjects.map((p) => p.id));
    return sites.filter(
      (s) => pIds.has(s.projectId) && Number.isFinite(s.latitude) && Number.isFinite(s.longitude)
    );
  }, [sites, filteredProjects]);

  const filteredEvidence = useMemo(() => {
    const pIds = new Set(filteredProjects.map((p) => p.id));
    return evidence.filter(
      (e) => pIds.has(e.projectId) && Number.isFinite(e.gpsLat) && Number.isFinite(e.gpsLng)
    );
  }, [evidence, filteredProjects]);

  const markerLookup = useMemo(() => {
    const dict: Record<string, MarkerEntry> = {};
    if (layer === 'projects') {
      filteredProjects.forEach((p) => {
        const m = projectMetricsMap[p.id];
        dict[p.id] = {
          lat: p.latitude,
          lng: p.longitude,
          title: p.name,
          subtitle: `${p.code} · ${p.state} / ${p.lga}`,
          badge: m?.healthLevel || p.status,
          projectId: p.id,
          meta: `Health ${m?.healthScore ?? '—'}/100 · Progress ${m?.physicalProgress ?? 0}% · ${formatNaira(p.contractValue, true)}`,
        };
      });
    } else if (layer === 'sites') {
      filteredSites.forEach((s) => {
        const p = projects.find((x) => x.id === s.projectId);
        dict[s.id] = {
          lat: s.latitude,
          lng: s.longitude,
          title: s.name,
          subtitle: `${p?.code || ''} · ${s.state} / ${s.lga}`,
          badge: s.siteStatus,
          projectId: s.projectId,
          siteId: s.id,
          meta: `Last report: ${s.lastReportDate || 'None submitted'}`,
        };
      });
    } else {
      filteredEvidence.forEach((e) => {
        dict[e.id] = {
          lat: Number(e.gpsLat),
          lng: Number(e.gpsLng),
          title: e.title,
          subtitle: e.activityName,
          badge: e.verificationStatus,
          projectId: e.projectId,
          siteId: e.siteId,
          imageUrl: e.imageUrl,
          meta: `${e.captureDate} ${e.captureTime} · ${e.uploaderName}`,
        };
      });
    }
    return dict;
  }, [layer, filteredProjects, filteredSites, filteredEvidence, projectMetricsMap, projects]);

  const pinColor = (badge: string) => {
    const b = badge.toLowerCase();
    if (b.includes('healthy') || b.includes('verified') || b.includes('completed') || b === 'active') {
      return '#0f766e';
    }
    if (b.includes('attention') || b.includes('pending') || b.includes('mobilising') || b.includes('clarification')) {
      return '#b45309';
    }
    return '#b91c1c';
  };

  const activePin = selectedKey ? markerLookup[selectedKey] : undefined;

  const handleSelectMarker = (key: string, item: MarkerEntry) => {
    setSelectedKey(key);
    flyToPoint(item.lng, item.lat, layer === 'projects' ? 9.5 : 12.5);
  };

  const handleResetView = () => {
    setSelectedKey(null);
    const center = activeTenant.defaultMapCenter || NIGERIA_DEFAULT_VIEW;
    flyToPoint(center.longitude, center.latitude, center.zoom);
  };

  const handleBasemapChange = (next: BasemapPreset) => {
    setBasemap(next);
    saveBasemapPreset(next);
  };

  const initialView = activeTenant.defaultMapCenter || NIGERIA_DEFAULT_VIEW;

  return (
    <div className="space-y-5">
      <PageHeader
        title="GIS Project Map"
        subtitle={`Open vector mapping powered by MapLibre GL & ${basemap === 'pmtiles' && customPmtilesUrl ? 'Protomaps (.pmtiles)' : 'OpenFreeMap'} — ${activeTenant.name}.`}
        actions={
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg">
              {(['projects', 'sites', 'evidence'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => {
                    setLayer(l);
                    setSelectedKey(null);
                  }}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize cursor-pointer ${
                    layer === l ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
            <select
              value={regionFilter}
              onChange={(e) => {
                setRegionFilter(e.target.value);
                setSelectedKey(null);
              }}
              className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              aria-label={`Filter map by ${terms.regionUnitLabel}`}
            >
              <option value="ALL">{terms.stateLabelAll}</option>
              {regions.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <div className="inline-flex items-center gap-1.5 h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={basemap}
                onChange={(e) => handleBasemapChange(e.target.value as BasemapPreset)}
                aria-label="Basemap style"
                className="bg-transparent text-xs focus:outline-none cursor-pointer"
              >
                <option value="liberty">OpenFreeMap Liberty</option>
                <option value="positron">OpenFreeMap Positron</option>
                <option value="bright">OpenFreeMap Bright</option>
                {customPmtilesUrl && <option value="pmtiles">Protomaps (.pmtiles)</option>}
              </select>
            </div>
            <button
              type="button"
              onClick={handleResetView}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              title="Reset map view"
            >
              <Crosshair className="w-3.5 h-3.5 text-slate-600" />
              Reset View
            </button>
          </div>
        }
      />

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Interactive MapLibre GL Map */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="w-full h-[520px] relative">
            <MapLibreMap
              ref={mapRef}
              initialViewState={initialView}
              mapStyle={mapStyle}
              workerUrl={MAPLIBRE_WORKER_URL}
              style={{ width: '100%', height: '100%' }}
              attributionControl={{ compact: true }}
            >
              <NavigationControl position="top-right" />
              <ScaleControl position="bottom-left" />

              {Object.entries(markerLookup).map(([key, item]) => {
                const bg = pinColor(item.badge);
                const isSelected = selectedKey === key;
                return (
                  <Marker
                    key={key}
                    longitude={item.lng}
                    latitude={item.lat}
                    anchor="bottom"
                    onClick={(e) => {
                      e.originalEvent.stopPropagation();
                      handleSelectMarker(key, item);
                    }}
                  >
                    <button
                      type="button"
                      title={item.title}
                      aria-label={item.title}
                      className={`group flex flex-col items-center cursor-pointer transition-transform ${
                        isSelected ? 'scale-125 z-20' : 'hover:scale-110 z-10'
                      }`}
                    >
                      <span
                        className="w-7 h-7 rounded-full border-2 border-white shadow-md flex items-center justify-center text-white"
                        style={{ backgroundColor: bg }}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                      </span>
                      <span
                        className="w-2 h-2 -mt-1 rotate-45 border-r border-b border-white"
                        style={{ backgroundColor: bg }}
                      />
                    </button>
                  </Marker>
                );
              })}

              {activePin && (
                <Popup
                  longitude={activePin.lng}
                  latitude={activePin.lat}
                  anchor="bottom"
                  offset={30}
                  closeOnClick={false}
                  onClose={() => setSelectedKey(null)}
                  maxWidth="260px"
                >
                  <div className="space-y-1.5 text-slate-900 p-0.5">
                    {activePin.imageUrl && (
                      <img
                        src={activePin.imageUrl}
                        alt={activePin.title}
                        className="w-full h-24 object-cover rounded"
                      />
                    )}
                    <div className="font-semibold text-xs leading-snug">{activePin.title}</div>
                    <div className="text-[11px] text-slate-600">{activePin.subtitle}</div>
                    <div className="text-[11px] font-mono text-slate-700">{activePin.meta}</div>
                    <div className="pt-1 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold text-slate-700">{activePin.badge}</span>
                      <button
                        type="button"
                        onClick={() =>
                          activePin.siteId && layer === 'sites'
                            ? navigate('site-details', { projectId: activePin.projectId, siteId: activePin.siteId })
                            : navigate('project-details', { projectId: activePin.projectId })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                      >
                        View details
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </Popup>
              )}
            </MapLibreMap>
          </div>
          <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0f766e]" />
                Healthy / Verified
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#b45309]" />
                Attention / Pending
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#b91c1c]" />
                Intervention / Overdue
              </span>
            </div>
            <span className="inline-flex items-center gap-1 font-mono tabular-nums">
              <Layers className="w-3.5 h-3.5" />
              {Object.keys(markerLookup).length} mapped {layer} ·{' '}
              <a
                href="https://openfreemap.org"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-slate-900"
              >
                OpenFreeMap
              </a>
            </span>
          </div>
        </div>

        {/* Synchronized List Panel */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 max-h-[565px] overflow-y-auto">
          {Object.entries(markerLookup).map(([key, item]) => {
            const projMetrics = projectMetricsMap[item.projectId];
            return (
              <div
                key={key}
                className={`p-4 space-y-2 transition-colors ${selectedKey === key ? 'bg-amber-50/50' : 'hover:bg-slate-50'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectMarker(key, item)}
                    className="text-left font-semibold text-sm text-slate-900 hover:text-amber-800 cursor-pointer leading-snug"
                  >
                    {item.title}
                  </button>
                  <StatusTag label={item.badge} />
                </div>
                <div className="text-xs text-slate-500">{item.subtitle}</div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {item.lat.toFixed(4)}, {item.lng.toFixed(4)}
                </div>
                {layer === 'projects' && projMetrics && (
                  <ProgressBar actual={projMetrics.physicalProgress} planned={projMetrics.plannedProgress} showLabels />
                )}
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      item.siteId && layer === 'sites'
                        ? navigate('site-details', { projectId: item.projectId, siteId: item.siteId })
                        : navigate('project-details', { projectId: item.projectId })
                    }
                    className="text-xs font-medium text-amber-800 hover:underline cursor-pointer"
                  >
                    Open {layer === 'sites' ? 'Site' : 'Project'}
                  </button>
                </div>
              </div>
            );
          })}
          {Object.keys(markerLookup).length === 0 && (
            <div className="p-8 text-center text-xs text-slate-500">
              No {layer} with GPS coordinates match the current filter.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

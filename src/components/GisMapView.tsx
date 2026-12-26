import React, { useEffect, useMemo, useState } from 'react';
import { APIProvider, Map as GoogleMap, AdvancedMarker, Pin, InfoWindow, useMap } from '@vis.gl/react-google-maps';
import { MapPin, ExternalLink, Layers, Crosshair } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatNaira } from '../utils/calculations';
import { PageHeader, ProgressBar, StatusTag } from './ui/Primitives';

const MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';
const NIGERIA_CENTER = { lat: 9.082, lng: 8.6753 };

function MapFocusController({
  target,
  zoom,
  resetToken,
}: {
  target: { lat: number; lng: number } | null;
  zoom: number;
  resetToken: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!map) return;
    if (target) {
      map.panTo(target);
      map.setZoom(zoom);
    }
  }, [map, target?.lat, target?.lng, zoom]);

  useEffect(() => {
    if (!map || resetToken === 0) return;
    map.panTo(NIGERIA_CENTER);
    map.setZoom(6);
  }, [map, resetToken]);

  return null;
}

export function GisMapView() {
  const { projects, sites, evidence, projectMetricsMap, selectedProjectId, navigate } = useApp();
  const [layer, setLayer] = useState<'projects' | 'sites' | 'evidence'>('projects');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [selectedKey, setSelectedKey] = useState<string | null>(selectedProjectId);
  const [resetToken, setResetToken] = useState(0);

  useEffect(() => {
    if (selectedProjectId && projects.some((p) => p.id === selectedProjectId)) {
      setLayer('projects');
      setStateFilter('ALL');
      setSelectedKey(selectedProjectId);
    }
  }, [selectedProjectId, projects]);

  const states = useMemo(() => Array.from(new Set(projects.map((p) => p.state))).sort(), [projects]);

  const filteredProjects = useMemo(
    () =>
      projects.filter(
        (p) =>
          (stateFilter === 'ALL' || p.state === stateFilter) &&
          Number.isFinite(p.latitude) &&
          Number.isFinite(p.longitude)
      ),
    [projects, stateFilter]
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
    const dict: Record<string, { lat: number; lng: number; title: string; subtitle: string; badge: string; projectId: string; siteId?: string; imageUrl?: string; meta: string }> = {};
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

  const pinColors = (badge: string) => {
    const b = badge.toLowerCase();
    if (b.includes('healthy') || b.includes('verified') || b.includes('completed') || b === 'active') {
      return { bg: '#0f766e', border: '#115e59' };
    }
    if (b.includes('attention') || b.includes('pending') || b.includes('mobilising') || b.includes('clarification')) {
      return { bg: '#b45309', border: '#92400e' };
    }
    return { bg: '#b91c1c', border: '#991b1b' };
  };

  const activePin = selectedKey ? markerLookup[selectedKey] : undefined;

  return (
    <div className="space-y-5">
      <PageHeader
        title="GIS Project Map"
        subtitle="Geospatial overview of Nigerian infrastructure projects, active sites, and GPS-linked field evidence."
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
              value={stateFilter}
              onChange={(e) => {
                setStateFilter(e.target.value);
                setSelectedKey(null);
              }}
              className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              aria-label="Filter map by state"
            >
              <option value="ALL">All States</option>
              {states.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setSelectedKey(null);
                setResetToken((t) => t + 1);
              }}
              className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              title="Reset map to Nigeria view"
            >
              <Crosshair className="w-3.5 h-3.5 text-slate-600" />
              Reset View
            </button>
          </div>
        }
      />

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Interactive Google Map */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          {MAPS_API_KEY ? (
            <div className="w-full h-[520px] relative">
              <APIProvider apiKey={MAPS_API_KEY} language="en" region="NG">
                <GoogleMap
                  defaultCenter={NIGERIA_CENTER}
                  defaultZoom={6}
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  gestureHandling="greedy"
                  style={{ width: '100%', height: '100%' }}
                >
                  <MapFocusController
                    target={activePin ? { lat: activePin.lat, lng: activePin.lng } : null}
                    zoom={layer === 'projects' ? 9 : 12}
                    resetToken={resetToken}
                  />
                  {Object.entries(markerLookup).map(([key, item]) => {
                    const colors = pinColors(item.badge);
                    return (
                      <AdvancedMarker
                        key={key}
                        position={{ lat: item.lat, lng: item.lng }}
                        title={item.title}
                        onClick={() => setSelectedKey(key)}
                      >
                        <Pin
                          background={colors.bg}
                          borderColor={colors.border}
                          glyphColor="#ffffff"
                        />
                      </AdvancedMarker>
                    );
                  })}

                  {activePin && (
                    <InfoWindow
                      position={{ lat: activePin.lat, lng: activePin.lng }}
                      onCloseClick={() => setSelectedKey(null)}
                    >
                      <div className="max-w-[240px] space-y-1.5 text-slate-900 p-0.5">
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
                    </InfoWindow>
                  )}
                </GoogleMap>
              </APIProvider>
            </div>
          ) : (
            <div className="h-[520px] flex flex-col items-center justify-center p-8 text-center bg-slate-50">
              <MapPin className="w-9 h-9 text-amber-700 mb-3" />
              <h3 className="text-base font-semibold text-slate-900">Google Maps Key Unavailable</h3>
              <p className="text-sm text-slate-600 max-w-md mt-1">
                Configure <code className="font-mono text-xs">VITE_GOOGLE_MAPS_API_KEY</code> to display the live interactive map. All project and site coordinates remain accessible in the list panel.
              </p>
            </div>
          )}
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
              {Object.keys(markerLookup).length} mapped {layer}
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
                    onClick={() => setSelectedKey(key)}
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

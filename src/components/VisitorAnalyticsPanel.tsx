import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import { auth } from '../firebase';
import { exportToCsv } from '../utils/calculations';
import { KpiCard } from './ui/Primitives';

interface TelemetrySessionRecord {
  demo_session_id: string;
  visitor_kind?: 'site' | 'demo';
  visitor_name?: string;
  visitor_email?: string;
  visitor_organisation?: string;
  ref_slug: string | null;
  sector: 'GOVERNMENT' | 'PRIVATE';
  tracks_visited: string[];
  routes_visited: string[];
  active_seconds: number;
  reset_count: number;
  soft_gate_triggers: string[];
  first_seen_at: string;
  last_seen_at: string;
  pilot_requests: Array<{
    action: string;
    work_email: string;
    organisation: string;
    note?: string;
    submitted_at: string;
  }>;
}

interface TelemetrySummaryResponse {
  totalSessions: number;
  demoSessions: number;
  siteVisits: number;
  totalActiveSeconds: number;
  avgActiveSeconds: number;
  totalPilotRequests: number;
  sessions: TelemetrySessionRecord[];
}

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds || 0));
  if (safe < 60) return `${safe}s`;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins < 60) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return `${hrs}h ${remMins}m`;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 16);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function VisitorAnalyticsPanel() {
  const [data, setData] = useState<TelemetrySummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<'all' | 'demo' | 'site'>('all');
  const [search, setSearch] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (!auth.currentUser) {
        setError('Sign in with an administrator account to view visitor analytics.');
        setLoading(false);
        return;
      }
      const idToken = await auth.currentUser.getIdToken();
      const resp = await fetch('/api/demo/telemetry/summary', {
        headers: { Authorization: `Bearer ${idToken}` },
      });
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not load visitor telemetry summary.');
      }
      const json = (await resp.json()) as TelemetrySummaryResponse;
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Network error loading analytics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.sessions || []).filter((s) => {
      const kind = s.visitor_kind === 'site' ? 'site' : 'demo';
      if (kindFilter !== 'all' && kind !== kindFilter) return false;
      if (!q) return true;
      const latestReq = s.pilot_requests[s.pilot_requests.length - 1];
      const hay = [
        s.demo_session_id,
        s.visitor_name || '',
        s.visitor_email || '',
        s.visitor_organisation || '',
        s.ref_slug || '',
        latestReq?.work_email || '',
        latestReq?.organisation || '',
        s.routes_visited.join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [data, kindFilter, search]);

  const handleExportCsv = () => {
    const headers = [
      'SessionId',
      'VisitorType',
      'Name',
      'Email',
      'Organisation',
      'ProspectRef',
      'Sector',
      'ActiveSeconds',
      'ActiveFormatted',
      'PagesVisited',
      'SoftGateActions',
      'ResetCount',
      'PilotRequests',
      'FirstSeen',
      'LastSeen',
    ];
    const rows = filteredSessions.map((s) => {
      const latestReq = s.pilot_requests[s.pilot_requests.length - 1];
      return [
        s.demo_session_id,
        s.visitor_kind === 'site' ? 'Site Visit' : 'Demo Session',
        s.visitor_name || '',
        s.visitor_email || latestReq?.work_email || '',
        s.visitor_organisation || latestReq?.organisation || '',
        s.ref_slug || '',
        s.sector,
        s.active_seconds,
        formatDuration(s.active_seconds),
        s.routes_visited.join('; '),
        s.soft_gate_triggers.join('; '),
        s.reset_count,
        s.pilot_requests.length,
        s.first_seen_at,
        s.last_seen_at,
      ];
    });
    exportToCsv(
      `ng3gridx-visitor-report-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      rows
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-display font-bold text-slate-900">
            Visitor &amp; Demo Analytics
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Persistent server-side report of homepage visits and timed demo sessions (no raw IP storage).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={filteredSessions.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-md cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiCard label="Total Visitors" value={data?.totalSessions ?? 0} />
        <KpiCard label="Demo Sessions" value={data?.demoSessions ?? 0} tone="amber" />
        <KpiCard label="Site-Only Visits" value={data?.siteVisits ?? 0} />
        <KpiCard label="Avg Active Time" value={formatDuration(data?.avgActiveSeconds ?? 0)} />
        <KpiCard label="Pilot Requests" value={data?.totalPilotRequests ?? 0} tone="emerald" />
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, organization, ref, or page..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-md focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md shrink-0">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'demo', label: 'Demo Sessions' },
              { id: 'site', label: 'Site Visits' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setKindFilter(item.id)}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                kindFilter === item.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Visitor / Organization</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3 text-right">Active Time</th>
                <th className="py-3 px-3">Pages Visited</th>
                <th className="py-3 px-3">Actions</th>
                <th className="py-3 px-4 text-right">Last Seen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loading && !data ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Loading visitor telemetry...
                  </td>
                </tr>
              ) : filteredSessions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No visitor records match the current filter yet.
                  </td>
                </tr>
              ) : (
                filteredSessions.map((s) => {
                  const latestReq = s.pilot_requests[s.pilot_requests.length - 1];
                  const displayName = s.visitor_name || (s.visitor_kind === 'site' ? 'Anonymous Site Visitor' : 'Demo Visitor');
                  const displayEmail = s.visitor_email || latestReq?.work_email;
                  const displayOrg = s.visitor_organisation || latestReq?.organisation;
                  const isDemo = s.visitor_kind !== 'site';

                  return (
                    <tr key={s.demo_session_id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{displayName}</div>
                        <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                          {displayEmail && <span>{displayEmail}</span>}
                          {displayEmail && displayOrg && <span aria-hidden="true">·</span>}
                          {displayOrg && <span>{displayOrg}</span>}
                          {!displayEmail && !displayOrg && (
                            <span className="font-mono">{s.demo_session_id}</span>
                          )}
                          {s.ref_slug && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono text-amber-800">ref:{s.ref_slug}</span>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-700 font-medium whitespace-nowrap">
                        {isDemo ? `Demo (${s.sector === 'PRIVATE' ? 'Private' : 'Gov'})` : 'Site Visit'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatDuration(s.active_seconds)}
                      </td>
                      <td className="py-3 px-3 text-slate-600 max-w-[240px]">
                        <div className="truncate" title={s.routes_visited.join(', ')}>
                          {s.routes_visited.length > 0 ? s.routes_visited.join(', ') : '—'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {s.routes_visited.length} page{s.routes_visited.length === 1 ? '' : 's'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-600">
                        <div className="space-y-0.5">
                          <div>{s.pilot_requests.length} request{s.pilot_requests.length === 1 ? '' : 's'}</div>
                          <div className="text-[11px] text-slate-400">
                            {s.soft_gate_triggers.length} gate · {s.reset_count} reset
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        <div>{formatTimestamp(s.last_seen_at)}</div>
                        <div className="text-[11px] text-slate-400">
                          First {formatTimestamp(s.first_seen_at)}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

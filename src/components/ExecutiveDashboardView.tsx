import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  Legend,
} from 'recharts';
import { Filter, Database, ArrowUpRight, RotateCcw, FileText } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { formatNaira } from '../utils/calculations';
import { EmptyState, KpiCard, PageHeader, ProgressBar, StatusTag } from './ui/Primitives';
import { PortfolioPdfBrief } from './PortfolioPdfBrief';

const STATUS_COLORS: Record<string, string> = {
  Active: '#0f766e',
  Completed: '#15803d',
  'At Risk': '#d97706',
  Delayed: '#dc2626',
  Planning: '#475569',
  Suspended: '#64748b',
};

const RISK_COLORS: Record<string, string> = {
  Low: '#15803d',
  Medium: '#d97706',
  High: '#ea580c',
  Critical: '#dc2626',
};

export function ExecutiveDashboardView() {
  const {
    projects,
    sites,
    fieldReports,
    issues,
    projectMetricsMap,
    settings,
    canManageProjects,
    isDemoSession,
    openSoftGate,
    seedDemoPortfolio,
    navigate,
  } = useApp();
  const { activeTenant, terms } = useTenant();

  const [stateFilter, setStateFilter] = useState('ALL');
  const [lgaFilter, setLgaFilter] = useState('ALL');
  const [projectFilter, setProjectFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [riskFilter, setRiskFilter] = useState('ALL');
  const [pmFilter, setPmFilter] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [detailMode, setDetailMode] = useState<'summary' | 'full'>('summary');
  const [briefOpen, setBriefOpen] = useState(false);

  const states = useMemo(() => Array.from(new Set(projects.map((p) => p.state))).sort(), [projects]);
  const lgas = useMemo(
    () =>
      Array.from(
        new Set(
          projects
            .filter((p) => stateFilter === 'ALL' || p.state === stateFilter)
            .map((p) => p.lga)
        )
      ).sort(),
    [projects, stateFilter]
  );
  const projectTypes = useMemo(() => Array.from(new Set(projects.map((p) => p.projectType).filter(Boolean))).sort(), [projects]);
  const pms = useMemo(() => Array.from(new Set(projects.map((p) => p.projectManagerName).filter(Boolean))).sort(), [projects]);

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const m = projectMetricsMap[p.id];
      if (stateFilter !== 'ALL' && p.state !== stateFilter) return false;
      if (lgaFilter !== 'ALL' && p.lga !== lgaFilter) return false;
      if (projectFilter !== 'ALL' && p.id !== projectFilter) return false;
      if (typeFilter !== 'ALL' && p.projectType !== typeFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (riskFilter !== 'ALL' && m?.riskLevel !== riskFilter) return false;
      if (pmFilter !== 'ALL' && p.projectManagerName !== pmFilter) return false;
      if (dateFrom && (!m?.lastUpdateDate || m.lastUpdateDate < dateFrom)) return false;
      return true;
    });
  }, [projects, projectMetricsMap, stateFilter, lgaFilter, projectFilter, typeFilter, statusFilter, riskFilter, pmFilter, dateFrom]);

  const filteredIds = useMemo(() => new Set(filteredProjects.map((p) => p.id)), [filteredProjects]);

  const kpis = useMemo(() => {
    const total = filteredProjects.length;
    const active = filteredProjects.filter((p) => p.status !== 'Completed' && p.status !== 'Suspended').length;
    const completed = filteredProjects.filter((p) => p.status === 'Completed').length;
    const onTrack = filteredProjects.filter((p) => projectMetricsMap[p.id]?.healthLevel === 'Healthy').length;
    const atRisk = filteredProjects.filter((p) => projectMetricsMap[p.id]?.healthLevel === 'Attention Required').length;
    const delayed = filteredProjects.filter((p) => projectMetricsMap[p.id]?.healthLevel === 'Intervention Required').length;
    const totalContract = filteredProjects.reduce(
      (s, p) => s + (projectMetricsMap[p.id]?.adjustedContractValue ?? p.contractValue),
      0
    );
    const avgPhysical =
      total > 0
        ? Number((filteredProjects.reduce((s, p) => s + (projectMetricsMap[p.id]?.physicalProgress || 0), 0) / total).toFixed(1))
        : 0;
    const avgFinancial =
      total > 0
        ? Number((filteredProjects.reduce((s, p) => s + (projectMetricsMap[p.id]?.financialProgress || 0), 0) / total).toFixed(1))
        : 0;
    const criticalIssues = issues.filter(
      (i) => filteredIds.has(i.projectId) && i.priority === 'Critical' && i.status !== 'Resolved' && i.status !== 'Closed'
    ).length;
    const staleSites = sites.filter((s) => {
      if (!filteredIds.has(s.projectId) || s.siteStatus === 'Completed') return false;
      if (!s.lastReportDate) return true;
      const diff = (Date.now() - new Date(s.lastReportDate).getTime()) / 86400000;
      return diff > 5;
    }).length;
    const awaitingReview = fieldReports.filter(
      (r) =>
        filteredIds.has(r.projectId) &&
        (r.submissionStatus === 'Submitted' || r.submissionStatus === 'Under review')
    ).length;

    return {
      total,
      active,
      completed,
      onTrack,
      atRisk,
      delayed,
      totalContract,
      avgPhysical,
      avgFinancial,
      criticalIssues,
      staleSites,
      awaitingReview,
    };
  }, [filteredProjects, filteredIds, projectMetricsMap, issues, sites, fieldReports]);

  // Charts data
  const byStatus = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredProjects.forEach((p) => {
      counts[p.status] = (counts[p.status] || 0) + 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [filteredProjects]);

  const byState = useMemo(() => {
    const counts: Record<string, number> = {};
    filteredProjects.forEach((p) => {
      counts[p.state] = (counts[p.state] || 0) + 1;
    });
    return Object.entries(counts).map(([state, count]) => ({ state, count }));
  }, [filteredProjects]);

  const byRisk = useMemo(() => {
    const counts: Record<string, number> = { Low: 0, Medium: 0, High: 0, Critical: 0 };
    filteredProjects.forEach((p) => {
      const r = projectMetricsMap[p.id]?.riskLevel || 'Low';
      counts[r] = (counts[r] || 0) + 1;
    });
    return Object.entries(counts)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value }));
  }, [filteredProjects, projectMetricsMap]);

  const plannedVsActual = useMemo(
    () =>
      filteredProjects.slice(0, 8).map((p) => ({
        code: p.code.replace(/^[A-Z]+-/, ''),
        Planned: projectMetricsMap[p.id]?.plannedProgress || 0,
        Actual: projectMetricsMap[p.id]?.physicalProgress || 0,
      })),
    [filteredProjects, projectMetricsMap]
  );

  const monthlyReports = useMemo(() => {
    const counts: Record<string, number> = {};
    fieldReports
      .filter((r) => filteredIds.has(r.projectId) && r.submissionStatus !== 'Draft')
      .forEach((r) => {
        const key = (r.reportDate || '').slice(0, 7) || 'Unknown';
        counts[key] = (counts[key] || 0) + 1;
      });
    return Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, submissions]) => ({ month, submissions }));
  }, [fieldReports, filteredIds]);

  const issuesByPriority = useMemo(() => {
    const counts: Record<string, number> = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    issues
      .filter((i) => filteredIds.has(i.projectId) && i.status !== 'Resolved' && i.status !== 'Closed')
      .forEach((i) => {
        counts[i.priority] = (counts[i.priority] || 0) + 1;
      });
    return Object.entries(counts).map(([priority, count]) => ({ priority, count }));
  }, [issues, filteredIds]);

  const priorityList = useMemo(
    () =>
      [...filteredProjects].sort(
        (a, b) => (projectMetricsMap[a.id]?.healthScore || 0) - (projectMetricsMap[b.id]?.healthScore || 0)
      ),
    [filteredProjects, projectMetricsMap]
  );

  const resetFilters = () => {
    setStateFilter('ALL');
    setLgaFilter('ALL');
    setProjectFilter('ALL');
    setTypeFilter('ALL');
    setStatusFilter('ALL');
    setRiskFilter('ALL');
    setPmFilter('ALL');
    setDateFrom('');
  };

  if (projects.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={terms.executiveTitle}
          subtitle={`${activeTenant.name} · ${terms.sectorLabel} portfolio monitoring and field evidence verification.`}
        />
        <div className="bg-white border border-slate-200 rounded-xl p-8 sm:p-10 text-center space-y-4">
          <Database className="w-10 h-10 text-amber-700 mx-auto" />
          <h2 className="text-xl font-display font-bold text-slate-900">Your portfolio database is ready</h2>
          <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
            Create your first project in <strong>{activeTenant.name}</strong>, or load the multi-tenant demonstration suite (6 Nigerian Government infrastructure projects + 3 Private real-estate developments with sites, weighted activities, GPS-tagged evidence, inspections, and commercial ledgers).
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {canManageProjects && (
              <>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={async () => {
                    setSeeding(true);
                    try {
                      await seedDemoPortfolio();
                    } finally {
                      setSeeding(false);
                    }
                  }}
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 disabled:opacity-60 cursor-pointer"
                >
                  {seeding ? 'Loading Demonstration Portfolio...' : 'Load Demonstration Portfolio'}
                </button>
                <button
                  type="button"
                  onClick={() => navigate('projects')}
                  className="px-5 py-2.5 text-sm font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Create Project Manually
                </button>
              </>
            )}
          </div>
          {!canManageProjects && (
            <p className="text-xs text-slate-500">
              Ask an Administrator or Project Manager to load projects or assign your account to an active site.
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={terms.executiveTitle}
        subtitle={`${activeTenant.name} · ${terms.complianceLabel} · Thresholds: Healthy ≥ ${settings.healthyMin} · Attention ${settings.attentionMin}–${settings.healthyMin - 1} · Intervention < ${settings.attentionMin}`}
        actions={
          <>
            <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg" aria-label="Dashboard detail level">
              {(['summary', 'full'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDetailMode(mode)}
                  className={`min-h-[36px] px-2.5 text-[11px] font-semibold rounded-md cursor-pointer ${
                    detailMode === mode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'
                  }`}
                  aria-pressed={detailMode === mode}
                >
                  {mode === 'summary' ? 'Summary' : 'All Charts'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => navigate('map')}
              className="px-3.5 py-2 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Open GIS Map
            </button>
            <button
              type="button"
              onClick={() => {
                if (isDemoSession) {
                  openSoftGate('export_pdf_brief', 'A4 Portfolio Executive PDF Brief');
                  return;
                }
                setBriefOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Export PDF Brief
            </button>
            <button
              type="button"
              onClick={() => navigate('reports')}
              className="px-3.5 py-2 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              Export Reports
            </button>
          </>
        }
      />

      {/* Multi-Facet Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <Filter className="w-3.5 h-3.5" />
            Portfolio Filters
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-2.5">
          <select value={stateFilter} onChange={(e) => { setStateFilter(e.target.value); setLgaFilter('ALL'); }} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg" aria-label={`Filter by ${terms.regionUnitLabel}`}>
            <option value="ALL">{terms.stateLabelAll}</option>
            {states.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={lgaFilter} onChange={(e) => setLgaFilter(e.target.value)} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg" aria-label={`Filter by ${terms.subRegionUnitLabel}`}>
            <option value="ALL">{terms.lgaLabelAll}</option>
            {lgas.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg" aria-label="Filter by project">
            <option value="ALL">All Projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg" aria-label="Filter by project type">
            <option value="ALL">All Types</option>
            {projectTypes.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg" aria-label="Filter by status">
            <option value="ALL">All Statuses</option>
            {['Planning', 'Active', 'At Risk', 'Delayed', 'Completed', 'Suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={riskFilter} onChange={(e) => setRiskFilter(e.target.value)} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg" aria-label="Filter by risk level">
            <option value="ALL">All Risk Levels</option>
            {['Low', 'Medium', 'High', 'Critical'].map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <select value={pmFilter} onChange={(e) => setPmFilter(e.target.value)} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg" aria-label="Filter by project manager">
            <option value="ALL">All PMs</option>
            {pms.map((pm) => <option key={pm} value={pm}>{pm}</option>)}
          </select>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-9 px-2 text-xs bg-white border border-slate-300 rounded-lg font-mono" aria-label="Updated since date" title="Updated since date" />
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard label="Total Projects" value={kpis.total} subtext={`${kpis.active} active · ${kpis.completed} completed`} onClick={() => navigate('projects')} />
        <KpiCard label="Healthy / On-Track" value={kpis.onTrack} tone="emerald" subtext={`Score ≥ ${settings.healthyMin}`} />
        <KpiCard label="At Risk (Attention)" value={kpis.atRisk} tone="amber" subtext={`Score ${settings.attentionMin}–${settings.healthyMin - 1}`} />
        <KpiCard label="Intervention Required" value={kpis.delayed} tone="red" subtext={`Score < ${settings.attentionMin}`} />
        <KpiCard label="Total Contract Value" value={formatNaira(kpis.totalContract, true)} subtext="Adjusted with approved VOs" />
        <KpiCard label="Avg Physical Progress" value={`${kpis.avgPhysical}%`} subtext={`Financial ${kpis.avgFinancial}%`} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiCard label="Critical Open Issues" value={kpis.criticalIssues} tone={kpis.criticalIssues > 0 ? 'red' : 'emerald'} subtext="Requires immediate corrective action" onClick={() => navigate('risks-issues')} />
        <KpiCard label="Sites Without Recent Updates" value={kpis.staleSites} tone={kpis.staleSites > 0 ? 'amber' : 'emerald'} subtext="Active sites > 5 days since last report" onClick={() => navigate('projects')} />
        <KpiCard label="Reports Awaiting Review" value={kpis.awaitingReview} tone={kpis.awaitingReview > 0 ? 'amber' : 'neutral'} subtext="Submitted or under review" onClick={() => navigate('review-queue')} />
      </div>

      {filteredProjects.length === 0 ? (
        <EmptyState title="No matching projects" description="Adjust or reset your portfolio filters to display data." actionLabel="Reset Filters" onAction={resetFilters} />
      ) : (
        <>
          {/* 6 Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Projects by Status</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={byStatus} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={78} paddingAngle={2}>
                      {byStatus.map((entry) => (
                        <Cell key={entry.name} fill={STATUS_COLORS[entry.name] || '#64748b'} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Projects by {terms.regionUnitLabel}</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={byState} layout="vertical" margin={{ left: 10, right: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis dataKey="state" type="category" width={74} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" fill="#0f172a" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Projects by Risk Level</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={byRisk} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={78} paddingAngle={2}>
                      {byRisk.map((entry) => (
                        <Cell key={entry.name} fill={RISK_COLORS[entry.name] || '#64748b'} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {detailMode === 'full' && (
              <>
            <div className="bg-white border border-slate-200 rounded-xl p-4 lg:col-span-2">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Planned vs Actual Progress (%)</h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={plannedVsActual} margin={{ bottom: 10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="Planned" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Actual" fill="#b45309" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Open Issues by Priority</h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={issuesByPriority}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="priority" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {issuesByPriority.map((entry) => (
                        <Cell key={entry.priority} fill={RISK_COLORS[entry.priority] || '#475569'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 lg:col-span-3">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">Monthly Field Report Submissions</h3>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyReports}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="submissions" fill="#0f766e" radius={[4, 4, 0, 0]} maxBarSize={56} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
              </>
            )}
          </div>

          {/* Priority Attention List */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Priority-Attention List</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sorted by health score (lowest first). Every alert states the specific operational drivers behind the score.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <tr>
                    <th className="py-3 px-4">Project</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Health</th>
                    <th className="py-3 px-3 w-36">Progress</th>
                    <th className="py-3 px-3">Main Reason for Alert</th>
                    <th className="py-3 px-3">Last Update</th>
                    <th className="py-3 px-3 text-right">Critical Issues</th>
                    <th className="py-3 px-3">Project Manager</th>
                    <th className="py-3 px-4"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {priorityList.map((p) => {
                    const m = projectMetricsMap[p.id];
                    return (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="font-mono text-[11px] text-slate-500 mt-0.5">
                            {p.code} · {p.state} / {p.lga}
                          </div>
                        </td>
                        <td className="py-3 px-3"><StatusTag label={p.status} /></td>
                        <td className="py-3 px-3">
                          <div className="flex flex-col gap-1 items-start">
                            <span className="font-mono font-bold tabular-nums text-slate-900">{m.healthScore}/100</span>
                            <StatusTag label={m.healthLevel} />
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <ProgressBar actual={m.physicalProgress} planned={m.plannedProgress} showLabels />
                        </td>
                        <td className="py-3 px-3 max-w-xs text-slate-700 leading-snug">
                          {m.healthReasons[0]}
                          {m.healthReasons.length > 1 && (
                            <span className="text-slate-400"> (+{m.healthReasons.length - 1} more)</span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {m.lastUpdateDate || 'None'}
                        </td>
                        <td className={`py-3 px-3 text-right font-mono font-semibold tabular-nums ${m.criticalIssuesCount > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                          {m.criticalIssuesCount}
                        </td>
                        <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{p.projectManagerName}</td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => navigate('project-details', { projectId: p.id })}
                            className="inline-flex items-center gap-1 text-amber-800 font-medium hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Open
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
      <PortfolioPdfBrief open={briefOpen} onClose={() => setBriefOpen(false)} />
    </div>
  );
}

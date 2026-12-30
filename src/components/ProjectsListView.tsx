import React, { useMemo, useState } from 'react';
import { Plus, Search, LayoutGrid, List, ArrowUpRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import type { ProjectStatus } from '../types';
import { formatNaira } from '../utils/calculations';
import { EmptyState, Modal, PageHeader, ProgressBar, StatusTag } from './ui/Primitives';

const NIGERIA_STATES = [
  'FCT Abuja', 'Lagos', 'Kano', 'Rivers', 'Oyo', 'Kaduna', 'Enugu', 'Ogun', 'Edo', 'Delta', 'Anambra', 'Borno', 'Katsina', 'Kwara', 'Plateau',
];

export function ProjectsListView() {
  const {
    projects,
    projectMetricsMap,
    teamDirectory,
    canManageProjects,
    createProject,
    navigate,
    profile,
    tenantQuota,
    isPlatformUser,
    canAccess,
  } = useApp();
  const { activeTenant, terms } = useTenant();

  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'health' | 'value' | 'progress' | 'name'>('health');

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    name: '',
    code: '',
    clientMda: activeTenant.sectorType === 'PRIVATE' ? activeTenant.name : 'Federal Ministry of Works',
    projectType: terms.projectTypes[0] || 'Highway & Interchange',
    contractValue: '',
    state: 'FCT Abuja',
    lga: '',
    location: '',
    latitude: '9.0820',
    longitude: '7.4951',
    startDate: new Date().toISOString().slice(0, 10),
    plannedCompletionDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    status: 'Planning' as ProjectStatus,
    projectManagerName: profile?.name || 'Engr. Babatunde Adewale',
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const states = useMemo(() => Array.from(new Set(projects.map((p) => p.state))).sort(), [projects]);

  const filtered = useMemo(() => {
    const list = projects.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (stateFilter !== 'ALL' && p.state !== stateFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.clientMda.toLowerCase().includes(q) ||
          p.lga.toLowerCase().includes(q)
        );
      }
      return true;
    });

    list.sort((a, b) => {
      const ma = projectMetricsMap[a.id];
      const mb = projectMetricsMap[b.id];
      if (sortBy === 'health') return (ma?.healthScore || 0) - (mb?.healthScore || 0);
      if (sortBy === 'value') return b.contractValue - a.contractValue;
      if (sortBy === 'progress') return (mb?.physicalProgress || 0) - (ma?.physicalProgress || 0);
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [projects, projectMetricsMap, statusFilter, stateFilter, search, sortBy]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim() || !form.lga.trim()) {
      setFormError('Project name, code, and LGA are required.');
      return;
    }
    if (!/^[A-Za-z0-9\-_/]+$/.test(form.code.trim())) {
      setFormError('Project code may only contain letters, numbers, hyphens, underscores, or slashes.');
      return;
    }
    setFormError(null);
    setSaving(true);
    try {
      const pm = teamDirectory.find((t) => t.name === form.projectManagerName);
      const id = await createProject({
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        clientMda: form.clientMda.trim(),
        projectType: form.projectType,
        contractValue: Number(form.contractValue || 0),
        state: form.state,
        lga: form.lga.trim(),
        location: form.location.trim(),
        latitude: Number(form.latitude || 9.082),
        longitude: Number(form.longitude || 7.4951),
        startDate: form.startDate,
        plannedCompletionDate: form.plannedCompletionDate,
        status: form.status,
        projectManagerId: pm?.uid || profile?.uid || '',
        projectManagerName: form.projectManagerName,
      });
      setShowCreate(false);
      navigate('project-details', { projectId: id });
    } finally {
      setSaving(false);
    }
  };

  const projectWriteBlocked = !isPlatformUser && (tenantQuota.isSuspended || tenantQuota.atProjectLimit);

  return (
    <div className="space-y-5">
      <PageHeader
        title={terms.portfolioTitle}
        subtitle={`${filtered.length} ${terms.portfolioSubtitle} · Quota ${tenantQuota.usedProjects}/${tenantQuota.maxProjects} projects`}
        actions={
          canManageProjects ? (
            <button
              type="button"
              disabled={projectWriteBlocked}
              onClick={() => setShowCreate(true)}
              title={
                tenantQuota.isSuspended
                  ? 'Workspace suspended — resolve billing to create projects'
                  : tenantQuota.atProjectLimit
                  ? 'Project limit reached — upgrade subscription plan'
                  : undefined
              }
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          ) : undefined
        }
      />

      {projectWriteBlocked && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
          <div>
            <span className="font-semibold">
              {tenantQuota.isSuspended
                ? 'Workspace suspended:'
                : `Project quota reached (${tenantQuota.usedProjects}/${tenantQuota.maxProjects}):`}
            </span>{' '}
            <span>
              {tenantQuota.isSuspended
                ? 'New project creation is paused until subscription billing is resolved.'
                : `Your ${activeTenant.plan || 'current'} tier limit is full. Upgrade your plan to add more project sites.`}
            </span>
          </div>
          {canAccess('billing') && (
            <button
              type="button"
              onClick={() => navigate('billing')}
              className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Upgrade Plan
            </button>
          )}
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${terms.codeLabel.toLowerCase()}, project, ${terms.clientLabel.toLowerCase()}...`}
              className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg"
            />
          </div>
          <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} className="h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg">
            <option value="ALL">{terms.stateLabelAll}</option>
            {states.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg">
            <option value="ALL">All Statuses</option>
            {['Planning', 'Active', 'At Risk', 'Delayed', 'Completed', 'Suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as typeof sortBy)} className="h-10 px-2.5 text-xs bg-white border border-slate-300 rounded-lg">
            <option value="health">Sort: Lowest Health First</option>
            <option value="value">Sort: Highest Contract Value</option>
            <option value="progress">Sort: Highest Progress</option>
            <option value="name">Sort: Project Name</option>
          </select>
        </div>
        <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg shrink-0 self-start">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            aria-label="Table view"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            className={`p-1.5 rounded-md cursor-pointer ${viewMode === 'grid' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            aria-label="Grid view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No projects found"
          description="Create a new project or adjust your search and filter criteria."
          actionLabel={canManageProjects ? 'Create Project' : undefined}
          onAction={canManageProjects ? () => setShowCreate(true) : undefined}
        />
      ) : viewMode === 'table' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-4">Project</th>
                  <th className="py-3 px-3">{terms.clientLabel}</th>
                  <th className="py-3 px-3">{terms.regionLabel}</th>
                  <th className="py-3 px-3 text-right">Contract Value</th>
                  <th className="py-3 px-3 w-36">Progress</th>
                  <th className="py-3 px-3">Health Score</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filtered.map((p) => {
                  const m = projectMetricsMap[p.id];
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => navigate('project-details', { projectId: p.id })}
                          className="text-left font-semibold text-slate-900 hover:text-amber-800 cursor-pointer"
                        >
                          {p.name}
                        </button>
                        <div className="font-mono text-[11px] text-slate-500 mt-0.5">{p.code}</div>
                      </td>
                      <td className="py-3 px-3 text-slate-700">{p.clientMda}</td>
                      <td className="py-3 px-3 text-slate-700 whitespace-nowrap">{p.state} · {p.lga}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {formatNaira(m?.adjustedContractValue ?? p.contractValue, true)}
                      </td>
                      <td className="py-3 px-3">
                        <ProgressBar actual={m?.physicalProgress || 0} planned={m?.plannedProgress || 0} showLabels />
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold tabular-nums text-slate-900">{m?.healthScore ?? 0}</span>
                          <StatusTag label={m?.healthLevel || 'Healthy'} />
                        </div>
                      </td>
                      <td className="py-3 px-3"><StatusTag label={p.status} /></td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => navigate('project-details', { projectId: p.id })}
                          className="inline-flex items-center gap-1 text-amber-800 font-medium hover:underline cursor-pointer"
                        >
                          Open <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="md:hidden divide-y divide-slate-200">
            {filtered.map((p) => {
              const m = projectMetricsMap[p.id];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigate('project-details', { projectId: p.id })}
                  className="w-full text-left p-4 space-y-2.5 hover:bg-slate-50 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 leading-snug">{p.name}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">{p.code} · {p.state}</div>
                    </div>
                    <StatusTag label={m?.healthLevel || p.status} />
                  </div>
                  <ProgressBar actual={m?.physicalProgress || 0} planned={m?.plannedProgress || 0} showLabels />
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-700 tabular-nums">{formatNaira(m?.adjustedContractValue ?? p.contractValue, true)}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                      Open <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((p) => {
            const m = projectMetricsMap[p.id];
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate('project-details', { projectId: p.id })}
                className="text-left bg-white border border-slate-200 rounded-xl p-5 space-y-3 hover:border-slate-400 transition-colors cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500">{p.code}</span>
                  <StatusTag label={m?.healthLevel || p.status} />
                </div>
                <h3 className="font-semibold text-sm text-slate-900 leading-snug">{p.name}</h3>
                <div className="text-xs text-slate-500">
                  {p.clientMda} · {p.state} / {p.lga}
                </div>
                <ProgressBar actual={m?.physicalProgress || 0} planned={m?.plannedProgress || 0} showLabels />
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNaira(m?.adjustedContractValue ?? p.contractValue, true)}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600">Health {m?.healthScore ?? 0}/100</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <Modal open={showCreate} title="Create New Project" subtitle={`Add a ${terms.sectorLabel.toLowerCase()} entry to ${activeTenant.name}`} onClose={() => setShowCreate(false)} size="lg">
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && <div className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{formError}</div>}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Name *</label>
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" placeholder="e.g., Enugu–Abakaliki Expressway Rehabilitation" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{terms.codeLabel} *</label>
              <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" placeholder={terms.codePlaceholder} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{terms.clientLabel} *</label>
              <input value={form.clientMda} onChange={(e) => setForm({ ...form, clientMda: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" placeholder={terms.clientPlaceholder} />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Type</label>
              <select value={form.projectType} onChange={(e) => setForm({ ...form, projectType: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
                {terms.projectTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contract Value (NGN)</label>
              <input type="number" min={0} value={form.contractValue} onChange={(e) => setForm({ ...form, contractValue: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" placeholder="4500000000" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{terms.regionUnitLabel} *</label>
              <select value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
                {NIGERIA_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{terms.subRegionUnitLabel} *</label>
              <input value={form.lga} onChange={(e) => setForm({ ...form, lga: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" placeholder="e.g., Bwari / Victoria Island" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Location Description</label>
              <input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
              <input type="number" step="0.0001" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
              <input type="number" step="0.0001" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Planned Completion Date</label>
              <input type="date" value={form.plannedCompletionDate} onChange={(e) => setForm({ ...form, plannedCompletionDate: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Initial Status</label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
                {['Planning', 'Active', 'At Risk', 'Delayed', 'Completed', 'Suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Manager</label>
              <input value={form.projectManagerName} onChange={(e) => setForm({ ...form, projectManagerName: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={saving} className="px-5 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer">
              {saving ? 'Creating...' : 'Create Project'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

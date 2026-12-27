import React, { useMemo, useState } from 'react';
import { Plus, AlertTriangle, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import type { InspectionStatus, InstructionStatus, IssuePriority, WorkItemStatus } from '../types';
import { isDatePast } from '../utils/calculations';
import { Modal, PageHeader, StatusTag } from './ui/Primitives';

export function RisksIssuesView() {
  const { projects, sites, risks, issues, createRisk, updateRisk, createIssue, updateIssue, profile } = useApp();
  const [tab, setTab] = useState<'issues' | 'risks'>('issues');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [showNewIssue, setShowNewIssue] = useState(false);
  const [issForm, setIssForm] = useState({
    projectId: projects[0]?.id || '',
    siteId: '',
    description: '',
    priority: 'High' as IssuePriority,
    ownerName: profile?.name || '',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    correctiveAction: '',
  });

  const [showNewRisk, setShowNewRisk] = useState(false);
  const [rkForm, setRkForm] = useState({
    projectId: projects[0]?.id || '',
    siteId: '',
    category: 'Supply Chain',
    description: '',
    probability: 3,
    impact: 4,
    ownerName: profile?.name || '',
    mitigation: '',
    dueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  });

  const overdueIssuesCount = issues.filter(
    (i) => i.status !== 'Closed' && i.status !== 'Resolved' && (i.status === 'Overdue' || isDatePast(i.dueDate))
  ).length;
  const overdueRisksCount = risks.filter(
    (r) => r.status !== 'Closed' && r.status !== 'Resolved' && (r.status === 'Overdue' || isDatePast(r.dueDate))
  ).length;

  const hasFilters = Boolean(search.trim() || projectFilter || statusFilter || onlyOverdue);

  const filteredIssues = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issues.filter((i) => {
      if (onlyOverdue && !(i.status !== 'Closed' && i.status !== 'Resolved' && (i.status === 'Overdue' || isDatePast(i.dueDate)))) {
        return false;
      }
      if (projectFilter && i.projectId !== projectFilter) return false;
      if (statusFilter && i.status !== statusFilter) return false;
      if (q) {
        const proj = projects.find((p) => p.id === i.projectId);
        const hay = `${proj?.code || ''} ${proj?.name || ''} ${i.description} ${i.ownerName} ${i.correctiveAction} ${i.priority}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [issues, onlyOverdue, projectFilter, statusFilter, search, projects]);

  const filteredRisks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return risks.filter((r) => {
      if (onlyOverdue && !(r.status !== 'Closed' && r.status !== 'Resolved' && (r.status === 'Overdue' || isDatePast(r.dueDate)))) {
        return false;
      }
      if (projectFilter && r.projectId !== projectFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (q) {
        const proj = projects.find((p) => p.id === r.projectId);
        const hay = `${proj?.code || ''} ${proj?.name || ''} ${r.category} ${r.description} ${r.ownerName} ${r.mitigation}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [risks, onlyOverdue, projectFilter, statusFilter, search, projects]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Risks & Issues Register"
        subtitle="Track operational blockers, risk exposure scores, corrective actions, and overdue closures across all projects."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNewIssue(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New Issue
            </button>
            <button
              type="button"
              onClick={() => setShowNewRisk(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> New Risk
            </button>
          </div>
        }
      />

      {(overdueIssuesCount > 0 || overdueRisksCount > 0) && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm text-red-900">
            <AlertTriangle className="w-5 h-5 text-red-700 shrink-0" />
            <span>
              <strong>{overdueIssuesCount}</strong> overdue issue{overdueIssuesCount === 1 ? '' : 's'} and{' '}
              <strong>{overdueRisksCount}</strong> overdue risk{overdueRisksCount === 1 ? '' : 's'} require immediate management attention.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOnlyOverdue((v) => !v)}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer shrink-0 ${
              onlyOverdue
                ? 'bg-red-700 border-red-700 text-white'
                : 'bg-white border-red-300 text-red-800 hover:bg-red-100'
            }`}
          >
            {onlyOverdue ? 'Showing Overdue Only' : 'Filter Overdue Only'}
          </button>
        </div>
      )}

      <div className="flex items-center gap-2 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setTab('issues')}
          className={`px-4 py-2 text-sm font-medium border-b-2 cursor-pointer ${
            tab === 'issues' ? 'border-amber-700 text-slate-900 font-semibold' : 'border-transparent text-slate-600'
          }`}
        >
          Issues ({filteredIssues.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('risks')}
          className={`px-4 py-2 text-sm font-medium border-b-2 cursor-pointer ${
            tab === 'risks' ? 'border-amber-700 text-slate-900 font-semibold' : 'border-transparent text-slate-600'
          }`}
        >
          Risks ({filteredRisks.length})
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${tab}, owners, actions, or project codes...`}
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <select
          aria-label="Filter by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Statuses</option>
          {['Open', 'In progress', 'Awaiting review', 'Resolved', 'Closed', 'Overdue'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setProjectFilter('');
              setStatusFilter('');
              setOnlyOverdue(false);
            }}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      {tab === 'issues' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Project / Issue Description</th>
                <th className="py-3 px-3">Priority</th>
                <th className="py-3 px-3">Owner</th>
                <th className="py-3 px-3">Due Date</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4">Closure Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredIssues.map((iss) => {
                const proj = projects.find((p) => p.id === iss.projectId);
                const overdue = iss.status !== 'Closed' && iss.status !== 'Resolved' && (iss.status === 'Overdue' || isDatePast(iss.dueDate));
                return (
                  <tr key={iss.id} className={overdue ? 'bg-red-50/40' : ''}>
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-mono text-[11px] text-slate-500">{proj?.code}</div>
                      <div className="font-semibold text-slate-900 mt-0.5">{iss.description}</div>
                      {iss.correctiveAction && <div className="text-slate-600 mt-0.5">Action: {iss.correctiveAction}</div>}
                    </td>
                    <td className="py-3 px-3"><StatusTag label={iss.priority} /></td>
                    <td className="py-3 px-3 whitespace-nowrap">{iss.ownerName}</td>
                    <td className={`py-3 px-3 font-mono whitespace-nowrap ${overdue ? 'text-red-700 font-semibold' : ''}`}>{iss.dueDate}</td>
                    <td className="py-3 px-3">
                      <select
                        value={iss.status}
                        onChange={(e) => updateIssue(iss.id, { status: e.target.value as WorkItemStatus })}
                        className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                      >
                        {['Open', 'In progress', 'Awaiting review', 'Resolved', 'Closed', 'Overdue'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    <td className="py-3 px-4">
                      <input
                        defaultValue={iss.closureEvidence}
                        onBlur={(e) => {
                          if (e.target.value !== iss.closureEvidence) {
                            updateIssue(iss.id, { closureEvidence: e.target.value });
                          }
                        }}
                        placeholder="Ref / link"
                        className="h-8 px-2 text-xs border border-slate-200 rounded w-36 bg-white"
                      />
                    </td>
                  </tr>
                );
              })}
              {filteredIssues.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    No issues match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Project / Risk</th>
                <th className="py-3 px-3 text-right">Score (P×I)</th>
                <th className="py-3 px-3">Owner</th>
                <th className="py-3 px-3">Due Date</th>
                <th className="py-3 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRisks.map((rk) => {
                const proj = projects.find((p) => p.id === rk.projectId);
                const overdue = rk.status !== 'Closed' && rk.status !== 'Resolved' && (rk.status === 'Overdue' || isDatePast(rk.dueDate));
                return (
                  <tr key={rk.id} className={overdue ? 'bg-red-50/40' : ''}>
                    <td className="py-3 px-4 max-w-md">
                      <div className="font-mono text-[11px] text-slate-500">{proj?.code} · {rk.category}</div>
                      <div className="font-semibold text-slate-900 mt-0.5">{rk.description}</div>
                      {rk.mitigation && <div className="text-slate-600 mt-0.5">Mitigation: {rk.mitigation}</div>}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                      <span className={rk.score >= 15 ? 'text-red-700' : rk.score >= 8 ? 'text-amber-700' : 'text-emerald-700'}>
                        {rk.score}
                      </span>{' '}
                      <span className="text-slate-400 font-normal">({rk.probability}×{rk.impact})</span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">{rk.ownerName}</td>
                    <td className={`py-3 px-3 font-mono whitespace-nowrap ${overdue ? 'text-red-700 font-semibold' : ''}`}>{rk.dueDate}</td>
                    <td className="py-3 px-3">
                      <select
                        value={rk.status}
                        onChange={(e) => updateRisk(rk.id, { status: e.target.value as WorkItemStatus })}
                        className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                      >
                        {['Open', 'In progress', 'Awaiting review', 'Resolved', 'Closed', 'Overdue'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                  </tr>
                );
              })}
              {filteredRisks.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                    No risks match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={showNewIssue} title="Log New Issue" onClose={() => setShowNewIssue(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!issForm.description.trim()) return;
            await createIssue({
              projectId: issForm.projectId || projects[0]?.id || '',
              siteId: issForm.siteId || sites.find((s) => s.projectId === issForm.projectId)?.id || '',
              description: issForm.description.trim(),
              priority: issForm.priority,
              ownerName: issForm.ownerName.trim() || 'Project Manager',
              dueDate: issForm.dueDate,
              correctiveAction: issForm.correctiveAction.trim(),
              status: 'Open',
              closureEvidence: '',
              createdAt: new Date().toISOString(),
            });
            setShowNewIssue(false);
            setIssForm({ ...issForm, description: '', correctiveAction: '' });
          }}
          className="space-y-3"
        >
          <select value={issForm.projectId} onChange={(e) => setIssForm({ ...issForm, projectId: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <textarea required rows={3} placeholder="Issue description *" value={issForm.description} onChange={(e) => setIssForm({ ...issForm, description: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-2 gap-3">
            <select value={issForm.priority} onChange={(e) => setIssForm({ ...issForm, priority: e.target.value as IssuePriority })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg">
              {['Critical', 'High', 'Medium', 'Low'].map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
            <input type="date" value={issForm.dueDate} onChange={(e) => setIssForm({ ...issForm, dueDate: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <input placeholder="Owner" value={issForm.ownerName} onChange={(e) => setIssForm({ ...issForm, ownerName: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <textarea rows={2} placeholder="Corrective action plan" value={issForm.correctiveAction} onChange={(e) => setIssForm({ ...issForm, correctiveAction: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewIssue(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Save Issue</button>
          </div>
        </form>
      </Modal>

      <Modal open={showNewRisk} title="Log New Risk" onClose={() => setShowNewRisk(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!rkForm.description.trim()) return;
            await createRisk({
              projectId: rkForm.projectId || projects[0]?.id || '',
              siteId: rkForm.siteId || sites.find((s) => s.projectId === rkForm.projectId)?.id || '',
              category: rkForm.category,
              description: rkForm.description.trim(),
              probability: rkForm.probability,
              impact: rkForm.impact,
              score: rkForm.probability * rkForm.impact,
              ownerName: rkForm.ownerName.trim() || 'Project Manager',
              mitigation: rkForm.mitigation.trim(),
              dueDate: rkForm.dueDate,
              status: 'Open',
              createdAt: new Date().toISOString(),
            });
            setShowNewRisk(false);
            setRkForm({ ...rkForm, description: '', mitigation: '' });
          }}
          className="space-y-3"
        >
          <select value={rkForm.projectId} onChange={(e) => setRkForm({ ...rkForm, projectId: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <select value={rkForm.category} onChange={(e) => setRkForm({ ...rkForm, category: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg">
              {['Supply Chain', 'Weather / Hydrology', 'Design / Scope', 'Utilities', 'Financial', 'Safety', 'Community / Right-of-Way'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input type="date" value={rkForm.dueDate} onChange={(e) => setRkForm({ ...rkForm, dueDate: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <textarea required rows={3} placeholder="Risk description *" value={rkForm.description} onChange={(e) => setRkForm({ ...rkForm, description: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-3 gap-3 items-center">
            <div>
              <label className="text-[11px] text-slate-500">Probability (1–5)</label>
              <input type="number" min={1} max={5} value={rkForm.probability} onChange={(e) => setRkForm({ ...rkForm, probability: Number(e.target.value) })} className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Impact (1–5)</label>
              <input type="number" min={1} max={5} value={rkForm.impact} onChange={(e) => setRkForm({ ...rkForm, impact: Number(e.target.value) })} className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div className="text-center">
              <div className="text-[11px] text-slate-500">Score</div>
              <div className="text-lg font-bold font-mono">{rkForm.probability * rkForm.impact}/25</div>
            </div>
          </div>
          <textarea rows={2} placeholder="Mitigation plan" value={rkForm.mitigation} onChange={(e) => setRkForm({ ...rkForm, mitigation: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNewRisk(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Save Risk</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function InspectionsView() {
  const { projects, sites, inspections, profile, canReviewReports, createInspection, updateInspection } = useApp();
  const { terms } = useTenant();
  const [showNew, setShowNew] = useState(false);
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({
    projectId: projects[0]?.id || '',
    siteId: '',
    inspectorName: profile?.name || '',
    inspectionDate: new Date().toISOString().slice(0, 10),
    findings: '',
    actionsRequired: '',
    responsiblePerson: '',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  });

  const filteredInspections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inspections.filter((ins) => {
      if (projectFilter && ins.projectId !== projectFilter) return false;
      if (statusFilter && ins.status !== statusFilter) return false;
      if (q) {
        const proj = projects.find((p) => p.id === ins.projectId);
        const site = sites.find((s) => s.id === ins.siteId);
        const hay = `${proj?.code || ''} ${site?.name || ''} ${ins.inspectorName} ${ins.findings} ${ins.actionsRequired} ${ins.responsiblePerson}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [inspections, search, projectFilter, statusFilter, projects, sites]);

  const hasFilters = Boolean(search.trim() || projectFilter || statusFilter);

  return (
    <div className="space-y-5">
      <PageHeader
        title={terms.inspectionTitle}
        subtitle={`${terms.complianceLabel} · ${terms.inspectionSubtitle}`}
        actions={
          <button
            type="button"
            onClick={() => setShowNew(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Log Inspection
          </button>
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search findings, inspector, site, or owner..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <select
          aria-label="Filter inspections by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
          ))}
        </select>
        <select
          aria-label="Filter inspections by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Statuses</option>
          {['Open', 'In progress', 'Awaiting review', 'Passed', 'Closed', 'Overdue'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setProjectFilter('');
              setStatusFilter('');
            }}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {filteredInspections.map((ins) => {
          const proj = projects.find((p) => p.id === ins.projectId);
          const site = sites.find((s) => s.id === ins.siteId);
          return (
            <div key={ins.id} className="p-4 flex flex-col lg:flex-row lg:items-start justify-between gap-4 text-xs">
              <div className="space-y-1 max-w-3xl">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-slate-500">{proj?.code}</span>
                  <span className="font-semibold text-sm text-slate-900">{site?.name || 'Project Site'}</span>
                  <StatusTag label={ins.status} />
                </div>
                <div className="text-slate-500">
                  Inspector: {ins.inspectorName} · Date {ins.inspectionDate} · Due {ins.dueDate} · Owner: {ins.responsiblePerson}
                </div>
                <p className="text-slate-800 pt-1">{ins.findings}</p>
                {ins.actionsRequired && <p className="text-slate-600">Action Required: {ins.actionsRequired}</p>}
              </div>
              {canReviewReports && (
                <select
                  value={ins.status}
                  onChange={(e) => updateInspection(ins.id, { status: e.target.value as InspectionStatus })}
                  className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg shrink-0"
                >
                  {['Open', 'In progress', 'Awaiting review', 'Passed', 'Closed', 'Overdue'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
            </div>
          );
        })}
        {filteredInspections.length === 0 && (
          <div className="py-10 text-center text-xs text-slate-500">No inspections match the current filters.</div>
        )}
      </div>

      <Modal open={showNew} title="Log Inspection" onClose={() => setShowNew(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.findings.trim()) return;
            await createInspection({
              projectId: form.projectId || projects[0]?.id || '',
              siteId: form.siteId || sites.find((s) => s.projectId === form.projectId)?.id || '',
              inspectorName: form.inspectorName.trim() || 'Inspector',
              inspectionDate: form.inspectionDate,
              findings: form.findings.trim(),
              actionsRequired: form.actionsRequired.trim(),
              responsiblePerson: form.responsiblePerson.trim() || 'Site Engineer',
              dueDate: form.dueDate,
              status: 'Open',
            });
            setShowNew(false);
            setForm({ ...form, findings: '', actionsRequired: '' });
          }}
          className="space-y-3"
        >
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input type="date" value={form.inspectionDate} onChange={(e) => setForm({ ...form, inspectionDate: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <textarea required rows={3} placeholder="Inspection findings *" value={form.findings} onChange={(e) => setForm({ ...form, findings: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <textarea rows={2} placeholder="Corrective actions required" value={form.actionsRequired} onChange={(e) => setForm({ ...form, actionsRequired: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <input placeholder="Responsible person" value={form.responsiblePerson} onChange={(e) => setForm({ ...form, responsiblePerson: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Save Inspection</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function InstructionsView() {
  const { projects, instructions, canReviewReports, createInstruction, updateInstruction } = useApp();
  const { terms } = useTenant();
  const [showNew, setShowNew] = useState(false);
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({
    projectId: projects[0]?.id || '',
    instructionNumber: '',
    instructionDate: new Date().toISOString().slice(0, 10),
    description: '',
    responsiblePerson: '',
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  });

  const filteredInstructions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return instructions.filter((ci) => {
      if (projectFilter && ci.projectId !== projectFilter) return false;
      if (statusFilter && ci.status !== statusFilter) return false;
      if (q) {
        const proj = projects.find((p) => p.id === ci.projectId);
        const hay = `${proj?.code || ''} ${ci.instructionNumber} ${ci.description} ${ci.responsiblePerson} ${ci.actionTaken}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [instructions, search, projectFilter, statusFilter, projects]);

  const hasFilters = Boolean(search.trim() || projectFilter || statusFilter);

  return (
    <div className="space-y-5">
      <PageHeader
        title={terms.instructionTitle}
        subtitle={terms.instructionSubtitle}
        actions={
          canReviewReports ? (
            <button
              type="button"
              onClick={() => setShowNew(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Issue Instruction
            </button>
          ) : undefined
        }
      />

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search instruction #, details, response, or owner..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <select
          aria-label="Filter instructions by project"
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
          ))}
        </select>
        <select
          aria-label="Filter instructions by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Statuses</option>
          {['Open', 'In progress', 'Awaiting review', 'Complied', 'Closed', 'Overdue'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setProjectFilter('');
              setStatusFilter('');
            }}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {filteredInstructions.map((ci) => {
          const proj = projects.find((p) => p.id === ci.projectId);
          return (
            <div key={ci.id} className="p-4 space-y-2 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-slate-900">{ci.instructionNumber}</span>
                  <span className="text-slate-500">· {proj?.code} · Issued {ci.instructionDate} · Due {ci.dueDate}</span>
                  <StatusTag label={ci.status} />
                </div>
                <select
                  value={ci.status}
                  onChange={(e) => updateInstruction(ci.id, { status: e.target.value as InstructionStatus })}
                  className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                >
                  {['Open', 'In progress', 'Awaiting review', 'Complied', 'Closed', 'Overdue'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <p className="text-slate-800">{ci.description}</p>
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <span className="text-slate-500 shrink-0">Responsible: {ci.responsiblePerson}</span>
                <input
                  defaultValue={ci.actionTaken}
                  onBlur={(e) => {
                    if (e.target.value !== ci.actionTaken) {
                      updateInstruction(ci.id, { actionTaken: e.target.value });
                    }
                  }}
                  placeholder="Record response or action taken..."
                  className="flex-1 h-8 px-2.5 text-xs bg-slate-50 border border-slate-200 rounded"
                />
              </div>
            </div>
          );
        })}
        {filteredInstructions.length === 0 && (
          <div className="py-10 text-center text-xs text-slate-500">No consultant instructions match the current filters.</div>
        )}
      </div>

      <Modal open={showNew} title={`Issue ${terms.instructionTitle}`} onClose={() => setShowNew(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.instructionNumber.trim() || !form.description.trim()) return;
            await createInstruction({
              projectId: form.projectId || projects[0]?.id || '',
              instructionNumber: form.instructionNumber.trim().toUpperCase(),
              instructionDate: form.instructionDate,
              description: form.description.trim(),
              responsiblePerson: form.responsiblePerson.trim() || 'Project Manager',
              dueDate: form.dueDate,
              status: 'Open',
              actionTaken: '',
            });
            setShowNew(false);
            setForm({ ...form, instructionNumber: '', description: '' });
          }}
          className="space-y-3"
        >
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Instruction # (e.g., CI-025)" value={form.instructionNumber} onChange={(e) => setForm({ ...form, instructionNumber: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            <input type="date" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <textarea required rows={3} placeholder="Instruction details *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <input placeholder="Responsible person" value={form.responsiblePerson} onChange={(e) => setForm({ ...form, responsiblePerson: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Issue</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

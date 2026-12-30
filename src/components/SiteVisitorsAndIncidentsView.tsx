import React, { useEffect, useState } from 'react';
import { LogOut, Plus, Search, ShieldAlert, Trash2, UserCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import type { SafetyIncident, SiteVisitor } from '../types';
import { exportToCsv } from '../utils/calculations';
import { ConfirmDialog, EmptyState, KpiCard, Modal, PageHeader } from './ui/Primitives';

export function SiteVisitorsAndIncidentsView() {
  const {
    route,
    selectedProjectId: contextProjectId,
    siteVisitors,
    safetyIncidents,
    projects,
    sites,
    profile,
    activeRole,
    notify,
    createSiteVisitor,
    updateSiteVisitor,
    deleteSiteVisitor,
    createSafetyIncident,
    updateSafetyIncident,
    deleteSafetyIncident,
  } = useApp();
  const { activeTenant } = useTenant();

  const [activeTab, setActiveTab] = useState<'visitors' | 'incidents'>(
    route === 'incidents' ? 'incidents' : 'visitors'
  );
  const [search, setSearch] = useState('');
  const [visitorStatusFilter, setVisitorStatusFilter] = useState<'ALL' | 'ONSITE' | 'OUT'>('ALL');
  const [incidentStatusFilter, setIncidentStatusFilter] = useState<'ALL' | SafetyIncident['status']>('ALL');
  const [visitorModalOpen, setVisitorModalOpen] = useState(false);
  const [incidentModalOpen, setIncidentModalOpen] = useState(false);
  const [deleteVisitorTarget, setDeleteVisitorTarget] = useState<SiteVisitor | null>(null);
  const [deleteIncidentTarget, setDeleteIncidentTarget] = useState<SafetyIncident | null>(null);

  const canLog =
    activeRole !== 'Executive' &&
    activeRole !== 'External Auditor' &&
    activeRole !== 'Document Controller';
  const canResolveIncident = [
    'Administrator',
    'Project Manager',
    'Consultant',
    'QA/QC Inspector',
    'HSE Officer',
  ].includes(activeRole);
  const canDelete = activeRole === 'Administrator' || activeRole === 'Project Manager';

  useEffect(() => {
    if (route === 'incidents') setActiveTab('incidents');
    else if (route === 'visitors') setActiveTab('visitors');
  }, [route]);

  const initialProjId =
    contextProjectId && projects.some((p) => p.id === contextProjectId)
      ? contextProjectId
      : projects[0]?.id || '';

  // Visitor form
  const [visitorProjectId, setVisitorProjectId] = useState(initialProjId);
  const [visitorSiteId, setVisitorSiteId] = useState('');
  const [visitorName, setVisitorName] = useState('');
  const [visitorOrg, setVisitorOrg] = useState('');
  const [visitorPurpose, setVisitorPurpose] = useState('');
  const [badgeNo, setBadgeNo] = useState('');
  const [approvedBy, setApprovedBy] = useState(profile?.name || '');

  // Incident form
  const [incidentProjectId, setIncidentProjectId] = useState(initialProjId);
  const [incidentSiteId, setIncidentSiteId] = useState('');
  const [severity, setSeverity] = useState<SafetyIncident['severity']>('Medium');
  const [description, setDescription] = useState('');
  const [reportedBy, setReportedBy] = useState(profile?.name || '');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (contextProjectId && projects.some((p) => p.id === contextProjectId)) {
      setVisitorProjectId(contextProjectId);
      setIncidentProjectId(contextProjectId);
      return;
    }
    if (!visitorProjectId && projects[0]?.id) setVisitorProjectId(projects[0].id);
    if (!incidentProjectId && projects[0]?.id) setIncidentProjectId(projects[0].id);
  }, [projects, contextProjectId, visitorProjectId, incidentProjectId]);

  const visitorProjectSites = sites.filter((s) => s.projectId === visitorProjectId);
  const incidentProjectSites = sites.filter((s) => s.projectId === incidentProjectId);

  const filteredVisitors = siteVisitors.filter((v) => {
    if (visitorStatusFilter === 'ONSITE' && v.checkOutDate) return false;
    if (visitorStatusFilter === 'OUT' && !v.checkOutDate) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      v.visitorName.toLowerCase().includes(q) ||
      v.organization.toLowerCase().includes(q) ||
      v.badgeNo.toLowerCase().includes(q)
    );
  });

  const filteredIncidents = safetyIncidents.filter((i) => {
    if (incidentStatusFilter !== 'ALL' && i.status !== incidentStatusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      i.description.toLowerCase().includes(q) ||
      i.reportedBy.toLowerCase().includes(q) ||
      i.severity.toLowerCase().includes(q)
    );
  });

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const siteMap = new Map(sites.map((s) => [s.id, s]));

  const onSiteCount = siteVisitors.filter((v) => !v.checkOutDate).length;
  const openIncidentsCount = safetyIncidents.filter((i) => i.status !== 'Resolved').length;
  const criticalCount = safetyIncidents.filter(
    (i) => (i.severity === 'Critical' || i.severity === 'High') && i.status !== 'Resolved'
  ).length;

  const handleOpenVisitorModal = () => {
    const pId = visitorProjectId || projects[0]?.id || '';
    const firstSite = sites.find((s) => s.projectId === pId)?.id || 'site-general';
    setVisitorProjectId(pId);
    setVisitorSiteId(firstSite);
    setApprovedBy(profile?.name || '');
    setVisitorModalOpen(true);
  };

  const handleOpenIncidentModal = () => {
    const pId = incidentProjectId || projects[0]?.id || '';
    const firstSite = sites.find((s) => s.projectId === pId)?.id || 'site-general';
    setIncidentProjectId(pId);
    setIncidentSiteId(firstSite);
    setReportedBy(profile?.name || '');
    setIncidentModalOpen(true);
  };

  const handleSaveVisitor = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProject = visitorProjectId || projects[0]?.id;
    if (!targetProject) {
      notify('error', 'Select a project before logging a visitor.');
      return;
    }
    if (!visitorName.trim() || !visitorOrg.trim() || !badgeNo.trim() || !visitorPurpose.trim() || !approvedBy.trim()) {
      notify('error', 'Complete all required visitor fields.');
      return;
    }
    setSubmitting(true);
    try {
      await createSiteVisitor({
        projectId: targetProject,
        siteId: visitorSiteId || visitorProjectSites[0]?.id || 'site-general',
        visitorName: visitorName.trim(),
        organization: visitorOrg.trim(),
        purpose: visitorPurpose.trim(),
        checkInDate: new Date().toISOString(),
        badgeNo: badgeNo.trim(),
        approvedBy: approvedBy.trim(),
      });
      setVisitorModalOpen(false);
      setVisitorName('');
      setVisitorOrg('');
      setVisitorPurpose('');
      setBadgeNo('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProject = incidentProjectId || projects[0]?.id;
    if (!targetProject) {
      notify('error', 'Select a project before reporting an incident.');
      return;
    }
    if (!description.trim() || !correctiveAction.trim() || !reportedBy.trim()) {
      notify('error', 'Description, reporter, and corrective action are required.');
      return;
    }
    setSubmitting(true);
    try {
      await createSafetyIncident({
        projectId: targetProject,
        siteId: incidentSiteId || incidentProjectSites[0]?.id || 'site-general',
        incidentDate: new Date().toISOString().slice(0, 10),
        severity,
        description: description.trim(),
        reportedBy: reportedBy.trim(),
        correctiveAction: correctiveAction.trim(),
        status: 'Open',
      });
      setIncidentModalOpen(false);
      setDescription('');
      setCorrectiveAction('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    if (activeTab === 'visitors') {
      exportToCsv(
        `site-visitors-${activeTenant.code}.csv`,
        ['Visitor Name', 'Organization', 'Badge No', 'Project', 'Site', 'Purpose', 'Check-In', 'Check-Out', 'Approved By'],
        filteredVisitors.map((v) => [
          v.visitorName,
          v.organization,
          v.badgeNo,
          projectMap.get(v.projectId)?.code || v.projectId,
          siteMap.get(v.siteId)?.name || v.siteId,
          v.purpose,
          v.checkInDate,
          v.checkOutDate || 'On Site',
          v.approvedBy,
        ])
      );
      return;
    }
    exportToCsv(
      `safety-incidents-${activeTenant.code}.csv`,
      ['Date', 'Project', 'Severity', 'Description', 'Corrective Action', 'Reported By', 'Status'],
      filteredIncidents.map((i) => [
        i.incidentDate,
        projectMap.get(i.projectId)?.code || i.projectId,
        i.severity,
        i.description,
        i.correctiveAction,
        i.reportedBy,
        i.status,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Site Visitors & Safety Incidents"
        subtitle="Log official site visitors, badge numbers, check-in/out records, and occupational health & safety incident reports."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Export CSV
            </button>
            {canLog && (
              activeTab === 'visitors' ? (
                <button
                  type="button"
                  onClick={handleOpenVisitorModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Log Site Visitor
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleOpenIncidentModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Report Safety Incident
                </button>
              )
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Currently On Site" value={onSiteCount} subtext="Active visitor badges" tone="neutral" />
        <KpiCard label="Total Visitor Logs" value={siteVisitors.length} subtext="Gate security register" />
        <KpiCard
          label="Open HSE Incidents"
          value={openIncidentsCount}
          subtext="Open or investigating"
          tone={openIncidentsCount > 0 ? 'amber' : 'emerald'}
        />
        <KpiCard
          label="High / Critical Open"
          value={criticalCount}
          subtext="Immediate action required"
          tone={criticalCount > 0 ? 'red' : 'emerald'}
        />
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200 max-w-md tabular-nums">
        <button
          type="button"
          onClick={() => setActiveTab('visitors')}
          className={`h-9 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'visitors' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Site Visitor Logs ({siteVisitors.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('incidents')}
          className={`h-9 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'incidents' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Safety Incidents ({safetyIncidents.length})
        </button>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeTab === 'visitors'
                ? 'Search visitors, organization, badge #...'
                : 'Search incidents, severity, reporter...'
            }
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        {activeTab === 'visitors' ? (
          <select
            value={visitorStatusFilter}
            onChange={(e) => setVisitorStatusFilter(e.target.value as 'ALL' | 'ONSITE' | 'OUT')}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
          >
            <option value="ALL">All Visitors</option>
            <option value="ONSITE">Currently On Site</option>
            <option value="OUT">Checked Out</option>
          </select>
        ) : (
          <select
            value={incidentStatusFilter}
            onChange={(e) => setIncidentStatusFilter(e.target.value as 'ALL' | SafetyIncident['status'])}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
          >
            <option value="ALL">All Incident Statuses</option>
            <option value="Open">Open</option>
            <option value="Investigating">Investigating</option>
            <option value="Resolved">Resolved</option>
          </select>
        )}
      </div>

      {activeTab === 'visitors' ? (
        filteredVisitors.length === 0 ? (
          <EmptyState
            title="No site visitor records"
            description="Log official ministry inspectors, consultants, and auditors visiting project sites."
            actionLabel={canLog ? 'Log Site Visitor' : undefined}
            onAction={canLog ? handleOpenVisitorModal : undefined}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="divide-y divide-slate-200">
              {filteredVisitors.map((v) => {
                const proj = projectMap.get(v.projectId);
                const site = siteMap.get(v.siteId);
                return (
                  <div
                    key={v.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">{v.visitorName}</span>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                            Badge {v.badgeNo}
                          </span>
                          {proj && (
                            <span className="text-[11px] font-mono text-slate-500">
                              {proj.code}
                              {site ? ` · ${site.name}` : ''}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 mt-1">
                          {v.organization} · Purpose: {v.purpose}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                          Check-in: {v.checkInDate.replace('T', ' ').slice(0, 16)}
                          {v.checkOutDate ? ` · Check-out: ${v.checkOutDate.replace('T', ' ').slice(0, 16)}` : ' · On Site'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <span className="text-xs text-slate-500">Approved by: {v.approvedBy}</span>
                      {canLog && !v.checkOutDate && (
                        <button
                          type="button"
                          onClick={() => void updateSiteVisitor(v.id, { checkOutDate: new Date().toISOString() })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer"
                        >
                          <LogOut className="w-3 h-3" />
                          Check Out
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteVisitorTarget(v)}
                          className="inline-flex items-center justify-center p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded border border-transparent hover:border-red-200 cursor-pointer"
                          title="Delete visitor log"
                          aria-label={`Delete visitor log for ${v.visitorName}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )
      ) : filteredIncidents.length === 0 ? (
        <EmptyState
          title="No safety incidents recorded"
          description="All sites are operating within safe occupational health guidelines."
          actionLabel={canLog ? 'Report Safety Incident' : undefined}
          onAction={canLog ? handleOpenIncidentModal : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-200">
            {filteredIncidents.map((inc) => {
              const proj = projectMap.get(inc.projectId);
              const statusTone =
                inc.status === 'Resolved'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : inc.status === 'Investigating'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-red-50 border-red-200 text-red-800';
              return (
                <div key={inc.id} className="p-4 space-y-2 hover:bg-slate-50 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                          inc.severity === 'Critical' || inc.severity === 'High'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        <ShieldAlert className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-semibold text-slate-900">{inc.description}</span>
                          <span
                            className={`px-2 py-0.5 text-xs font-medium rounded border ${
                              inc.severity === 'Critical' || inc.severity === 'High'
                                ? 'bg-red-50 border-red-200 text-red-800'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                            }`}
                          >
                            {inc.severity} Severity
                          </span>
                          {proj && <span className="text-[11px] font-mono text-slate-500">{proj.code}</span>}
                        </div>
                        <div className="text-xs text-slate-600 mt-1">
                          <strong>Corrective Action: </strong>
                          {inc.correctiveAction}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                          Reported by {inc.reportedBy} on {inc.incidentDate}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      <span className={`px-2.5 py-1 text-xs font-medium rounded border ${statusTone}`}>
                        {inc.status}
                      </span>
                      {canLog && inc.status === 'Open' && (
                        <button
                          type="button"
                          onClick={() => void updateSafetyIncident(inc.id, { status: 'Investigating' })}
                          className="px-2.5 py-1 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer"
                        >
                          Investigate
                        </button>
                      )}
                      {canResolveIncident && inc.status !== 'Resolved' && (
                        <button
                          type="button"
                          onClick={() => void updateSafetyIncident(inc.id, { status: 'Resolved' })}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                        >
                          Mark Resolved
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeleteIncidentTarget(inc)}
                          className="inline-flex items-center justify-center p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded border border-transparent hover:border-red-200 cursor-pointer"
                          title="Delete incident record"
                          aria-label="Delete incident record"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Visitor Modal */}
      <Modal
        open={visitorModalOpen}
        title="Log Official Site Visitor"
        subtitle="Record arrival of ministry supervisors, auditors, and technical inspectors."
        onClose={() => setVisitorModalOpen(false)}
      >
        <form onSubmit={handleSaveVisitor} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Project *</label>
              <select
                value={visitorProjectId}
                onChange={(e) => {
                  const nextP = e.target.value;
                  setVisitorProjectId(nextP);
                  setVisitorSiteId(sites.find((s) => s.projectId === nextP)?.id || 'site-general');
                }}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Site Location</label>
              <select
                value={visitorSiteId}
                onChange={(e) => setVisitorSiteId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {visitorProjectSites.length === 0 ? (
                  <option value="site-general">Main Project Site</option>
                ) : (
                  visitorProjectSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Visitor Full Name *</label>
              <input
                type="text"
                required
                maxLength={160}
                value={visitorName}
                onChange={(e) => setVisitorName(e.target.value)}
                placeholder="Dr. Aliyu Mohammed"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Organization / Agency *</label>
              <input
                type="text"
                required
                maxLength={160}
                value={visitorOrg}
                onChange={(e) => setVisitorOrg(e.target.value)}
                placeholder="Federal Ministry of Works"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Badge / Pass # *</label>
              <input
                type="text"
                required
                maxLength={64}
                value={badgeNo}
                onChange={(e) => setBadgeNo(e.target.value)}
                placeholder="FMW-VST-045"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Authorized / Approved By *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={approvedBy}
                onChange={(e) => setApprovedBy(e.target.value)}
                placeholder="Project Manager Name"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Purpose of Visit *</label>
            <textarea
              rows={3}
              required
              maxLength={500}
              value={visitorPurpose}
              onChange={(e) => setVisitorPurpose(e.target.value)}
              placeholder="Geotechnical audit & alignment inspection..."
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setVisitorModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save Visitor Log'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Safety Incident Modal */}
      <Modal
        open={incidentModalOpen}
        title="Report Safety Incident or Near Miss"
        subtitle="Log H&S hazards, equipment leaks, or workplace safety occurrences."
        onClose={() => setIncidentModalOpen(false)}
      >
        <form onSubmit={handleSaveIncident} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Project *</label>
              <select
                value={incidentProjectId}
                onChange={(e) => {
                  const nextP = e.target.value;
                  setIncidentProjectId(nextP);
                  setIncidentSiteId(sites.find((s) => s.projectId === nextP)?.id || 'site-general');
                }}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Site Location</label>
              <select
                value={incidentSiteId}
                onChange={(e) => setIncidentSiteId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                {incidentProjectSites.length === 0 ? (
                  <option value="site-general">Main Project Site</option>
                ) : (
                  incidentProjectSites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Severity Level</label>
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as SafetyIncident['severity'])}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Reported By *</label>
              <input
                type="text"
                required
                maxLength={160}
                value={reportedBy}
                onChange={(e) => setReportedBy(e.target.value)}
                placeholder="HSE Officer Name"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Incident Description *</label>
            <textarea
              rows={3}
              required
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detail what occurred, equipment involved, and location..."
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Corrective Action Taken *
            </label>
            <textarea
              rows={3}
              required
              maxLength={1000}
              value={correctiveAction}
              onChange={(e) => setCorrectiveAction(e.target.value)}
              placeholder="Immediate containment, equipment shutdown, PPE enforcement..."
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIncidentModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Incident Report'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteVisitorTarget)}
        title="Delete Site Visitor Record"
        message={`Remove visitor log for ${deleteVisitorTarget?.visitorName} (${deleteVisitorTarget?.badgeNo})?`}
        confirmLabel="Delete Log"
        destructive
        onCancel={() => setDeleteVisitorTarget(null)}
        onConfirm={() => {
          if (deleteVisitorTarget) void deleteSiteVisitor(deleteVisitorTarget.id);
          setDeleteVisitorTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteIncidentTarget)}
        title="Delete Safety Incident"
        message={`Remove this ${deleteIncidentTarget?.severity} severity HSE incident report from the register?`}
        confirmLabel="Delete Incident"
        destructive
        onCancel={() => setDeleteIncidentTarget(null)}
        onConfirm={() => {
          if (deleteIncidentTarget) void deleteSafetyIncident(deleteIncidentTarget.id);
          setDeleteIncidentTarget(null);
        }}
      />
    </div>
  );
}

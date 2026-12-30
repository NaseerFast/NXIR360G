import React, { useMemo, useState } from 'react';
import { ArrowLeft, Plus, Camera, Trash2, ExternalLink, Edit3, MapPin, CalendarRange, TrendingUp, UserCheck, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import type { SiteStatus, ActivityVerificationStatus, ProjectStatus } from '../types';
import { formatNaira, isDatePast } from '../utils/calculations';
import { sanitizeStorageSegment, uploadFileToStorage } from '../services/storageService';
import { ConfirmDialog, EmptyState, KpiCard, Modal, PageHeader, ProgressBar, SafeImage, StatusTag } from './ui/Primitives';

const TABS = [
  'Overview',
  'Progress',
  'Activities',
  'Sites',
  'Field Reports',
  'Evidence',
  'Risks',
  'Issues',
  'Inspections',
  'Consultant Instructions',
  'Payments',
  'Variations',
  'Documents',
  'Activity Log',
] as const;

type ProjectTab = (typeof TABS)[number];

export function ProjectDetailsView() {
  const {
    selectedProjectId,
    projects,
    sites,
    activities,
    fieldReports,
    evidence,
    risks,
    issues,
    inspections,
    instructions,
    payments,
    variations,
    documents,
    auditLogs,
    projectMetricsMap,
    canManageProjects,
    canReviewReports,
    canAdmin,
    profile,
    authProvider,
    isOnline,
    notify,
    createSite,
    createActivity,
    updateActivity,
    createDocument,
    updateProject,
    deleteProject,
    navigate,
  } = useApp();
  const { activeTenant, terms } = useTenant();

  const [tab, setTab] = useState<ProjectTab>('Overview');
  const [activityFilterForEvidence, setActivityFilterForEvidence] = useState<string>('ALL');
  const [showAddSite, setShowAddSite] = useState(false);
  const [showAddActivity, setShowAddActivity] = useState(false);
  const [showAddDoc, setShowAddDoc] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showEditProject, setShowEditProject] = useState(false);
  const [editProjForm, setEditProjForm] = useState({
    name: '',
    clientMda: '',
    projectType: '',
    state: '',
    lga: '',
    location: '',
    latitude: '',
    longitude: '',
    startDate: '',
    status: 'Active' as ProjectStatus,
    plannedCompletionDate: '',
    projectManagerName: '',
    contractValue: '',
  });

  const project = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const [siteForm, setSiteForm] = useState({ name: '', address: '', lga: '', latitude: '', longitude: '', siteStatus: 'Active' as SiteStatus });
  const [actForm, setActForm] = useState({
    milestoneName: '',
    name: '',
    description: '',
    weight: '10',
    siteId: '',
    plannedStart: new Date().toISOString().slice(0, 10),
    plannedFinish: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
    plannedProgress: '0',
    actualProgress: '0',
  });
  const [docForm, setDocForm] = useState({ title: '', category: 'Drawings & Technical', reference: '', fileName: '', fileUrl: '', notes: '' });
  const [uploadingDocFile, setUploadingDocFile] = useState(false);

  const metrics = project ? projectMetricsMap[project.id] : undefined;
  const pSites = useMemo(() => (project ? sites.filter((s) => s.projectId === project.id) : []), [sites, project]);
  const pActivities = useMemo(() => (project ? activities.filter((a) => a.projectId === project.id) : []), [activities, project]);
  const pReports = useMemo(() => (project ? fieldReports.filter((r) => r.projectId === project.id) : []), [fieldReports, project]);
  const pEvidence = useMemo(() => (project ? evidence.filter((e) => e.projectId === project.id) : []), [evidence, project]);
  const pRisks = useMemo(() => (project ? risks.filter((r) => r.projectId === project.id) : []), [risks, project]);
  const pIssues = useMemo(() => (project ? issues.filter((i) => i.projectId === project.id) : []), [issues, project]);
  const pInspections = useMemo(() => (project ? inspections.filter((i) => i.projectId === project.id) : []), [inspections, project]);
  const pInstructions = useMemo(() => (project ? instructions.filter((i) => i.projectId === project.id) : []), [instructions, project]);
  const pPayments = useMemo(() => (project ? payments.filter((p) => p.projectId === project.id) : []), [payments, project]);
  const pVariations = useMemo(() => (project ? variations.filter((v) => v.projectId === project.id) : []), [variations, project]);
  const pDocs = useMemo(() => (project ? documents.filter((d) => d.projectId === project.id) : []), [documents, project]);

  const pAudit = useMemo(() => {
    if (!project) return [];
    const relIds = new Set([
      project.id,
      ...pSites.map((s) => s.id),
      ...pActivities.map((a) => a.id),
      ...pReports.map((r) => r.id),
      ...pIssues.map((i) => i.id),
      ...pRisks.map((r) => r.id),
    ]);
    return auditLogs.filter((l) => relIds.has(l.recordId));
  }, [auditLogs, project, pSites, pActivities, pReports, pIssues, pRisks]);

  if (!project || !metrics) {
    return (
      <EmptyState
        title="No project selected"
        description="Choose a project from the portfolio list to inspect details."
        actionLabel="Back to Projects"
        onAction={() => navigate('projects')}
      />
    );
  }

  const displayedEvidence =
    activityFilterForEvidence === 'ALL'
      ? pEvidence
      : pEvidence.filter((e) => e.activityId === activityFilterForEvidence);

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => navigate('projects')}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Projects
      </button>

      <PageHeader
        title={project.name}
        subtitle={`${project.code} · ${project.clientMda} · ${project.state} / ${project.lga} · PM: ${project.projectManagerName}`}
        actions={
          <>
            <button
              type="button"
              onClick={() => navigate('map', { projectId: project.id })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-amber-700" />
              Map View
            </button>
            <button
              type="button"
              onClick={() => navigate('gantt', { projectId: project.id })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <CalendarRange className="w-3.5 h-3.5 text-slate-600" />
              Gantt
            </button>
            <button
              type="button"
              onClick={() => navigate('risk-forecast', { projectId: project.id })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <TrendingUp className="w-3.5 h-3.5 text-slate-600" />
              Forecast
            </button>
            <button
              type="button"
              onClick={() => navigate('visitors', { projectId: project.id })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 text-slate-600" />
              Visitors &amp; HSE
            </button>
            {canManageProjects && (
              <button
                type="button"
                onClick={() => {
                  setEditProjForm({
                    name: project.name,
                    clientMda: project.clientMda,
                    projectType: project.projectType || 'Highway & Interchange',
                    state: project.state,
                    lga: project.lga,
                    location: project.location || '',
                    latitude: String(project.latitude ?? 9.082),
                    longitude: String(project.longitude ?? 7.4951),
                    startDate: project.startDate || '',
                    status: project.status,
                    plannedCompletionDate: project.plannedCompletionDate,
                    projectManagerName: project.projectManagerName,
                    contractValue: String(project.contractValue),
                  });
                  setShowEditProject(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('field-report', { projectId: project.id, siteId: pSites[0]?.id || null, draftId: null })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Submit Field Report
            </button>
            {canAdmin && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            )}
          </>
        }
      />

      {/* 14-Tab Strip */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200">
        {TABS.map((t) => {
          const displayLabel =
            t === 'Consultant Instructions'
              ? terms.instructionTitle
              : t === 'Payments'
              ? terms.paymentShort === 'IPC'
                ? 'Payments (IPC)'
                : 'Drawdowns'
              : t === 'Inspections'
              ? terms.complianceLabel
              : t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-2 text-xs font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                tab === t
                  ? 'border-amber-700 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {displayLabel}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {tab === 'Overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <KpiCard label="Physical Progress" value={`${metrics.physicalProgress}%`} subtext={`Planned ${metrics.plannedProgress}% (${metrics.variance >= 0 ? '+' : ''}${metrics.variance}%)`} />
            <KpiCard label="Financial Progress" value={`${metrics.financialProgress}%`} subtext={`${formatNaira(metrics.certifiedPaid, true)} of ${formatNaira(metrics.adjustedContractValue, true)}`} />
            <KpiCard
              label="Health Score"
              value={`${metrics.healthScore}/100`}
              tone={metrics.healthLevel === 'Healthy' ? 'emerald' : metrics.healthLevel === 'Attention Required' ? 'amber' : 'red'}
              subtext={metrics.healthLevel}
            />
            <KpiCard label="Schedule Status" value={metrics.scheduleStatus} subtext={`Target: ${project.plannedCompletionDate}`} />
          </div>

          <div className="grid lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Health Score Breakdown &amp; Drivers</h3>
                <StatusTag label={metrics.healthLevel} />
              </div>
              <div className="space-y-1.5">
                {metrics.healthReasons.map((reason, idx) => (
                  <div key={idx} className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                    {reason}
                  </div>
                ))}
              </div>
              <div className="divide-y divide-slate-100">
                {metrics.factorBreakdown.map((f) => (
                  <div key={f.label} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800">{f.label}</div>
                      <div className="text-slate-500">{f.detail}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
                      <span className="text-slate-400">wt {f.weight}</span>
                      <span className={`font-semibold ${f.score >= 75 ? 'text-emerald-700' : f.score >= 50 ? 'text-amber-700' : 'text-red-700'}`}>
                        {f.score}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <h3 className="text-sm font-semibold text-slate-900">{terms.codeLabel} &amp; Location Metadata</h3>
              <dl className="divide-y divide-slate-100">
                {[
                  [terms.codeLabel, project.code],
                  [terms.clientLabel, project.clientMda],
                  ['Project Type', project.projectType],
                  ['Original Contract', formatNaira(project.contractValue)],
                  ['Approved Variations', formatNaira(metrics.approvedVariations)],
                  ['Adjusted Value', formatNaira(metrics.adjustedContractValue)],
                  [terms.regionLabel, `${project.state} / ${project.lga}`],
                  ['Location', project.location || '—'],
                  ['Coordinates', `${project.latitude}, ${project.longitude}`],
                  ['Start Date', project.startDate],
                  ['Planned Completion', project.plannedCompletionDate],
                  ['Last Site Report', metrics.lastUpdateDate || 'None yet'],
                ].map(([k, v]) => (
                  <div key={k} className="py-2 flex items-center justify-between gap-3">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="font-medium text-slate-900 text-right font-mono tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>
      )}

      {tab === 'Progress' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Computed Weighted Progress</h3>
              <p className="text-xs text-slate-500">
                Project progress is derived strictly from weighted activities (Total assigned weight: {metrics.totalWeight}%). Manual override is disabled.
              </p>
            </div>
            <StatusTag label={metrics.scheduleStatus} />
          </div>
          <ProgressBar actual={metrics.physicalProgress} planned={metrics.plannedProgress} showLabels />
          <div className="grid sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-slate-500">Weighted Actual</div>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1">{metrics.physicalProgress}%</div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-slate-500">Weighted Planned</div>
              <div className="text-xl font-bold font-mono text-slate-900 mt-1">{metrics.plannedProgress}%</div>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-slate-500">Variance</div>
              <div className={`text-xl font-bold font-mono mt-1 ${metrics.variance >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                {metrics.variance >= 0 ? '+' : ''}{metrics.variance}%
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'Activities' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs text-slate-600">
              {pActivities.length} activities · Combined weight: <strong className="font-mono">{metrics.totalWeight}%</strong>
            </div>
            {canManageProjects && (
              <button
                type="button"
                onClick={() => setShowAddActivity(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Weighted Activity
              </button>
            )}
          </div>
          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-3 px-4">Milestone / Activity</th>
                  <th className="py-3 px-3 text-right">Weight</th>
                  <th className="py-3 px-3">Schedule</th>
                  <th className="py-3 px-3 w-40">Progress</th>
                  <th className="py-3 px-3">Verification</th>
                  <th className="py-3 px-4 text-right">Evidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pActivities.map((act) => {
                  const evCount = pEvidence.filter((e) => e.activityId === act.id).length;
                  return (
                    <tr key={act.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4">
                        <div className="text-[11px] text-slate-500">{act.milestoneName}</div>
                        <div className="font-semibold text-slate-900">{act.name}</div>
                        {act.description && <div className="text-slate-500 mt-0.5 max-w-sm">{act.description}</div>}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums">{act.weight}%</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {act.plannedStart} → {act.plannedFinish}
                      </td>
                      <td className="py-3 px-3">
                        <ProgressBar actual={act.actualProgress} planned={act.plannedProgress} showLabels />
                      </td>
                      <td className="py-3 px-3">
                        {canReviewReports ? (
                          <select
                            value={act.verificationStatus}
                            onChange={(e) => updateActivity(act.id, { verificationStatus: e.target.value as ActivityVerificationStatus })}
                            className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                          >
                            <option value="Unverified">Unverified</option>
                            <option value="Pending Verification">Pending Verification</option>
                            <option value="Verified">Verified</option>
                            <option value="Rejected">Rejected</option>
                          </select>
                        ) : (
                          <StatusTag label={act.verificationStatus} />
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setActivityFilterForEvidence(act.id);
                            setTab('Evidence');
                          }}
                          className="inline-flex items-center gap-1 text-amber-800 font-medium hover:underline cursor-pointer"
                        >
                          {evCount} photo{evCount === 1 ? '' : 's'}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {pActivities.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500">
                      No weighted activities added yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'Sites' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            {canManageProjects && (
              <button
                type="button"
                onClick={() => {
                  setSiteForm({ ...siteForm, lga: project.lga, latitude: String(project.latitude), longitude: String(project.longitude) });
                  setShowAddSite(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Site
              </button>
            )}
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pSites.map((s) => (
              <div key={s.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-semibold text-sm text-slate-900">{s.name}</h4>
                  <StatusTag label={s.siteStatus} />
                </div>
                <div className="text-xs text-slate-600">{s.address || `${s.lga}, ${s.state}`}</div>
                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                  GPS: {s.latitude}, {s.longitude} · Last report: {s.lastReportDate || 'None'}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                  <button
                    type="button"
                    onClick={() => navigate('site-details', { projectId: project.id, siteId: s.id })}
                    className="font-medium text-amber-800 hover:underline cursor-pointer"
                  >
                    Open Site Details
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('field-report', { projectId: project.id, siteId: s.id, draftId: null })}
                    className="text-slate-700 hover:text-slate-900 cursor-pointer"
                  >
                    Log Report
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'Field Reports' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {pReports.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No field reports submitted for this project yet.</div>
          ) : (
            pReports.map((r) => (
              <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-slate-900">{r.siteName}</span>
                    <StatusTag label={r.submissionStatus} />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {r.reportDate} · {r.reporterName} · {r.labourCount} crew · {r.weather}
                  </div>
                  <p className="text-xs text-slate-700 mt-1 line-clamp-2">{r.activitiesCompleted}</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('review-queue')}
                  className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer shrink-0"
                >
                  Review
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'Evidence' && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 flex-wrap">
            <select
              value={activityFilterForEvidence}
              onChange={(e) => setActivityFilterForEvidence(e.target.value)}
              className="h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="ALL">All Activities ({pEvidence.length} photos)</option>
              {pActivities.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({pEvidence.filter((e) => e.activityId === a.id).length})
                </option>
              ))}
            </select>
          </div>
          {displayedEvidence.length === 0 ? (
            <EmptyState title="No supporting evidence yet" description="Submit a field report with photographs linked to an activity." />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedEvidence.map((ev) => (
                <div key={ev.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <SafeImage src={ev.imageUrl} alt={ev.title} className="w-full h-44 object-cover" />
                  <div className="p-3.5 space-y-1.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900">{ev.title}</span>
                      <StatusTag label={ev.verificationStatus} />
                    </div>
                    <div className="text-slate-600">{ev.activityName}</div>
                    <div className="font-mono text-[11px] text-slate-500">
                      {ev.captureDate} {ev.captureTime} · {ev.uploaderName}
                    </div>
                    {ev.reviewComments && <div className="text-slate-700 bg-slate-50 p-2 rounded border border-slate-100">{ev.reviewComments}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'Risks' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Category / Description</th>
                <th className="py-3 px-3 text-right">Score</th>
                <th className="py-3 px-3">Owner</th>
                <th className="py-3 px-3">Due Date</th>
                <th className="py-3 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pRisks.map((r) => (
                <tr key={r.id}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{r.category}</div>
                    <div className="text-slate-600 mt-0.5">{r.description}</div>
                    {r.mitigation && <div className="text-slate-500 mt-0.5">Mitigation: {r.mitigation}</div>}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">{r.score} ({r.probability}×{r.impact})</td>
                  <td className="py-3 px-3">{r.ownerName}</td>
                  <td className={`py-3 px-3 font-mono ${isDatePast(r.dueDate) && r.status !== 'Closed' ? 'text-red-700 font-semibold' : ''}`}>{r.dueDate}</td>
                  <td className="py-3 px-3"><StatusTag label={r.status} /></td>
                </tr>
              ))}
              {pRisks.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">No risks logged for this project.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'Issues' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Issue &amp; Corrective Action</th>
                <th className="py-3 px-3">Priority</th>
                <th className="py-3 px-3">Owner</th>
                <th className="py-3 px-3">Due Date</th>
                <th className="py-3 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pIssues.map((i) => (
                <tr key={i.id}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{i.description}</div>
                    <div className="text-slate-500 mt-0.5">Action: {i.correctiveAction || 'Pending'}</div>
                  </td>
                  <td className="py-3 px-3"><StatusTag label={i.priority} /></td>
                  <td className="py-3 px-3">{i.ownerName}</td>
                  <td className={`py-3 px-3 font-mono ${isDatePast(i.dueDate) && i.status !== 'Closed' ? 'text-red-700 font-semibold' : ''}`}>{i.dueDate}</td>
                  <td className="py-3 px-3"><StatusTag label={i.status} /></td>
                </tr>
              ))}
              {pIssues.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">No issues logged for this project.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'Inspections' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {pInspections.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No inspections recorded.</div>
          ) : (
            pInspections.map((ins) => (
              <div key={ins.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{ins.inspectorName} · {ins.inspectionDate}</span>
                  <StatusTag label={ins.status} />
                </div>
                <p className="text-slate-700">{ins.findings}</p>
                <div className="text-slate-500">Required Action: {ins.actionsRequired || 'None'} · Due {ins.dueDate}</div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'Consultant Instructions' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {pInstructions.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No consultant instructions recorded.</div>
          ) : (
            pInstructions.map((ci) => (
              <div key={ci.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-900">{ci.instructionNumber} · {ci.instructionDate}</span>
                  <StatusTag label={ci.status} />
                </div>
                <p className="text-slate-700">{ci.description}</p>
                <div className="text-slate-500">Responsible: {ci.responsiblePerson} · Due {ci.dueDate}</div>
                {ci.actionTaken && <div className="text-slate-700 bg-slate-50 p-2 rounded border border-slate-100">Response: {ci.actionTaken}</div>}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'Payments' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Certificate #</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-3">Submitted</th>
                <th className="py-3 px-3">Approval</th>
                <th className="py-3 px-3">Payment Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pPayments.map((pc) => (
                <tr key={pc.id}>
                  <td className="py-3 px-4 font-mono font-semibold">{pc.certificateNumber}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNaira(pc.amount)}</td>
                  <td className="py-3 px-3 font-mono">{pc.submissionDate}</td>
                  <td className="py-3 px-3"><StatusTag label={pc.approvalStatus} /></td>
                  <td className="py-3 px-3"><StatusTag label={pc.paymentStatus} /></td>
                </tr>
              ))}
              {pPayments.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-slate-500">No payment certificates recorded.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'Variations' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Reference / Description</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-3">Date</th>
                <th className="py-3 px-3">Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {pVariations.map((v) => (
                <tr key={v.id}>
                  <td className="py-3 px-4">
                    <div className="font-mono font-semibold text-slate-900">{v.referenceNumber}</div>
                    <div className="text-slate-600 mt-0.5">{v.description}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">{formatNaira(v.amount)}</td>
                  <td className="py-3 px-3 font-mono">{v.variationDate}</td>
                  <td className="py-3 px-3"><StatusTag label={v.approvalStatus} /></td>
                </tr>
              ))}
              {pVariations.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-slate-500">No contract variations recorded.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'Documents' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowAddDoc(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Register Document
            </button>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {pDocs.map((d) => (
              <div key={d.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">{d.title}</div>
                  <div className="text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>
                      {d.category} · Ref {d.reference} · {d.fileName} · {d.uploadedByName}
                    </span>
                    {d.fileUrl && /^https?:\/\//i.test(d.fileUrl) && (
                      <a
                        href={d.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium"
                      >
                        Open
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
                <span className="font-mono text-slate-500 shrink-0">{d.uploadDate}</span>
              </div>
            ))}
            {pDocs.length === 0 && <div className="p-8 text-center text-sm text-slate-500">No documents registered yet.</div>}
          </div>
        </div>
      )}

      {tab === 'Activity Log' && (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {pAudit.map((l) => (
            <div key={l.id} className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-slate-900">{l.userName}</span>{' '}
                <span className="text-slate-700">{l.action}</span>{' '}
                <span className="text-slate-500">({l.recordType})</span>
                {l.newValue && <div className="text-slate-500 mt-0.5">{l.newValue}</div>}
              </div>
              <span className="font-mono text-[11px] text-slate-400 shrink-0">{l.timestamp.slice(0, 16).replace('T', ' ')}</span>
            </div>
          ))}
          {pAudit.length === 0 && <div className="p-8 text-center text-sm text-slate-500">No audit entries yet for this project.</div>}
        </div>
      )}

      {/* Modals */}
      <Modal open={showAddSite} title="Add Construction Site" onClose={() => setShowAddSite(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!siteForm.name.trim()) return;
            await createSite({
              projectId: project.id,
              name: siteForm.name.trim(),
              address: siteForm.address.trim(),
              state: project.state,
              lga: siteForm.lga.trim() || project.lga,
              latitude: Number(siteForm.latitude || project.latitude),
              longitude: Number(siteForm.longitude || project.longitude),
              siteStatus: siteForm.siteStatus,
              lastReportDate: '',
            });
            setShowAddSite(false);
          }}
          className="space-y-3"
        >
          <input required placeholder="Site name *" value={siteForm.name} onChange={(e) => setSiteForm({ ...siteForm, name: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <input placeholder="Address / Chainage" value={siteForm.address} onChange={(e) => setSiteForm({ ...siteForm, address: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="LGA" value={siteForm.lga} onChange={(e) => setSiteForm({ ...siteForm, lga: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            <select value={siteForm.siteStatus} onChange={(e) => setSiteForm({ ...siteForm, siteStatus: e.target.value as SiteStatus })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg">
              {['Active', 'Mobilising', 'Suspended', 'Completed'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input placeholder="Latitude" value={siteForm.latitude} onChange={(e) => setSiteForm({ ...siteForm, latitude: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            <input placeholder="Longitude" value={siteForm.longitude} onChange={(e) => setSiteForm({ ...siteForm, longitude: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddSite(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg cursor-pointer">Add Site</button>
          </div>
        </form>
      </Modal>

      <Modal open={showAddActivity} title="Add Weighted Activity" onClose={() => setShowAddActivity(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!actForm.name.trim()) return;
            await createActivity({
              projectId: project.id,
              siteId: actForm.siteId || pSites[0]?.id || '',
              milestoneName: actForm.milestoneName.trim() || 'General',
              name: actForm.name.trim(),
              description: actForm.description.trim(),
              weight: Math.max(0, Math.min(100, Number(actForm.weight || 10))),
              plannedStart: actForm.plannedStart,
              plannedFinish: actForm.plannedFinish,
              actualCompletionDate: '',
              plannedProgress: Number(actForm.plannedProgress || 0),
              actualProgress: Number(actForm.actualProgress || 0),
              verificationStatus: 'Unverified',
            });
            setShowAddActivity(false);
          }}
          className="space-y-3"
        >
          <input required placeholder="Milestone name (e.g., Substructure)" value={actForm.milestoneName} onChange={(e) => setActForm({ ...actForm, milestoneName: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <input required placeholder="Activity name *" value={actForm.name} onChange={(e) => setActForm({ ...actForm, name: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <textarea rows={2} placeholder="Scope description" value={actForm.description} onChange={(e) => setActForm({ ...actForm, description: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] text-slate-500">Weight (%)</label>
              <input type="number" min={1} max={100} value={actForm.weight} onChange={(e) => setActForm({ ...actForm, weight: e.target.value })} className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Planned (%)</label>
              <input type="number" min={0} max={100} value={actForm.plannedProgress} onChange={(e) => setActForm({ ...actForm, plannedProgress: e.target.value })} className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Actual (%)</label>
              <input type="number" min={0} max={100} value={actForm.actualProgress} onChange={(e) => setActForm({ ...actForm, actualProgress: e.target.value })} className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] text-slate-500">Planned Start</label>
              <input type="date" value={actForm.plannedStart} onChange={(e) => setActForm({ ...actForm, plannedStart: e.target.value })} className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="text-[11px] text-slate-500">Planned Finish</label>
              <input type="date" value={actForm.plannedFinish} onChange={(e) => setActForm({ ...actForm, plannedFinish: e.target.value })} className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddActivity(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg cursor-pointer">Save Activity</button>
          </div>
        </form>
      </Modal>

      <Modal open={showAddDoc} title="Register Project Document" onClose={() => setShowAddDoc(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!docForm.title.trim()) return;
            const trimmedUrl = docForm.fileUrl.trim();
            if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
              notify('error', 'Document URL must begin with https:// or http://.');
              return;
            }
            await createDocument({
              projectId: project.id,
              title: docForm.title.trim(),
              category: docForm.category,
              reference: docForm.reference.trim() || 'DOC-REF',
              fileName: docForm.fileName.trim() || 'document.pdf',
              ...(trimmedUrl ? { fileUrl: trimmedUrl } : {}),
              uploadedByName: profile?.name || 'User',
              uploadDate: new Date().toISOString().slice(0, 10),
              notes: docForm.notes.trim(),
            });
            setDocForm({ title: '', category: 'Drawings & Technical', reference: '', fileName: '', fileUrl: '', notes: '' });
            setShowAddDoc(false);
          }}
          className="space-y-3"
        >
          <input required placeholder="Document title *" value={docForm.title} onChange={(e) => setDocForm({ ...docForm, title: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <div className="grid grid-cols-2 gap-3">
            <select value={docForm.category} onChange={(e) => setDocForm({ ...docForm, category: e.target.value })} className="h-10 px-2.5 text-sm border border-slate-300 rounded-lg">
              {['Contract', 'Drawings & Technical', 'Safety & Traffic', 'Quality Assurance', 'Correspondence'].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input placeholder="Reference #" value={docForm.reference} onChange={(e) => setDocForm({ ...docForm, reference: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <input placeholder="File name (e.g., drawing_rev_c.pdf)" value={docForm.fileName} onChange={(e) => setDocForm({ ...docForm, fileName: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <input
            type="url"
            maxLength={500}
            placeholder="Document URL (optional https://...)"
            value={docForm.fileUrl}
            onChange={(e) => setDocForm({ ...docForm, fileUrl: e.target.value })}
            className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg"
          />
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                Attach File (Firebase Storage)
              </label>
              {uploadingDocFile && <span className="text-[11px] font-medium text-amber-800">Uploading...</span>}
            </div>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.dwg"
              disabled={uploadingDocFile}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (authProvider !== 'firebase' || !isOnline) {
                  setDocForm((prev) => ({ ...prev, fileName: prev.fileName || file.name }));
                  notify('info', 'Cloud Storage upload requires an online Firebase session. Enter an https:// URL if hosted elsewhere.');
                  return;
                }
                setUploadingDocFile(true);
                try {
                  const path = `tenants/${sanitizeStorageSegment(activeTenant.id)}/documents/${sanitizeStorageSegment(project.id)}/${Date.now()}-${sanitizeStorageSegment(file.name)}`;
                  const url = await uploadFileToStorage(path, file);
                  setDocForm((prev) => ({
                    ...prev,
                    fileName: file.name,
                    fileUrl: url,
                  }));
                  notify('success', `Uploaded ${file.name} to Storage.`);
                } catch (err) {
                  const msg = err instanceof Error ? err.message : 'File upload failed';
                  notify('error', `Upload failed (${msg}). You can paste an https:// document link manually.`);
                } finally {
                  setUploadingDocFile(false);
                  e.target.value = '';
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
            />
          </div>
          <textarea rows={2} placeholder="Notes" value={docForm.notes} onChange={(e) => setDocForm({ ...docForm, notes: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowAddDoc(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={uploadingDocFile} className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg cursor-pointer disabled:opacity-60">Save Document</button>
          </div>
        </form>
      </Modal>

      <Modal open={showEditProject} title="Edit Project Details" onClose={() => setShowEditProject(false)} size="lg">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!editProjForm.name.trim()) return;
            await updateProject(project.id, {
              name: editProjForm.name.trim(),
              clientMda: editProjForm.clientMda.trim(),
              projectType: editProjForm.projectType.trim(),
              state: editProjForm.state.trim() || project.state,
              lga: editProjForm.lga.trim() || project.lga,
              location: editProjForm.location.trim(),
              latitude: Number(editProjForm.latitude || project.latitude),
              longitude: Number(editProjForm.longitude || project.longitude),
              startDate: editProjForm.startDate,
              status: editProjForm.status,
              plannedCompletionDate: editProjForm.plannedCompletionDate,
              projectManagerName: editProjForm.projectManagerName.trim(),
              contractValue: Number(editProjForm.contractValue || project.contractValue),
            });
            setShowEditProject(false);
          }}
          className="space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Project Name</label>
            <input required value={editProjForm.name} onChange={(e) => setEditProjForm({ ...editProjForm, name: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{terms.clientLabel}</label>
              <input value={editProjForm.clientMda} onChange={(e) => setEditProjForm({ ...editProjForm, clientMda: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Project Type</label>
              <select value={editProjForm.projectType} onChange={(e) => setEditProjForm({ ...editProjForm, projectType: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
                {Array.from(new Set([...terms.projectTypes, editProjForm.projectType].filter(Boolean))).map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{terms.regionUnitLabel}</label>
              <input value={editProjForm.state} onChange={(e) => setEditProjForm({ ...editProjForm, state: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">{terms.subRegionUnitLabel}</label>
              <input value={editProjForm.lga} onChange={(e) => setEditProjForm({ ...editProjForm, lga: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Location Description</label>
            <input value={editProjForm.location} onChange={(e) => setEditProjForm({ ...editProjForm, location: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
              <input type="number" step="0.0001" value={editProjForm.latitude} onChange={(e) => setEditProjForm({ ...editProjForm, latitude: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
              <input type="number" step="0.0001" value={editProjForm.longitude} onChange={(e) => setEditProjForm({ ...editProjForm, longitude: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
              <select value={editProjForm.status} onChange={(e) => setEditProjForm({ ...editProjForm, status: e.target.value as ProjectStatus })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
                {['Planning', 'Active', 'At Risk', 'Delayed', 'Completed', 'Suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contract Value (NGN)</label>
              <input type="number" min={0} value={editProjForm.contractValue} onChange={(e) => setEditProjForm({ ...editProjForm, contractValue: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
              <input type="date" value={editProjForm.startDate} onChange={(e) => setEditProjForm({ ...editProjForm, startDate: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Planned Completion</label>
              <input type="date" value={editProjForm.plannedCompletionDate} onChange={(e) => setEditProjForm({ ...editProjForm, plannedCompletionDate: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Project Manager</label>
            <input value={editProjForm.projectManagerName} onChange={(e) => setEditProjForm({ ...editProjForm, projectManagerName: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowEditProject(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Save Changes</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Delete Project"
        message={`Permanently delete "${project.name}" (${project.code})? This action is recorded in the audit log.`}
        confirmLabel="Delete Project"
        destructive
        onCancel={() => setShowDeleteConfirm(false)}
        onConfirm={async () => {
          setShowDeleteConfirm(false);
          await deleteProject(project.id);
          navigate('projects');
        }}
      />
    </div>
  );
}

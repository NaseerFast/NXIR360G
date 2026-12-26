import React, { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, HelpCircle, AlertTriangle, Search, MapPin, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { FieldReport, IssuePriority } from '../types';
import { EmptyState, Modal, PageHeader, SafeImage, StatusTag } from './ui/Primitives';

export function ReportReviewQueueView() {
  const {
    fieldReports,
    evidence,
    activities,
    auditLogs,
    canReviewReports,
    reviewFieldReport,
    createIssue,
    createRisk,
    navigate,
  } = useApp();

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [linkedActId, setLinkedActId] = useState('');

  const [escalateMode, setEscalateMode] = useState<'issue' | 'risk' | null>(null);
  const [escDesc, setEscDesc] = useState('');
  const [escPriority, setEscPriority] = useState<IssuePriority>('High');
  const [escDue, setEscDue] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
  );
  const [escProb, setEscProb] = useState(3);
  const [escImpact, setEscImpact] = useState(4);

  const filtered = useMemo(() => {
    return fieldReports.filter((r) => {
      if (statusFilter !== 'ALL' && r.submissionStatus !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          r.siteName.toLowerCase().includes(q) ||
          r.projectName.toLowerCase().includes(q) ||
          r.reporterName.toLowerCase().includes(q) ||
          r.activitiesCompleted.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [fieldReports, statusFilter, search]);

  const activeReport: FieldReport | undefined =
    filtered.find((r) => r.id === selectedId) || fieldReports.find((r) => r.id === selectedId) || filtered[0];

  const reportEvidence = useMemo(
    () => (activeReport ? evidence.filter((e) => e.reportId === activeReport.id) : []),
    [activeReport, evidence]
  );

  const reportActivities = useMemo(
    () => (activeReport ? activities.filter((a) => a.projectId === activeReport.projectId) : []),
    [activeReport, activities]
  );

  const reportAudit = useMemo(
    () => (activeReport ? auditLogs.filter((l) => l.recordId === activeReport.id) : []),
    [activeReport, auditLogs]
  );

  const openReport = (r: FieldReport) => {
    setSelectedId(r.id);
    setComment(r.reviewComments || '');
    setLinkedActId(r.linkedActivityId || '');
  };

  const handleDecision = async (status: FieldReport['submissionStatus']) => {
    if (!activeReport) return;
    await reviewFieldReport(activeReport.id, status, comment.trim(), linkedActId || undefined);
  };

  const handleCreateFromReport = async () => {
    if (!activeReport || !escDesc.trim()) return;
    if (escalateMode === 'issue') {
      await createIssue({
        projectId: activeReport.projectId,
        siteId: activeReport.siteId,
        description: escDesc.trim(),
        priority: escPriority,
        ownerName: activeReport.reporterName,
        dueDate: escDue,
        correctiveAction: 'Follow up from field report review.',
        status: 'Open',
        closureEvidence: '',
        sourceReportId: activeReport.id,
        createdAt: new Date().toISOString(),
      });
    } else if (escalateMode === 'risk') {
      await createRisk({
        projectId: activeReport.projectId,
        siteId: activeReport.siteId,
        category: 'Site Operations',
        description: escDesc.trim(),
        probability: escProb,
        impact: escImpact,
        score: escProb * escImpact,
        ownerName: activeReport.reporterName,
        mitigation: 'Monitor daily field reports and assign mitigation lead.',
        dueDate: escDue,
        status: 'Open',
        sourceReportId: activeReport.id,
        createdAt: new Date().toISOString(),
      });
    }
    setEscalateMode(null);
    setEscDesc('');
  };

  const filters = ['ALL', 'Submitted', 'Under review', 'Requires clarification', 'Verified', 'Rejected', 'Draft'];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Report Review Queue"
        subtitle="Verify submitted progress against GPS-linked evidence, request clarifications, or escalate issues and risks."
        actions={
          <button
            type="button"
            onClick={() => navigate('field-report', { draftId: null })}
            className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            New Field Report
          </button>
        }
      />

      {/* Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search site, project, engineer..."
            className="w-full h-10 pl-9 pr-3 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {filters.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === f
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {f === 'ALL' ? 'All Reports' : f}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No reports match this filter"
          description="Submit a field report or adjust your status filter to review records."
          actionLabel="Clear Filters"
          onAction={() => {
            setStatusFilter('ALL');
            setSearch('');
          }}
        />
      ) : (
        <div className="grid lg:grid-cols-12 gap-5 items-start">
          {/* List */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
            {filtered.map((r) => {
              const isSelected = activeReport?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openReport(r)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer ${
                    isSelected ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-sm text-slate-900 leading-snug">{r.siteName}</div>
                    <StatusTag label={r.submissionStatus} />
                  </div>
                  <div className="text-xs text-slate-500 mt-1 truncate">{r.projectName}</div>
                  <div className="flex items-center gap-2 text-xs text-slate-500 mt-2 font-mono tabular-nums">
                    <span>{r.reportDate}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans">{r.reporterName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{r.labourCount} crew</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Detail Inspector */}
          {activeReport && (
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">{activeReport.projectName}</div>
                  <h2 className="text-lg font-display font-bold text-slate-900 mt-0.5">{activeReport.siteName}</h2>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1.5">
                    <span className="font-mono tabular-nums">{activeReport.reportDate}</span>
                    <span>·</span>
                    <span>{activeReport.reporterName}</span>
                    <span>·</span>
                    <span>{activeReport.weather}</span>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <MapPin className="w-3.5 h-3.5 text-amber-700" />
                      {activeReport.gpsStatus}
                      {activeReport.gpsLat !== undefined && activeReport.gpsLng !== undefined && (
                        <> ({activeReport.gpsLat}, {activeReport.gpsLng})</>
                      )}
                    </span>
                  </div>
                </div>
                <StatusTag label={activeReport.submissionStatus} />
              </div>

              <div className="space-y-4 text-sm">
                <div>
                  <div className="text-xs font-semibold text-slate-500 mb-1">Activities Completed</div>
                  <p className="text-slate-800 leading-relaxed">{activeReport.activitiesCompleted || 'No narrative recorded.'}</p>
                </div>

                <div className="grid sm:grid-cols-3 gap-4 border-y border-slate-100 py-3">
                  <div>
                    <div className="text-xs text-slate-500">Labour</div>
                    <div className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">{activeReport.labourCount} workers</div>
                    {activeReport.labourBreakdown && <div className="text-xs text-slate-600 mt-0.5">{activeReport.labourBreakdown}</div>}
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Equipment</div>
                    <div className="text-xs text-slate-800 mt-0.5">{activeReport.equipmentUsed || 'None listed'}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500">Materials</div>
                    <div className="text-xs text-slate-800 mt-0.5">{activeReport.materialsUsed || 'None listed'}</div>
                  </div>
                </div>

                {(activeReport.delays || activeReport.issuesText || activeReport.safetyObservations) && (
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div className="text-xs font-semibold text-slate-700">Delays</div>
                      <p className="text-xs text-slate-600 mt-1">{activeReport.delays || 'None'}</p>
                    </div>
                    <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3">
                      <div className="text-xs font-semibold text-amber-900">Issues Reported</div>
                      <p className="text-xs text-amber-900/80 mt-1">{activeReport.issuesText || 'None'}</p>
                    </div>
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div className="text-xs font-semibold text-slate-700">Safety</div>
                      <p className="text-xs text-slate-600 mt-1">{activeReport.safetyObservations || 'No hazards noted'}</p>
                    </div>
                  </div>
                )}

                {/* Linked Evidence */}
                <div>
                  <div className="text-xs font-semibold text-slate-500 mb-2">
                    Supporting Photographs ({reportEvidence.length})
                  </div>
                  {reportEvidence.length === 0 ? (
                    <div className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      No photographs linked to this field report.
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {reportEvidence.map((ev) => (
                        <div key={ev.id} className="border border-slate-200 rounded-lg overflow-hidden">
                          <SafeImage src={ev.imageUrl} alt={ev.title} className="w-full h-36 object-cover" />
                          <div className="p-2.5 text-xs space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-medium text-slate-900">{ev.title}</span>
                              <StatusTag label={ev.verificationStatus} />
                            </div>
                            <div className="text-slate-500">{ev.activityName}</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              {ev.captureDate} {ev.captureTime}
                              {ev.gpsLat !== undefined && ev.gpsLng !== undefined && ` · ${ev.gpsLat}, ${ev.gpsLng}`}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Review Controls */}
                <div className="border-t border-slate-200 pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="text-xs font-semibold text-slate-900">Manager / Consultant Verification</div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEscDesc(activeReport.issuesText || activeReport.delays || '');
                          setEscalateMode('issue');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-red-600" />
                        Create Issue
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEscDesc(activeReport.delays || activeReport.issuesText || '');
                          setEscalateMode('risk');
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                        Create Risk
                      </button>
                    </div>
                  </div>

                  {canReviewReports ? (
                    <>
                      <div className="grid sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-slate-500 mb-1">Link to Weighted Activity</label>
                          <select
                            value={linkedActId}
                            onChange={(e) => setLinkedActId(e.target.value)}
                            className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                          >
                            <option value="">None linked</option>
                            {reportActivities.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name} ({a.weight}%)
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex items-end text-xs text-slate-500">
                          {activeReport.reviewedByName && (
                            <span>Last reviewed by {activeReport.reviewedByName}</span>
                          )}
                        </div>
                      </div>

                      <textarea
                        rows={2}
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Add verification comments, drawing references, or clarification instructions..."
                        className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
                      />

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleDecision('Verified')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Verify Report
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision('Requires clarification')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg hover:bg-amber-100 cursor-pointer"
                        >
                          <HelpCircle className="w-3.5 h-3.5" />
                          Request Clarification
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDecision('Rejected')}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-800 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Reject
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      {activeReport.reviewComments || 'Awaiting review by Project Manager or Consultant.'}
                    </div>
                  )}
                </div>

                {/* Audit History */}
                {reportAudit.length > 0 && (
                  <div className="border-t border-slate-200 pt-3">
                    <div className="text-xs font-semibold text-slate-500 mb-2">Audit History</div>
                    <div className="space-y-1.5 text-xs text-slate-600">
                      {reportAudit.map((l) => (
                        <div key={l.id} className="flex items-center justify-between gap-2">
                          <span>
                            <strong className="text-slate-800">{l.userName}</strong> — {l.action}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0">
                            {l.timestamp.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      <Modal
        open={Boolean(escalateMode)}
        title={escalateMode === 'issue' ? 'Create Issue from Field Report' : 'Create Risk from Field Report'}
        subtitle={activeReport ? `${activeReport.siteName} · ${activeReport.reportDate}` : undefined}
        onClose={() => setEscalateMode(null)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Description *</label>
            <textarea
              rows={3}
              value={escDesc}
              onChange={(e) => setEscDesc(e.target.value)}
              className="w-full p-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          {escalateMode === 'issue' ? (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                <select
                  value={escPriority}
                  onChange={(e) => setEscPriority(e.target.value as IssuePriority)}
                  className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={escDue}
                  onChange={(e) => setEscDue(e.target.value)}
                  className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Probability (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={escProb}
                  onChange={(e) => setEscProb(Number(e.target.value))}
                  className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Impact (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={escImpact}
                  onChange={(e) => setEscImpact(Number(e.target.value))}
                  className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Due Date</label>
                <input
                  type="date"
                  value={escDue}
                  onChange={(e) => setEscDue(e.target.value)}
                  className="w-full h-10 px-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setEscalateMode(null)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleCreateFromReport}
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              Save {escalateMode === 'issue' ? 'Issue' : 'Risk'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

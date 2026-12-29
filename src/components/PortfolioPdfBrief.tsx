import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X, FileText, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { formatNaira } from '../utils/calculations';

interface PortfolioPdfBriefProps {
  open: boolean;
  onClose: () => void;
}

export function PortfolioPdfBrief({ open, onClose }: PortfolioPdfBriefProps) {
  const {
    projects,
    sites,
    fieldReports,
    issues,
    risks,
    payments,
    variations,
    projectMetricsMap,
    profile,
  } = useApp();
  const { activeTenant, terms } = useTenant();

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    document.body.classList.add('printing-brief');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.classList.remove('printing-brief');
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const summary = useMemo(() => {
    const totalProjects = projects.length;
    const activeCount = projects.filter((p) => p.status !== 'Completed' && p.status !== 'Suspended').length;
    const completedCount = projects.filter((p) => p.status === 'Completed').length;
    const healthyCount = projects.filter((p) => projectMetricsMap[p.id]?.healthLevel === 'Healthy').length;
    const attentionCount = projects.filter((p) => projectMetricsMap[p.id]?.healthLevel === 'Attention Required').length;
    const interventionCount = projects.filter((p) => projectMetricsMap[p.id]?.healthLevel === 'Intervention Required').length;

    const totalContractValue = projects.reduce(
      (sum, p) => sum + (projectMetricsMap[p.id]?.adjustedContractValue ?? p.contractValue ?? 0),
      0
    );
    const avgPhysical =
      totalProjects > 0
        ? Number((projects.reduce((s, p) => s + (projectMetricsMap[p.id]?.physicalProgress || 0), 0) / totalProjects).toFixed(1))
        : 0;
    const avgPlanned =
      totalProjects > 0
        ? Number((projects.reduce((s, p) => s + (projectMetricsMap[p.id]?.plannedProgress || 0), 0) / totalProjects).toFixed(1))
        : 0;
    const avgFinancial =
      totalProjects > 0
        ? Number((projects.reduce((s, p) => s + (projectMetricsMap[p.id]?.financialProgress || 0), 0) / totalProjects).toFixed(1))
        : 0;

    const certifiedIpcTotal = payments
      .filter((pm) => pm.approvalStatus === 'Approved')
      .reduce((sum, pm) => sum + (pm.amount || 0), 0);
    const paidIpcTotal = payments
      .filter((pm) => pm.paymentStatus === 'Paid')
      .reduce((sum, pm) => sum + (pm.amount || 0), 0);
    const pendingIpcTotal = payments
      .filter((pm) => pm.approvalStatus === 'Submitted' || pm.approvalStatus === 'Under Review')
      .reduce((sum, pm) => sum + (pm.amount || 0), 0);

    const approvedVariationsTotal = variations
      .filter((v) => v.approvalStatus === 'Approved')
      .reduce((sum, v) => sum + (v.amount || 0), 0);
    const pendingVariationsTotal = variations
      .filter((v) => v.approvalStatus === 'Proposed' || v.approvalStatus === 'Under Review')
      .reduce((sum, v) => sum + (v.amount || 0), 0);

    const openIssues = issues.filter((i) => i.status !== 'Resolved' && i.status !== 'Closed');
    const criticalAndHighIssues = openIssues
      .filter((i) => i.priority === 'Critical' || i.priority === 'High')
      .sort((a, b) => (a.priority === 'Critical' ? -1 : 1) - (b.priority === 'Critical' ? -1 : 1))
      .slice(0, 8);

    const highRisks = risks
      .filter((r) => r.status !== 'Closed' && r.score >= 12)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);

    const approvedReports = fieldReports.filter((r) => r.submissionStatus === 'Verified').length;
    const submittedReports = fieldReports.filter(
      (r) => r.submissionStatus === 'Submitted' || r.submissionStatus === 'Under review'
    ).length;

    const sortedProjects = [...projects].sort(
      (a, b) => (projectMetricsMap[a.id]?.healthScore || 0) - (projectMetricsMap[b.id]?.healthScore || 0)
    );

    return {
      totalProjects,
      activeCount,
      completedCount,
      healthyCount,
      attentionCount,
      interventionCount,
      totalContractValue,
      avgPhysical,
      avgPlanned,
      avgFinancial,
      variance: Number((avgPhysical - avgPlanned).toFixed(1)),
      certifiedIpcTotal,
      paidIpcTotal,
      pendingIpcTotal,
      approvedVariationsTotal,
      pendingVariationsTotal,
      openIssuesCount: openIssues.length,
      criticalAndHighIssues,
      highRisks,
      approvedReports,
      submittedReports,
      activeSites: sites.filter((s) => s.siteStatus !== 'Completed').length,
      sortedProjects,
    };
  }, [projects, sites, fieldReports, issues, risks, payments, variations, projectMetricsMap]);

  if (!open || typeof document === 'undefined') return null;

  const generatedAt = new Date();
  const dateLabel = generatedAt.toISOString().slice(0, 10);
  const timeLabel = generatedAt.toTimeString().slice(0, 5);
  const briefRef = `NG3-${activeTenant.code || 'PORT'}-${dateLabel.replace(/-/g, '')}`;

  const modalContent = (
    <div
      id="portfolio-pdf-brief-portal"
      className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-[2px] flex flex-col overflow-hidden print:static print:inset-auto print:bg-white print:block print:overflow-visible"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-brief-title"
    >
      {/* Top Toolbar (hidden on print) */}
      <div className="no-print shrink-0 bg-slate-900 text-white border-b border-slate-700 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileText className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <h2 id="pdf-brief-title" className="text-sm font-semibold truncate">
              Executive Portfolio Brief — Print / Save PDF
            </h2>
            <p className="text-[11px] text-slate-300 truncate">
              Choose &ldquo;Save as PDF&rdquo; in the print dialog for a clean client-ready report.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close brief preview"
            className="h-9 w-9 inline-flex items-center justify-center bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable A4 Preview Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8 print:p-0 print:overflow-visible">
        <article className="mx-auto max-w-[900px] bg-white text-slate-900 rounded-xl shadow-2xl border border-slate-200 p-6 sm:p-10 space-y-7 print:max-w-none print:rounded-none print:shadow-none print:border-0 print:p-0">
          {/* Header Banner */}
          <header className="border-b-2 border-slate-900 pb-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-lg bg-slate-900 text-white font-display font-bold text-base flex items-center justify-center shrink-0">
                NG
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-widest text-amber-700">
                  NG3GRIDX · Civil Engineering Portfolio Brief
                </div>
                <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 leading-tight mt-0.5">
                  {activeTenant.name}
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  {terms.sectorLabel} · {terms.complianceLabel}
                </p>
              </div>
            </div>
            <div className="text-left sm:text-right text-[11px] text-slate-600 space-y-0.5 font-mono shrink-0">
              <div><span className="text-slate-400">REF:</span> {briefRef}</div>
              <div><span className="text-slate-400">DATE:</span> {dateLabel} {timeLabel}</div>
              <div><span className="text-slate-400">PREPARED BY:</span> {profile?.name || 'Portfolio Office'}</div>
              <div><span className="text-slate-400">ROLE:</span> {profile?.role || 'Executive'}</div>
            </div>
          </header>

          {/* Executive KPI Snapshot */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              1. Portfolio Performance Snapshot
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Adjusted Contract Value</div>
                <div className="text-base font-bold text-slate-900 font-mono mt-1 tabular-nums">
                  {formatNaira(summary.totalContractValue)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {summary.totalProjects} projects · {summary.activeSites} active sites
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Avg. Physical Progress</div>
                <div className="text-base font-bold text-slate-900 font-mono mt-1 tabular-nums">
                  {summary.avgPhysical}%
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Planned {summary.avgPlanned}% ({summary.variance >= 0 ? `+${summary.variance}` : summary.variance}%)
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Health Distribution</div>
                <div className="text-sm font-bold text-slate-900 mt-1 tabular-nums">
                  <span className="text-emerald-700">{summary.healthyCount}H</span>
                  {' · '}
                  <span className="text-amber-700">{summary.attentionCount}A</span>
                  {' · '}
                  <span className="text-red-700">{summary.interventionCount}I</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Healthy · Attention · Intervention
                </div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Field Verification</div>
                <div className="text-base font-bold text-slate-900 font-mono mt-1 tabular-nums">
                  {summary.approvedReports}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Verified · {summary.submittedReports} awaiting review
                </div>
              </div>
            </div>
          </section>

          {/* Commercial Exposure Summary */}
          <section className="space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              2. Commercial Exposure (IPCs &amp; Variations)
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase font-semibold text-slate-500">Avg. Financial Progress</div>
                <div className="text-sm font-bold font-mono text-slate-900 mt-1 tabular-nums">{summary.avgFinancial}%</div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase font-semibold text-slate-500">Certified IPCs (Paid)</div>
                <div className="text-sm font-bold font-mono text-emerald-800 mt-1 tabular-nums">{formatNaira(summary.paidIpcTotal)}</div>
                <div className="text-[10px] text-slate-500">of {formatNaira(summary.certifiedIpcTotal)} approved</div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase font-semibold text-slate-500">Pending IPC Review</div>
                <div className="text-sm font-bold font-mono text-amber-800 mt-1 tabular-nums">{formatNaira(summary.pendingIpcTotal)}</div>
              </div>
              <div className="border border-slate-200 rounded-lg p-3">
                <div className="text-[10px] uppercase font-semibold text-slate-500">Variations (Approved)</div>
                <div className="text-sm font-bold font-mono text-slate-900 mt-1 tabular-nums">{formatNaira(summary.approvedVariationsTotal)}</div>
                <div className="text-[10px] text-slate-500">{formatNaira(summary.pendingVariationsTotal)} pending</div>
              </div>
            </div>
          </section>

          {/* Project Health & Progress Matrix */}
          <section className="space-y-3 break-inside-avoid">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              3. Project Health &amp; Progress Matrix ({summary.sortedProjects.length} Projects)
            </h2>
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <table className="w-full text-left text-[11px] border-collapse">
                <thead className="bg-slate-100 text-slate-700 font-semibold border-b border-slate-300">
                  <tr>
                    <th className="py-2 px-2.5">{terms.codeLabel}</th>
                    <th className="py-2 px-2.5">Project &amp; Location</th>
                    <th className="py-2 px-2 text-right">Actual / Plan</th>
                    <th className="py-2 px-2 text-right">Financial</th>
                    <th className="py-2 px-2 text-center">Health</th>
                    <th className="py-2 px-2.5">Primary 9-Factor Driver</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {summary.sortedProjects.map((p) => {
                    const m = projectMetricsMap[p.id];
                    const badgeClass =
                      m?.healthLevel === 'Healthy'
                        ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                        : m?.healthLevel === 'Attention Required'
                        ? 'text-amber-800 bg-amber-50 border-amber-200'
                        : 'text-red-800 bg-red-50 border-red-200';
                    return (
                      <tr key={p.id} className="break-inside-avoid">
                        <td className="py-2 px-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {p.code}
                        </td>
                        <td className="py-2 px-2.5">
                          <div className="font-semibold text-slate-900">{p.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {p.state}{p.lga ? ` · ${p.lga}` : ''} · {p.status}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          <span className="font-semibold">{m?.physicalProgress ?? 0}%</span>
                          <span className="text-slate-400"> / {m?.plannedProgress ?? 0}%</span>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                          {m?.financialProgress ?? 0}%
                        </td>
                        <td className="py-2 px-2 text-center whitespace-nowrap">
                          <span className={`inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold font-mono ${badgeClass}`}>
                            {m?.healthScore ?? 0}
                          </span>
                        </td>
                        <td className="py-2 px-2.5 text-slate-600 leading-snug">
                          {m?.healthReasons?.slice(0, 2).join('; ') || 'Within healthy tolerances'}
                        </td>
                      </tr>
                    );
                  })}
                  {summary.sortedProjects.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-5 text-center text-slate-500">
                        No projects available in the active workspace.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Critical Issues & High Risks */}
          <section className="space-y-3 break-inside-avoid">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
              4. Priority Escalations ({summary.openIssuesCount} Open Issues)
            </h2>
            {summary.criticalAndHighIssues.length === 0 && summary.highRisks.length === 0 ? (
              <div className="border border-emerald-200 bg-emerald-50 rounded-lg p-3 text-xs text-emerald-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                No critical/high open issues or elevated risks (score ≥ 12) recorded at brief generation time.
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-700 border-b border-slate-200">
                    Critical &amp; High Issues
                  </div>
                  <div className="divide-y divide-slate-100 text-[11px]">
                    {summary.criticalAndHighIssues.length === 0 ? (
                      <div className="p-3 text-slate-500">None currently open.</div>
                    ) : (
                      summary.criticalAndHighIssues.map((issue) => (
                        <div key={issue.id} className="p-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold text-slate-700">
                              {projects.find((p) => p.id === issue.projectId)?.code || 'PRJ'}
                            </span>
                            <span
                              className={`text-[10px] font-bold ${
                                issue.priority === 'Critical' ? 'text-red-700' : 'text-amber-700'
                              }`}
                            >
                              {issue.priority}
                            </span>
                          </div>
                          <div className="text-slate-800 leading-snug line-clamp-2">{issue.description}</div>
                          <div className="text-[10px] text-slate-500">
                            Owner: {issue.ownerName || 'Unassigned'} · Due {issue.dueDate || 'TBD'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg overflow-hidden">
                  <div className="bg-slate-100 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-700 border-b border-slate-200">
                    High-Exposure Risks (Score ≥ 12)
                  </div>
                  <div className="divide-y divide-slate-100 text-[11px]">
                    {summary.highRisks.length === 0 ? (
                      <div className="p-3 text-slate-500">No high-exposure risks open.</div>
                    ) : (
                      summary.highRisks.map((risk) => (
                        <div key={risk.id} className="p-2.5 space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[10px] font-bold text-slate-700">
                              {projects.find((p) => p.id === risk.projectId)?.code || 'PRJ'}
                            </span>
                            <span className="text-[10px] font-bold font-mono text-red-700">
                              Score {risk.score}
                            </span>
                          </div>
                          <div className="text-slate-800 leading-snug line-clamp-2">{risk.description}</div>
                          <div className="text-[10px] text-slate-500">
                            Owner: {risk.ownerName || 'Unassigned'} · Due {risk.dueDate || 'TBD'}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Sign-Off Footer */}
          <footer className="pt-5 border-t border-slate-300 break-inside-avoid space-y-5">
            <div className="grid sm:grid-cols-2 gap-8 pt-2">
              <div className="space-y-6">
                <div className="border-b border-slate-400 h-8" />
                <div className="text-[11px] text-slate-600 -mt-5">
                  <div className="font-semibold text-slate-900">Contractor&rsquo;s Representative</div>
                  <div>Name, Signature &amp; Date</div>
                </div>
              </div>
              <div className="space-y-6">
                <div className="border-b border-slate-400 h-8" />
                <div className="text-[11px] text-slate-600 -mt-5">
                  <div className="font-semibold text-slate-900">Supervising Consultant / Resident Engineer</div>
                  <div>Name, Signature &amp; Date</div>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400 pt-2 border-t border-slate-100">
              <span>Generated directly from live NG3GRIDX workspace records · Ref {briefRef}</span>
              <span>Confidential — For Project Oversight &amp; Contract Administration</span>
            </div>
          </footer>
        </article>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}

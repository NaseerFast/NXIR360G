import React, { useEffect, useMemo, useState } from 'react';
import { CalendarRange, Check, Copy, Sparkles, TrendingUp, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeProjectMetrics, formatNaira } from '../utils/calculations';
import { EmptyState, KpiCard, PageHeader, StatusTag } from './ui/Primitives';

export function ProjectRiskForecastView() {
  const {
    projects,
    activities,
    sites,
    fieldReports,
    issues,
    risks,
    inspections,
    safetyIncidents,
    payments,
    variations,
    settings,
    selectedProjectId: contextProjectId,
    firebaseUser,
    authProvider,
    isOnline,
    notify,
    navigate,
  } = useApp();

  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    contextProjectId && projects.some((p) => p.id === contextProjectId)
      ? contextProjectId
      : projects[0]?.id || ''
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!projects.length) return;
    if (contextProjectId && projects.some((p) => p.id === contextProjectId)) {
      setSelectedProjectId(contextProjectId);
      return;
    }
    if (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, contextProjectId, selectedProjectId]);

  useEffect(() => {
    setAiSummary(null);
    setAiError(null);
    setCopied(false);
  }, [selectedProjectId]);

  const portfolioForecasts = useMemo(() => {
    return projects
      .map((p) => {
        const m = computeProjectMetrics(
          p,
          activities,
          sites,
          fieldReports,
          issues,
          risks,
          inspections,
          payments,
          variations,
          settings
        );
        const slipDays = m.variance < 0 ? Math.round(Math.abs(m.variance) * 2.4) : 0;
        const costOverrunGap = Math.max(0, m.financialProgress - m.physicalProgress);
        const burnExposure = Math.round(
          m.adjustedContractValue * ((costOverrunGap + m.openIssuesCount * 0.8) / 100)
        );
        return { project: p, metrics: m, slipDays, burnExposure };
      })
      .sort((a, b) => b.slipDays - a.slipDays || a.metrics.healthScore - b.metrics.healthScore);
  }, [projects, activities, sites, fieldReports, issues, risks, inspections, payments, variations, settings]);

  const currentProject = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const activeProjectId = currentProject?.id || '';
  const selectedRow = portfolioForecasts.find((r) => r.project.id === activeProjectId) || portfolioForecasts[0];
  const metrics = selectedRow?.metrics ?? null;

  const isLagging = Boolean(metrics && metrics.variance < 0);
  const estimatedSlipDays = selectedRow?.slipDays ?? 0;
  const burnRateExposure = selectedRow?.burnExposure ?? 0;

  const handleGenerateAiBrief = async () => {
    if (!currentProject || !metrics) return;
    setAiError(null);
    if (!isOnline || authProvider !== 'firebase' || !firebaseUser) {
      setAiError('Sign in with a verified Firebase account while online to generate a server-side Gemini executive brief.');
      return;
    }
    setAiLoading(true);
    try {
      const token = await firebaseUser.getIdToken();
      const projRisks = risks
        .filter((r) => r.projectId === currentProject.id && r.status !== 'Closed')
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((r) => ({ category: r.category, score: r.score, mitigation: r.mitigation }));
      const projCriticalIssues = issues
        .filter((i) => i.projectId === currentProject.id && i.status !== 'Closed')
        .slice(0, 6)
        .map((i) => ({ priority: i.priority, description: i.description, status: i.status }));
      const openSafetyIncidents = safetyIncidents.filter(
        (inc) => inc.projectId === currentProject.id && inc.status !== 'Resolved'
      ).length;

      const resp = await fetch('/api/ai/risk-brief', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectName: currentProject.name,
          healthScore: metrics.healthScore,
          healthLevel: metrics.healthLevel,
          scheduleStatus: metrics.scheduleStatus,
          physicalProgress: metrics.physicalProgress,
          plannedProgress: metrics.plannedProgress,
          variance: metrics.variance,
          highRisks: projRisks,
          criticalIssues: projCriticalIssues,
          overdueInspections: metrics.overdueIssuesCount,
          openSafetyIncidents,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as { summary?: string; error?: string };
      if (!resp.ok || !data.summary) {
        throw new Error(data.error || `AI request failed (${resp.status})`);
      }
      setAiSummary(data.summary);
      notify('success', 'Executive risk brief generated.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate risk brief';
      setAiError(msg);
    } finally {
      setAiLoading(false);
    }
  };

  if (!projects.length) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Schedule & Risk Forecast Analytics"
          subtitle="Predictive forecasting analyzing lagging milestones, open issues, and burn alignment."
        />
        <EmptyState
          title="No projects available"
          description="Create or load project records to view schedule slippage and risk exposure analytics."
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Schedule & Risk Forecast Analytics"
        subtitle="Deterministic variance forecasting across lagging milestones, reporting discipline, and open issues to estimate completion slippage and financial exposure."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={activeProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-9 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg cursor-pointer max-w-[260px]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
            {currentProject && (
              <button
                type="button"
                onClick={() => navigate('gantt', { projectId: currentProject.id })}
                className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <CalendarRange className="w-3.5 h-3.5" />
                View Gantt
              </button>
            )}
          </div>
        }
      />

      {metrics && currentProject && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            label="Health Score"
            value={`${metrics.healthScore} / 100`}
            subtext={metrics.healthLevel}
            tone={metrics.healthScore >= 75 ? 'emerald' : metrics.healthScore >= 50 ? 'amber' : 'red'}
          />
          <KpiCard
            label="Predicted Completion Slip"
            value={estimatedSlipDays > 0 ? `+${estimatedSlipDays} Days` : '0 Days'}
            subtext={isLagging ? 'Forecasted delay variance' : 'On or ahead of baseline'}
            tone={estimatedSlipDays > 15 ? 'red' : estimatedSlipDays > 0 ? 'amber' : 'emerald'}
          />
          <KpiCard
            label="Financial Burn Exposure"
            value={formatNaira(burnRateExposure, true)}
            subtext="Estimated cost/issue exposure"
            tone={burnRateExposure > 0 ? 'amber' : 'emerald'}
          />
          <KpiCard
            label="Critical Risk Factors"
            value={metrics.criticalIssuesCount + metrics.overdueIssuesCount}
            subtext="Critical or overdue items"
            tone={metrics.criticalIssuesCount + metrics.overdueIssuesCount > 0 ? 'red' : 'emerald'}
          />
        </div>
      )}

      {/* Forecast Outlook Card */}
      <div className="bg-slate-900 border border-slate-800 text-white rounded-xl p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 text-amber-400 font-display font-bold text-sm">
            <TrendingUp className="w-4 h-4" />
            Schedule & Delivery Risk Outlook
          </div>
          <div className="flex items-center gap-3 flex-wrap">
            {currentProject && (
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleGenerateAiBrief()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-900 bg-amber-400 hover:bg-amber-300 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {aiLoading ? 'Synthesizing Brief...' : 'Generate Gemini Executive Risk Brief'}
              </button>
            )}
            {currentProject && (
              <button
                type="button"
                onClick={() => navigate('project-details', { projectId: currentProject.id })}
                className="text-xs font-medium text-slate-300 hover:text-white underline cursor-pointer"
              >
                Open Project Dossier
              </button>
            )}
          </div>
        </div>

        <div className="space-y-2 text-xs text-slate-300 leading-relaxed tabular-nums">
          <p>
            Based on work package progression, approved variations, and site reporting discipline across{' '}
            <span className="text-white font-semibold">{currentProject?.name}</span>:
          </p>
          <ul className="list-disc list-inside space-y-1 text-slate-200">
            <li>
              Physical progress is{' '}
              <span className="font-mono font-bold text-amber-400">
                {metrics && metrics.variance >= 0 ? `+${metrics.variance}%` : `${metrics?.variance ?? 0}%`}
              </span>{' '}
              relative to planned baseline ({metrics?.physicalProgress ?? 0}% actual vs{' '}
              {metrics?.plannedProgress ?? 0}% planned).
            </li>
            <li>{metrics?.healthReasons[0] || 'Schedule is within allowable tolerance limits.'}</li>
            <li>
              Recommended action:{' '}
              {estimatedSlipDays > 0
                ? 'Reallocate subcontractor crews to lagging critical-path activities and expedite consultant sign-offs.'
                : 'Maintain current reporting cadence and verify upcoming inspection milestones.'}
            </li>
          </ul>
        </div>

        {aiError && (
          <div className="rounded-lg bg-amber-950/60 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200">
            {aiError}
          </div>
        )}

        {aiSummary && (
          <div className="rounded-lg bg-slate-800/80 border border-slate-700 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                Executive Recovery Brief
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(aiSummary);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 2000);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-slate-200 bg-slate-700 hover:bg-slate-600 rounded cursor-pointer"
                >
                  {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => setAiSummary(null)}
                  className="p-1 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Dismiss executive risk brief"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="text-xs text-slate-100 whitespace-pre-wrap leading-relaxed">
              {aiSummary}
            </div>
          </div>
        )}
      </div>

      {metrics && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Weighted Performance Factors</h3>
          <div className="space-y-3">
            {metrics.factorBreakdown.map((f) => (
              <div key={f.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{f.label}</span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {f.score}/100 (Wt {f.weight})
                  </span>
                </div>
                <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      f.score >= 75 ? 'bg-emerald-700' : f.score >= 50 ? 'bg-amber-600' : 'bg-red-600'
                    }`}
                    style={{ width: `${f.score}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-500">{f.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Portfolio Comparative Slippage & Exposure Matrix */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Portfolio Slippage & Exposure Ranking</h3>
            <p className="text-xs text-slate-500">Click any project row to inspect its detailed forecast factors.</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-semibold">Project</th>
                <th className="py-2.5 px-4 font-semibold">Status</th>
                <th className="py-2.5 px-4 font-semibold text-right">Health</th>
                <th className="py-2.5 px-4 font-semibold text-right">Variance</th>
                <th className="py-2.5 px-4 font-semibold text-right">Est. Slip</th>
                <th className="py-2.5 px-4 font-semibold text-right">Burn Exposure</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {portfolioForecasts.map((row) => {
                const isSelected = row.project.id === activeProjectId;
                return (
                  <tr
                    key={row.project.id}
                    onClick={() => setSelectedProjectId(row.project.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{row.project.code}</div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[260px]">{row.project.name}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusTag label={row.project.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-slate-900">
                      {row.metrics.healthScore}/100
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold ${
                        row.metrics.variance < 0 ? 'text-amber-700' : 'text-emerald-800'
                      }`}
                    >
                      {row.metrics.variance >= 0 ? `+${row.metrics.variance}%` : `${row.metrics.variance}%`}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono font-semibold ${
                        row.slipDays > 15 ? 'text-red-700' : row.slipDays > 0 ? 'text-amber-700' : 'text-emerald-800'
                      }`}
                    >
                      {row.slipDays > 0 ? `+${row.slipDays}d` : '0d'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-800">
                      {formatNaira(row.burnExposure, true)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

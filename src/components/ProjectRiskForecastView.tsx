import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeProjectMetrics, formatNaira } from '../utils/calculations';
import { EmptyState, KpiCard, PageHeader } from './ui/Primitives';

export function ProjectRiskForecastView() {
  const {
    projects,
    activities,
    sites,
    fieldReports,
    issues,
    risks,
    inspections,
    payments,
    variations,
    settings,
  } = useApp();

  const [selectedProjectId, setSelectedProjectId] = useState<string>(projects[0]?.id || '');

  useEffect(() => {
    if (!projects.length) return;
    if (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  const currentProject = projects.find((p) => p.id === selectedProjectId) || projects[0];
  const activeProjectId = currentProject?.id || '';

  const metrics = currentProject
    ? computeProjectMetrics(
        currentProject,
        activities,
        sites,
        fieldReports,
        issues,
        risks,
        inspections,
        payments,
        variations,
        settings
      )
    : null;

  const isLagging = Boolean(metrics && metrics.variance < 0);
  const estimatedSlipDays =
    metrics && metrics.variance < 0 ? Math.round(Math.abs(metrics.variance) * 2.4) : 0;

  const costOverrunGap = metrics
    ? Math.max(0, metrics.financialProgress - metrics.physicalProgress)
    : 0;
  const burnRateExposure = metrics
    ? Math.round(metrics.adjustedContractValue * ((costOverrunGap + metrics.openIssuesCount * 0.8) / 100))
    : 0;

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
        subtitle="Predictive forecasting analyzing lagging milestones, reporting discipline, and open issues to estimate completion slippage and cost exposure."
        actions={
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

      {/* Predictive Intelligence Summary Card */}
      <div className="bg-gradient-to-br from-slate-900 to-slate-950 text-white rounded-2xl p-6 shadow-md space-y-4">
        <div className="flex items-center gap-2.5 text-amber-400 font-display font-bold text-sm">
          <Sparkles className="w-4 h-4" />
          Schedule & Delivery Risk Outlook
        </div>

        <div className="space-y-2 text-xs text-slate-300 leading-relaxed">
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
      </div>

      {metrics && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Weighted Performance Factors</h3>
          <div className="space-y-3">
            {metrics.factorBreakdown.map((f) => (
              <div key={f.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800">{f.label}</span>
                  <span className="font-mono font-semibold text-slate-900">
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
                <div className="text-[10px] text-slate-500">{f.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

import type {
  Activity,
  FieldReport,
  HealthLevel,
  Inspection,
  Issue,
  PaymentCertificate,
  Project,
  ProjectMetrics,
  Risk,
  Site,
  SystemSettings,
  Variation,
} from '../types';

export const DEFAULT_SETTINGS: SystemSettings = {
  healthyMin: 75,
  attentionMin: 50,
  weights: {
    schedule: 20,
    physicalProgress: 20,
    financialProgress: 10,
    reportingDiscipline: 12,
    openIssues: 12,
    quality: 8,
    safety: 6,
    overdueInspections: 6,
    riskAge: 6,
  },
  demoSeeded: false,
  sessionTimeoutMinutes: 30,
  sessionWarningSeconds: 120,
  enforceProjectAssignment: false,
  updatedBy: 'System Default',
  updatedAt: new Date().toISOString(),
};

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function daysBetween(dateStr?: string): number {
  if (!dateStr) return 99;
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return 99;
  const diff = Date.now() - dt.getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

export function isDatePast(dateStr?: string): boolean {
  if (!dateStr) return false;
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return dt.getTime() < today.getTime();
}

export function computeProjectMetrics(
  project: Project,
  activities: Activity[],
  sites: Site[],
  reports: FieldReport[],
  issues: Issue[],
  risks: Risk[],
  inspections: Inspection[],
  payments: PaymentCertificate[],
  variations: Variation[],
  settings: SystemSettings = DEFAULT_SETTINGS
): ProjectMetrics {
  const projActivities = activities.filter((a) => a.projectId === project.id);
  const projSites = sites.filter((s) => s.projectId === project.id);
  const projReports = reports.filter((r) => r.projectId === project.id);
  const projIssues = issues.filter((i) => i.projectId === project.id);
  const projRisks = risks.filter((r) => r.projectId === project.id);
  const projInspections = inspections.filter((i) => i.projectId === project.id);
  const projPayments = payments.filter((p) => p.projectId === project.id);
  const projVariations = variations.filter((v) => v.projectId === project.id);

  const totalWeight = projActivities.reduce((sum, a) => sum + Number(a.weight || 0), 0);
  const physicalProgress =
    totalWeight > 0
      ? Number(
          (
            projActivities.reduce((sum, a) => sum + a.weight * a.actualProgress, 0) /
            totalWeight
          ).toFixed(1)
        )
      : project.status === 'Completed'
      ? 100
      : 0;
  const plannedProgress =
    totalWeight > 0
      ? Number(
          (
            projActivities.reduce((sum, a) => sum + a.weight * a.plannedProgress, 0) /
            totalWeight
          ).toFixed(1)
        )
      : project.status === 'Completed'
      ? 100
      : 0;

  const variance = Number((physicalProgress - plannedProgress).toFixed(1));

  const approvedVariations = projVariations
    .filter((v) => v.approvalStatus === 'Approved')
    .reduce((sum, v) => sum + Number(v.amount || 0), 0);
  const adjustedContractValue = Math.max(0, Number(project.contractValue || 0) + approvedVariations);

  const certifiedPaid = projPayments
    .filter((p) => p.approvalStatus === 'Approved' || p.paymentStatus === 'Paid' || p.paymentStatus === 'Partially Paid')
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const financialProgress =
    adjustedContractValue > 0
      ? Number(clamp((certifiedPaid / adjustedContractValue) * 100, 0, 100).toFixed(1))
      : 0;

  let scheduleStatus: ProjectMetrics['scheduleStatus'] = 'On Track';
  if (project.status === 'Completed' || variance >= 3) scheduleStatus = variance >= 3 ? 'Ahead' : 'On Track';
  else if (variance < -15 || project.status === 'Delayed') scheduleStatus = 'Critical Delay';
  else if (variance < -5 || project.status === 'At Risk') scheduleStatus = 'Behind';

  const openIssues = projIssues.filter((i) => i.status !== 'Resolved' && i.status !== 'Closed');
  const criticalIssues = openIssues.filter((i) => i.priority === 'Critical');
  const overdueIssues = openIssues.filter(
    (i) => i.status === 'Overdue' || isDatePast(i.dueDate)
  );

  const openInspections = projInspections.filter(
    (i) => i.status !== 'Passed' && i.status !== 'Closed'
  );
  const overdueInspections = openInspections.filter(
    (i) => i.status === 'Overdue' || isDatePast(i.dueDate)
  );

  const activeRisks = projRisks.filter((r) => r.status !== 'Resolved' && r.status !== 'Closed');
  const overdueRisks = activeRisks.filter(
    (r) => r.status === 'Overdue' || isDatePast(r.dueDate)
  );

  const awaitingReviewCount = projReports.filter(
    (r) => r.submissionStatus === 'Submitted' || r.submissionStatus === 'Under review'
  ).length;

  // Last update date
  const candidateDates = [
    ...projReports
      .filter((r) => r.submissionStatus !== 'Draft')
      .map((r) => r.reportDate),
    ...projSites.map((s) => s.lastReportDate).filter(Boolean),
  ]
    .filter(Boolean)
    .sort((a, b) => (a > b ? -1 : 1));
  const lastUpdateDate = candidateDates[0] || '';
  const daysSinceLastUpdate = project.status === 'Completed' ? 0 : daysBetween(lastUpdateDate);

  // Factor scores (0..100 each)
  const scheduleScore = project.status === 'Completed' ? 100 : clamp(100 + variance * 3.2, 10, 100);
  const physicalScore =
    plannedProgress > 0
      ? clamp((physicalProgress / plannedProgress) * 100, 15, 100)
      : project.status === 'Completed'
      ? 100
      : 75;
  const finGap = Math.abs(physicalProgress - financialProgress);
  const financialScore = clamp(100 - Math.max(0, finGap - 10) * 2.2, 25, 100);
  const reportingScore =
    project.status === 'Completed'
      ? 100
      : daysSinceLastUpdate <= 2
      ? 98
      : daysSinceLastUpdate <= 5
      ? 80
      : daysSinceLastUpdate <= 10
      ? 55
      : 28;
  const openIssuesScore = clamp(100 - openIssues.length * 10 - criticalIssues.length * 18 - overdueIssues.length * 12, 10, 100);

  const rejectedReports = projReports.filter((r) => r.submissionStatus === 'Rejected' || r.submissionStatus === 'Requires clarification').length;
  const failedInspections = projInspections.filter((i) => i.status === 'Overdue' || i.status === 'Open').length;
  const qualityScore = clamp(100 - rejectedReports * 16 - failedInspections * 10, 20, 100);

  const safetyMentions = projReports.filter(
    (r) =>
      r.safetyObservations &&
      /hazard|incident|unsafe|injury|missing ppe|no harness|collapse/i.test(r.safetyObservations)
  ).length;
  const safetyScore = clamp(100 - safetyMentions * 22, 25, 100);
  const overdueInspScore = clamp(100 - overdueInspections.length * 28, 15, 100);
  const riskAgeScore = clamp(
    100 - overdueRisks.length * 24 - activeRisks.filter((r) => r.score >= 15).length * 14,
    15,
    100
  );

  const w = settings.weights || DEFAULT_SETTINGS.weights;
  const factorList = [
    {
      label: 'Schedule Performance',
      score: Math.round(scheduleScore),
      weight: w.schedule,
      detail: `${variance >= 0 ? '+' : ''}${variance}% vs planned`,
    },
    {
      label: 'Physical Progress',
      score: Math.round(physicalScore),
      weight: w.physicalProgress,
      detail: `${physicalProgress}% actual / ${plannedProgress}% planned`,
    },
    {
      label: 'Financial Alignment',
      score: Math.round(financialScore),
      weight: w.financialProgress,
      detail: `${financialProgress}% certified`,
    },
    {
      label: 'Reporting Discipline',
      score: Math.round(reportingScore),
      weight: w.reportingDiscipline,
      detail:
        project.status === 'Completed'
          ? 'Completed project'
          : lastUpdateDate
          ? `${daysSinceLastUpdate}d since last report`
          : 'No site report submitted',
    },
    {
      label: 'Open & Critical Issues',
      score: Math.round(openIssuesScore),
      weight: w.openIssues,
      detail: `${openIssues.length} open (${criticalIssues.length} critical)`,
    },
    {
      label: 'Quality Verification',
      score: Math.round(qualityScore),
      weight: w.quality,
      detail: `${rejectedReports} flagged reports`,
    },
    {
      label: 'Safety Observations',
      score: Math.round(safetyScore),
      weight: w.safety,
      detail: `${safetyMentions} safety alerts`,
    },
    {
      label: 'Inspection Timeliness',
      score: Math.round(overdueInspScore),
      weight: w.overdueInspections,
      detail: `${overdueInspections.length} overdue inspections`,
    },
    {
      label: 'Unresolved Risk Age',
      score: Math.round(riskAgeScore),
      weight: w.riskAge,
      detail: `${overdueRisks.length} overdue risks`,
    },
  ];

  const totalFactorWeight = factorList.reduce((s, f) => s + f.weight, 0) || 1;
  const healthScore = Math.round(
    clamp(
      factorList.reduce((s, f) => s + f.score * f.weight, 0) / totalFactorWeight,
      0,
      100
    )
  );

  let healthLevel: HealthLevel = 'Healthy';
  if (healthScore < settings.attentionMin) healthLevel = 'Intervention Required';
  else if (healthScore < settings.healthyMin) healthLevel = 'Attention Required';

  let riskLevel: ProjectMetrics['riskLevel'] = 'Low';
  if (healthLevel === 'Intervention Required' || criticalIssues.length >= 2) riskLevel = 'Critical';
  else if (healthLevel === 'Attention Required' || variance < -10 || criticalIssues.length === 1)
    riskLevel = 'High';
  else if (activeRisks.some((r) => r.score >= 12) || openIssues.length >= 2) riskLevel = 'Medium';

  const healthReasons: string[] = [];
  if (variance < -10) healthReasons.push(`Physical progress trails plan by ${Math.abs(variance)}%`);
  else if (variance < -4) healthReasons.push(`Minor schedule lag (${variance}%) against baseline`);
  if (criticalIssues.length > 0)
    healthReasons.push(`${criticalIssues.length} critical open issue${criticalIssues.length > 1 ? 's' : ''}`);
  if (overdueIssues.length > 0)
    healthReasons.push(`${overdueIssues.length} overdue corrective action${overdueIssues.length > 1 ? 's' : ''}`);
  if (project.status !== 'Completed' && daysSinceLastUpdate > 5)
    healthReasons.push(`No site report submitted for ${daysSinceLastUpdate} days`);
  if (overdueInspections.length > 0)
    healthReasons.push(`${overdueInspections.length} overdue inspection${overdueInspections.length > 1 ? 's' : ''}`);
  if (overdueRisks.length > 0)
    healthReasons.push(`${overdueRisks.length} overdue unresolved risk${overdueRisks.length > 1 ? 's' : ''}`);
  if (rejectedReports > 0)
    healthReasons.push(`${rejectedReports} report${rejectedReports > 1 ? 's' : ''} rejected or needing clarification`);
  if (safetyMentions > 0)
    healthReasons.push(`${safetyMentions} safety hazard observation${safetyMentions > 1 ? 's' : ''}`);
  if (healthReasons.length === 0) {
    healthReasons.push(
      project.status === 'Completed'
        ? 'All milestones completed and verified'
        : 'Schedule, evidence verification, and reporting discipline are within target'
    );
  }

  return {
    physicalProgress,
    plannedProgress,
    variance,
    financialProgress,
    totalWeight,
    approvedVariations,
    adjustedContractValue,
    certifiedPaid,
    scheduleStatus,
    healthScore,
    healthLevel,
    riskLevel,
    healthReasons,
    factorBreakdown: factorList,
    openIssuesCount: openIssues.length,
    criticalIssuesCount: criticalIssues.length,
    overdueIssuesCount: overdueIssues.length,
    overdueInspectionsCount: overdueInspections.length,
    activeRisksCount: activeRisks.length,
    awaitingReviewCount,
    lastUpdateDate,
    daysSinceLastUpdate,
  };
}

export function formatNaira(amount: number, compact = false): string {
  if (!Number.isFinite(amount)) return '₦0';
  if (compact) {
    if (Math.abs(amount) >= 1_000_000_000) return `₦${(amount / 1_000_000_000).toFixed(2)}B`;
    if (Math.abs(amount) >= 1_000_000) return `₦${(amount / 1_000_000).toFixed(1)}M`;
    if (Math.abs(amount) >= 1_000) return `₦${(amount / 1_000).toFixed(0)}K`;
  }
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const escape = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

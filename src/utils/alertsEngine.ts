import type {
  ComplianceDocument,
  FieldReport,
  Inspection,
  Issue,
  Tender,
} from '../types';
import type {
  RfiRecord,
  SnagRecord,
  SubmittalRecord,
} from '../services/enterpriseRegistersStore';

export type AutomatedAlertCategory =
  | 'overdue_review'
  | 'compliance_expiring'
  | 'bid_deadline'
  | 'critical_issue'
  | 'overdue_inspection'
  | 'overdue_rfi'
  | 'critical_snag';

export type AutomatedAlertSeverity = 'critical' | 'warning' | 'info';

export interface AutomatedAlertItem {
  id: string;
  category: AutomatedAlertCategory;
  severity: AutomatedAlertSeverity;
  title: string;
  detail: string;
  dueLabel: string;
}

function daysBetweenFromToday(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  parsed.setHours(0, 0, 0, 0);
  return Math.round((parsed.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function generateAutomatedAlerts(input: {
  fieldReports: FieldReport[];
  complianceDocs: ComplianceDocument[];
  tenders: Tender[];
  issues: Issue[];
  inspections: Inspection[];
  rfis?: RfiRecord[];
  submittals?: SubmittalRecord[];
  snags?: SnagRecord[];
}): AutomatedAlertItem[] {
  const alerts: AutomatedAlertItem[] = [];

  // 1. Overdue field report reviews (> 3 days in Submitted / Under review)
  for (const r of input.fieldReports) {
    if (r.submissionStatus !== 'Submitted' && r.submissionStatus !== 'Under review') continue;
    const days = daysBetweenFromToday(r.submittedAt || r.reportDate);
    if (days !== null && days <= -3) {
      alerts.push({
        id: `rev-${r.id}`,
        category: 'overdue_review',
        severity: days <= -7 ? 'critical' : 'warning',
        title: `Overdue report review: ${r.siteName || r.projectName}`,
        detail: `Submitted by ${r.reporterName} on ${r.reportDate}.`,
        dueLabel: `${Math.abs(days)}d pending`,
      });
    }
  }

  // 2. Expiring or expired compliance certificates (TCC, Pension, Insurance, NSITF)
  for (const doc of input.complianceDocs) {
    const days = daysBetweenFromToday(doc.expiryDate);
    if (doc.status === 'Expired' || (days !== null && days < 0)) {
      alerts.push({
        id: `cmp-${doc.id}`,
        category: 'compliance_expiring',
        severity: 'critical',
        title: `Expired ${doc.docType}: ${doc.contractorName}`,
        detail: `Ref ${doc.referenceNo} expired on ${doc.expiryDate}. Bid eligibility impacted.`,
        dueLabel: days !== null ? `${Math.abs(days)}d overdue` : 'Expired',
      });
    } else if (doc.status === 'Expiring Soon' || (days !== null && days <= 30)) {
      alerts.push({
        id: `cmp-${doc.id}`,
        category: 'compliance_expiring',
        severity: 'warning',
        title: `Expiring ${doc.docType}: ${doc.contractorName}`,
        detail: `Ref ${doc.referenceNo} expires on ${doc.expiryDate}.`,
        dueLabel: days !== null ? `${days}d left` : 'Soon',
      });
    }
  }

  // 3. Approaching tender closing deadlines (within 7 days)
  for (const t of input.tenders) {
    if (t.status !== 'Open for Bids') continue;
    const days = daysBetweenFromToday(t.closingDate);
    if (days !== null && days <= 7) {
      alerts.push({
        id: `tnd-${t.id}`,
        category: 'bid_deadline',
        severity: days <= 2 ? 'critical' : 'warning',
        title: `Bid deadline: ${t.referenceCode} — ${t.title}`,
        detail: `Closes ${t.closingDate} (${t.clientMda}).`,
        dueLabel: days < 0 ? `${Math.abs(days)}d past close` : days === 0 ? 'Closes today' : `${days}d left`,
      });
    }
  }

  // 4. Critical open issues
  for (const iss of input.issues) {
    if (iss.status === 'Resolved' || iss.status === 'Closed') continue;
    const days = daysBetweenFromToday(iss.dueDate);
    if (iss.priority === 'Critical' || (days !== null && days < 0)) {
      alerts.push({
        id: `iss-${iss.id}`,
        category: 'critical_issue',
        severity: iss.priority === 'Critical' ? 'critical' : 'warning',
        title: `${iss.priority} issue: ${iss.description.slice(0, 72)}`,
        detail: `Owner: ${iss.ownerName || 'Unassigned'} · Status: ${iss.status}.`,
        dueLabel: days !== null && days < 0 ? `${Math.abs(days)}d overdue` : `Due ${iss.dueDate || 'TBD'}`,
      });
    }
  }

  // 5. Overdue inspections
  for (const ins of input.inspections) {
    if (ins.status === 'Passed' || ins.status === 'Closed') continue;
    const days = daysBetweenFromToday(ins.dueDate);
    if (ins.status === 'Overdue' || (days !== null && days < 0)) {
      alerts.push({
        id: `ins-${ins.id}`,
        category: 'overdue_inspection',
        severity: 'warning',
        title: `Overdue inspection: ${ins.findings.slice(0, 64)}`,
        detail: `Assigned to ${ins.responsiblePerson || ins.inspectorName}.`,
        dueLabel: days !== null && days < 0 ? `${Math.abs(days)}d overdue` : 'Overdue',
      });
    }
  }

  // 6. Overdue RFIs & Submittals
  for (const rfi of input.rfis || []) {
    if (rfi.status === 'Answered' || rfi.status === 'Closed') continue;
    const days = daysBetweenFromToday(rfi.dueDate);
    if (rfi.priority === 'Critical' || (days !== null && days <= 1)) {
      alerts.push({
        id: `rfi-${rfi.id}`,
        category: 'overdue_rfi',
        severity: days !== null && days < 0 ? 'critical' : 'warning',
        title: `${rfi.number}: ${rfi.subject}`,
        detail: `Ball in court: ${rfi.ballInCourt} · ${rfi.discipline}.`,
        dueLabel: days !== null && days < 0 ? `${Math.abs(days)}d overdue` : `Due ${rfi.dueDate}`,
      });
    }
  }

  // 7. Critical open snags
  for (const snag of input.snags || []) {
    if (snag.status === 'Closed') continue;
    const days = daysBetweenFromToday(snag.dueDate);
    if (snag.severity === 'Critical' || (days !== null && days < 0)) {
      alerts.push({
        id: `sng-${snag.id}`,
        category: 'critical_snag',
        severity: snag.severity === 'Critical' ? 'critical' : 'warning',
        title: `${snag.number} (${snag.severity}): ${snag.location}`,
        detail: `${snag.description.slice(0, 80)} · ${snag.contractor}`,
        dueLabel: days !== null && days < 0 ? `${Math.abs(days)}d overdue` : `Due ${snag.dueDate}`,
      });
    }
  }

  const order: Record<AutomatedAlertSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 40);
}

export function formatAlertsWhatsAppText(
  orgName: string,
  alerts: AutomatedAlertItem[]
): string {
  const lines = [
    `*NG3GRIDX Action Digest — ${orgName}*`,
    `${alerts.length} item${alerts.length === 1 ? '' : 's'} require attention (${new Date().toISOString().slice(0, 10)}):`,
    '',
  ];
  alerts.slice(0, 12).forEach((a, i) => {
    const tag = a.severity === 'critical' ? '[CRITICAL]' : '[ACTION]';
    lines.push(`${i + 1}. ${tag} ${a.title} (${a.dueLabel})`);
  });
  if (alerts.length > 12) {
    lines.push(`...and ${alerts.length - 12} more in NG3GRIDX Alerts Center.`);
  }
  return lines.join('\n');
}

export function buildWhatsAppUrl(message: string, rawPhone?: string): string {
  const cleanPhone = (rawPhone || '').replace(/[^0-9]/g, '');
  const encoded = encodeURIComponent(message);
  return cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

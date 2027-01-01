import React, { useEffect, useMemo, useState } from 'react';
import { Plus, Download, Printer, Save, Search, MapPin, ShieldCheck, Check, Minus, FileText, Timer, Users, QrCode } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { DatabaseBridgeSettings } from './DatabaseBridgeSettings';
import { PortfolioPdfBrief } from './PortfolioPdfBrief';
import { DemoAccessManagementPanel } from './DemoAccessManagementPanel';
import { QrCertificateModal, type QrCertificatePayload } from './QrCertificateModal';
import { getCustomPmtilesUrl, setCustomPmtilesUrl } from '../config/mapConfig';
import {
  ALL_ROLES,
  PERMISSION_LIST,
  SESSION_TIMEOUT_OPTIONS,
  SESSION_WARNING_OPTIONS,
  roleHasPermission,
} from '../config/permissions';
import type {
  AccountStatus,
  PaymentApprovalStatus,
  PaymentStatus,
  UserRole,
  VariationApprovalStatus,
} from '../types';
import { computeProjectMetrics, DEFAULT_SETTINGS, exportToCsv, formatNaira } from '../utils/calculations';
import { KpiCard, Modal, PageHeader, StatusTag } from './ui/Primitives';

export function PaymentCertificatesView() {
  const { projects, payments, canManageFinance, createPayment, updatePayment } = useApp();
  const { terms, activeTenant } = useTenant();
  const [showNew, setShowNew] = useState(false);
  const [certPayload, setCertPayload] = useState<QrCertificatePayload | null>(null);
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [approvalFilter, setApprovalFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [form, setForm] = useState({
    projectId: projects[0]?.id || '',
    certificateNumber: '',
    amount: '',
    submissionDate: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((pc) => {
      if (projectFilter && pc.projectId !== projectFilter) return false;
      if (approvalFilter && pc.approvalStatus !== approvalFilter) return false;
      if (paymentFilter && pc.paymentStatus !== paymentFilter) return false;
      if (q) {
        const proj = projects.find((p) => p.id === pc.projectId);
        const hay = `${pc.certificateNumber} ${proj?.code || ''} ${proj?.name || ''} ${pc.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [payments, search, projectFilter, approvalFilter, paymentFilter, projects]);

  const hasFilters = Boolean(search.trim() || projectFilter || approvalFilter || paymentFilter);
  const totalCertified = filteredPayments.reduce((s, p) => s + p.amount, 0);
  const totalPaid = filteredPayments
    .filter((p) => p.paymentStatus === 'Paid' || p.paymentStatus === 'Partially Paid')
    .reduce((s, p) => s + p.amount, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={terms.paymentTitle}
        subtitle={terms.paymentSubtitle}
        actions={
          canManageFinance ? (
            <button
              type="button"
              onClick={() => setShowNew(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add {terms.paymentShort}
            </button>
          ) : undefined
        }
      />

      <div className="grid sm:grid-cols-3 gap-3">
        <KpiCard label={hasFilters ? 'Matching Certificates' : 'Total Certificates'} value={filteredPayments.length} />
        <KpiCard label="Total Certified Value" value={formatNaira(totalCertified, true)} />
        <KpiCard label="Paid / Partially Paid" value={formatNaira(totalPaid, true)} tone="emerald" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col lg:flex-row lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search certificate #, project, or notes..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <select
          aria-label="Filter certificates by project"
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
          aria-label="Filter certificates by approval status"
          value={approvalFilter}
          onChange={(e) => setApprovalFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Approvals</option>
          {['Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Filter certificates by payment status"
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Payment States</option>
          {['Unpaid', 'Partially Paid', 'Paid', 'Hold'].map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setProjectFilter('');
              setApprovalFilter('');
              setPaymentFilter('');
            }}
            className="h-9 px-3 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
            <tr>
              <th className="py-3 px-4">{terms.paymentNumberLabel}</th>
              <th className="py-3 px-3">Project</th>
              <th className="py-3 px-3 text-right">Amount</th>
              <th className="py-3 px-3">Submitted</th>
              <th className="py-3 px-3">Approval Status</th>
              <th className="py-3 px-3">Payment Status</th>
              <th className="py-3 px-4 text-right">Certificate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredPayments.map((pc) => {
              const proj = projects.find((p) => p.id === pc.projectId);
              return (
                <tr key={pc.id}>
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900">{pc.certificateNumber}</td>
                  <td className="py-3 px-3">
                    <div className="font-medium text-slate-900">{proj?.code}</div>
                    <div className="text-slate-500 max-w-xs truncate">{pc.notes || proj?.name}</div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">{formatNaira(pc.amount)}</td>
                  <td className="py-3 px-3 font-mono">{pc.submissionDate}</td>
                  <td className="py-3 px-3">
                    {canManageFinance ? (
                      <select
                        value={pc.approvalStatus}
                        onChange={(e) => updatePayment(pc.id, { approvalStatus: e.target.value as PaymentApprovalStatus })}
                        className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                      >
                        {['Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <StatusTag label={pc.approvalStatus} />
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {canManageFinance ? (
                      <select
                        value={pc.paymentStatus}
                        onChange={(e) => updatePayment(pc.id, { paymentStatus: e.target.value as PaymentStatus })}
                        className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                      >
                        {['Unpaid', 'Partially Paid', 'Paid', 'Hold'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <StatusTag label={pc.paymentStatus} />
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setCertPayload({
                          kind: 'ipc',
                          certificate: pc,
                          project: proj,
                          orgName: activeTenant?.name || 'NG3GRIDX',
                        })
                      }
                      className="inline-flex items-center gap-1 h-8 px-2.5 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      QR PDF
                    </button>
                  </td>
                </tr>
              );
            })}
            {filteredPayments.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                  No payment certificates match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={showNew} title={`Add ${terms.paymentTitle}`} onClose={() => setShowNew(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.certificateNumber.trim()) return;
            await createPayment({
              projectId: form.projectId || projects[0]?.id || '',
              certificateNumber: form.certificateNumber.trim().toUpperCase(),
              amount: Number(form.amount || 0),
              submissionDate: form.submissionDate,
              approvalStatus: 'Submitted',
              paymentStatus: 'Unpaid',
              notes: form.notes.trim(),
            });
            setShowNew(false);
            setForm({ ...form, certificateNumber: '', amount: '', notes: '' });
          }}
          className="space-y-3"
        >
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder={terms.paymentPlaceholder} value={form.certificateNumber} onChange={(e) => setForm({ ...form, certificateNumber: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            <input type="number" min={0} required placeholder="Amount (NGN)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <input type="date" value={form.submissionDate} onChange={(e) => setForm({ ...form, submissionDate: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <textarea rows={2} placeholder="Valuation notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Save Certificate</button>
          </div>
        </form>
      </Modal>
      <QrCertificateModal
        open={Boolean(certPayload)}
        payload={certPayload}
        onClose={() => setCertPayload(null)}
      />
    </div>
  );
}

export function VariationsView() {
  const { projects, variations, canManageFinance, createVariation, updateVariation } = useApp();
  const { terms } = useTenant();
  const [showNew, setShowNew] = useState(false);
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [form, setForm] = useState({
    projectId: projects[0]?.id || '',
    referenceNumber: '',
    description: '',
    amount: '',
    variationDate: new Date().toISOString().slice(0, 10),
  });

  const filteredVariations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return variations.filter((v) => {
      if (projectFilter && v.projectId !== projectFilter) return false;
      if (statusFilter && v.approvalStatus !== statusFilter) return false;
      if (q) {
        const proj = projects.find((p) => p.id === v.projectId);
        const hay = `${v.referenceNumber} ${v.description} ${proj?.code || ''} ${proj?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [variations, search, projectFilter, statusFilter, projects]);

  const hasFilters = Boolean(search.trim() || projectFilter || statusFilter);
  const approvedSum = filteredVariations.filter((v) => v.approvalStatus === 'Approved').reduce((s, v) => s + v.amount, 0);
  const pendingSum = filteredVariations.filter((v) => v.approvalStatus === 'Proposed' || v.approvalStatus === 'Under Review').reduce((s, v) => s + v.amount, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={terms.variationTitle}
        subtitle={terms.variationSubtitle}
        actions={
          canManageFinance ? (
            <button
              type="button"
              onClick={() => setShowNew(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Log Variation
            </button>
          ) : undefined
        }
      />

      <div className="grid sm:grid-cols-3 gap-3">
        <KpiCard label={hasFilters ? 'Matching Variations' : 'Total Variations'} value={filteredVariations.length} />
        <KpiCard label="Approved Value" value={formatNaira(approvedSum, true)} tone="emerald" />
        <KpiCard label="Pending Review" value={formatNaira(pendingSum, true)} tone="amber" />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search VO reference, description, or project..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <select
          aria-label="Filter variations by project"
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
          aria-label="Filter variations by approval status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Statuses</option>
          {['Proposed', 'Under Review', 'Approved', 'Rejected'].map((s) => (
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
            <tr>
              <th className="py-3 px-4">Reference / Description</th>
              <th className="py-3 px-3">Project</th>
              <th className="py-3 px-3 text-right">Amount</th>
              <th className="py-3 px-3">Date</th>
              <th className="py-3 px-4">Approval Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredVariations.map((v) => {
              const proj = projects.find((p) => p.id === v.projectId);
              return (
                <tr key={v.id}>
                  <td className="py-3 px-4 max-w-md">
                    <div className="font-mono font-semibold text-slate-900">{v.referenceNumber}</div>
                    <div className="text-slate-600 mt-0.5">{v.description}</div>
                  </td>
                  <td className="py-3 px-3 font-medium">{proj?.code}</td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">{formatNaira(v.amount)}</td>
                  <td className="py-3 px-3 font-mono">{v.variationDate}</td>
                  <td className="py-3 px-4">
                    {canManageFinance ? (
                      <select
                        value={v.approvalStatus}
                        onChange={(e) => updateVariation(v.id, { approvalStatus: e.target.value as VariationApprovalStatus })}
                        className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                      >
                        {['Proposed', 'Under Review', 'Approved', 'Rejected'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <StatusTag label={v.approvalStatus} />
                    )}
                  </td>
                </tr>
              );
            })}
            {filteredVariations.length === 0 && (
              <tr>
                <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                  No variations match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Modal open={showNew} title="Log Contract Variation" onClose={() => setShowNew(false)}>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!form.description.trim()) return;
            await createVariation({
              projectId: form.projectId || projects[0]?.id || '',
              referenceNumber: form.referenceNumber.trim().toUpperCase() || `VO-${Date.now().toString().slice(-3)}`,
              description: form.description.trim(),
              amount: Number(form.amount || 0),
              approvalStatus: 'Proposed',
              variationDate: form.variationDate,
            });
            setShowNew(false);
            setForm({ ...form, referenceNumber: '', description: '', amount: '' });
          }}
          className="space-y-3"
        >
          <select value={form.projectId} onChange={(e) => setForm({ ...form, projectId: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-3">
            <input placeholder="VO-001" value={form.referenceNumber} onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
            <input type="number" required placeholder="Amount (NGN)" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="h-10 px-3 text-sm border border-slate-300 rounded-lg font-mono" />
          </div>
          <textarea required rows={3} placeholder="Variation scope justification *" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="w-full p-2.5 text-sm border border-slate-300 rounded-lg" />
          <input type="date" value={form.variationDate} onChange={(e) => setForm({ ...form, variationDate: e.target.value })} className="w-full h-10 px-3 text-sm border border-slate-300 rounded-lg" />
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">Save Variation</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ReportsView() {
  const { projects, fieldReports, issues, risks, projectMetricsMap, isDemoSession, openSoftGate } = useApp();
  const { activeTenant, terms } = useTenant();
  const [briefOpen, setBriefOpen] = useState(false);

  const exportPortfolio = () => {
    exportToCsv(
      `ng3gridx-${activeTenant.code.toLowerCase()}-portfolio-summary.csv`,
      [terms.codeLabel, 'Project', terms.clientLabel, terms.regionUnitLabel, terms.subRegionUnitLabel, 'Status', 'Physical %', 'Planned %', 'Variance %', 'Financial %', 'Health Score', 'Health Level', 'Adjusted Value (NGN)', 'Main Alert Reason'],
      projects.map((p) => {
        const m = projectMetricsMap[p.id];
        return [
          p.code,
          p.name,
          p.clientMda,
          p.state,
          p.lga,
          p.status,
          m.physicalProgress,
          m.plannedProgress,
          m.variance,
          m.financialProgress,
          m.healthScore,
          m.healthLevel,
          m.adjustedContractValue,
          m.healthReasons.join('; '),
        ];
      })
    );
  };

  const exportFieldReports = () => {
    exportToCsv(
      'ng3gridx-field-reports.csv',
      ['Date', 'Project', 'Site', 'Reporter', 'Weather', 'Labour', 'GPS Status', 'Submission Status', 'Activities'],
      fieldReports.map((r) => [
        r.reportDate,
        r.projectName,
        r.siteName,
        r.reporterName,
        r.weather,
        r.labourCount,
        r.gpsStatus,
        r.submissionStatus,
        r.activitiesCompleted,
      ])
    );
  };

  const exportRisksIssues = () => {
    exportToCsv(
      'ng3gridx-risks-and-issues.csv',
      ['Type', 'Project', 'Priority / Score', 'Status', 'Owner', 'Due Date', 'Description'],
      [
        ...issues.map((i) => [
          'Issue',
          projects.find((p) => p.id === i.projectId)?.code || '',
          i.priority,
          i.status,
          i.ownerName,
          i.dueDate,
          i.description,
        ]),
        ...risks.map((r) => [
          'Risk',
          projects.find((p) => p.id === r.projectId)?.code || '',
          `Score ${r.score}`,
          r.status,
          r.ownerName,
          r.dueDate,
          r.description,
        ]),
      ]
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reports & Exports"
        subtitle="Generate printable executive briefings and downloadable CSV registers directly from live workspace records."
        actions={
          <div className="no-print flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                if (isDemoSession) {
                  openSoftGate('export_pdf_brief', 'A4 Portfolio Executive PDF Brief');
                  return;
                }
                setBriefOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-amber-700 rounded-lg hover:bg-amber-800 cursor-pointer"
            >
              <FileText className="w-4 h-4" /> Export PDF Brief
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Print Summary
            </button>
          </div>
        }
      />

      <div className="grid sm:grid-cols-3 gap-4 no-print">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold text-sm text-slate-900">Portfolio Executive Summary</h3>
            <p className="text-xs text-slate-500 mt-1">All projects, weighted physical vs planned progress, health scores, financial progress, and alert drivers.</p>
          </div>
          <button onClick={exportPortfolio} className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Download CSV
          </button>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold text-sm text-slate-900">Field Report Ledger</h3>
            <p className="text-xs text-slate-500 mt-1">Daily site updates with labour counts, weather, GPS status, reporter, and verification state.</p>
          </div>
          <button onClick={exportFieldReports} className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Download CSV
          </button>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h3 className="font-semibold text-sm text-slate-900">Risk &amp; Issue Register</h3>
            <p className="text-xs text-slate-500 mt-1">Consolidated register of risks, scores, critical issues, owners, and due dates.</p>
          </div>
          <button onClick={exportRisksIssues} className="inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Download CSV
          </button>
        </div>
      </div>

      {/* Printable Preview Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto p-5">
        <div className="mb-4 pb-3 border-b border-slate-200">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {activeTenant.name} · {terms.workspaceBadge}
          </div>
          <h3 className="text-base font-bold text-slate-900 mt-0.5">{terms.executiveReportTitle}</h3>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {terms.complianceLabel} · Generated {new Date().toISOString().slice(0, 10)}
          </div>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-300 text-slate-600 font-semibold">
            <tr>
              <th className="py-2 pr-3">{terms.codeLabel}</th>
              <th className="py-2 px-2">Project</th>
              <th className="py-2 px-2">{terms.regionUnitLabel}</th>
              <th className="py-2 px-2 text-right">Actual / Plan</th>
              <th className="py-2 px-2 text-right">Financial</th>
              <th className="py-2 px-2 text-right">Health</th>
              <th className="py-2 pl-2">Primary Alert Reason</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {projects.map((p) => {
              const m = projectMetricsMap[p.id];
              return (
                <tr key={p.id}>
                  <td className="py-2 pr-3 font-mono">{p.code}</td>
                  <td className="py-2 px-2 font-medium">{p.name}</td>
                  <td className="py-2 px-2">{p.state}</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">{m.physicalProgress}% / {m.plannedProgress}%</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums">{m.financialProgress}%</td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums font-bold">{m.healthScore}</td>
                  <td className="py-2 pl-2 text-slate-600">{m.healthReasons[0]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <PortfolioPdfBrief open={briefOpen} onClose={() => setBriefOpen(false)} />
    </div>
  );
}

export function UsersAdminView() {
  const {
    usersAdminList,
    teamDirectory,
    projects,
    canAdmin,
    authProvider,
    updateUserAdmin,
    profile,
    tenantQuota,
    isPlatformUser,
    canAccess,
    navigate,
  } = useApp();
  const { tenants } = useTenant();
  const [adminTab, setAdminTab] = useState<'users' | 'demo-access'>('users');
  const [assigningUid, setAssigningUid] = useState<string | null>(null);
  const [selectedProjIds, setSelectedProjIds] = useState<string[]>([]);

  const rows = canAdmin && usersAdminList.length > 0 ? usersAdminList : teamDirectory.map((t) => ({ ...t, email: 'Protected' }));
  const assigningUser = rows.find((u) => u.uid === assigningUid);
  const seatLimitReached = !isPlatformUser && tenantQuota.atUserLimit;

  const toggleProject = (pid: string) => {
    setSelectedProjIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="User & Role Administration"
        subtitle={
          canAdmin
            ? `Active seat quota: ${tenantQuota.usedUsers}/${tenantQuota.maxUsers} seats · Manage roles, account statuses, project assignments, and demo access.`
            : `Active seat quota: ${tenantQuota.usedUsers}/${tenantQuota.maxUsers} seats · Directory view.`
        }
        actions={
          canAdmin && canAccess('billing') ? (
            <button
              type="button"
              onClick={() => navigate('billing')}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Manage Seats &amp; Plan
            </button>
          ) : undefined
        }
      />

      {canAdmin && seatLimitReached && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
          <div>
            <span className="font-semibold">
              Active seat limit reached ({tenantQuota.usedUsers}/{tenantQuota.maxUsers}):
            </span>{' '}
            <span>Upgrade your subscription tier to activate additional team members.</span>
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

      {isPlatformUser && (
        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setAdminTab('users')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              adminTab === 'users' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Team Users ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setAdminTab('demo-access')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              adminTab === 'demo-access' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            Archived Demo Logs
          </button>
        </div>
      )}

      {adminTab === 'demo-access' && isPlatformUser ? (
        <DemoAccessManagementPanel />
      ) : (
        <>
      <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
            <tr>
              <th className="py-3 px-4">User</th>
              <th className="py-3 px-3">Organisation</th>
              {isPlatformUser && <th className="py-3 px-3">Workspace</th>}
              <th className="py-3 px-3">Role</th>
              <th className="py-3 px-3">Assigned Projects</th>
              <th className="py-3 px-4">Account Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((u) => {
              const isRealAdminRow = canAdmin && usersAdminList.some((x) => x.uid === u.uid);
              const isProtectedAdmin =
                u.uid === profile?.uid || u.email.toLowerCase() === 'jaafar.nasir71@gmail.com';
              const assignedCount = u.assignedProjectIds?.length || 0;
              const lastLogin = 'lastLoginAt' in u && u.lastLoginAt ? String(u.lastLoginAt).slice(0, 16).replace('T', ' ') : null;
              return (
                <tr key={u.uid}>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">
                      {u.name} {u.uid === profile?.uid && <span className="text-slate-400 font-normal">(You)</span>}
                    </div>
                    <div className="text-slate-500 font-mono text-[11px]">{u.email}</div>
                    {lastLogin && (
                      <div className="text-[10px] text-slate-400 mt-0.5 font-mono">Last sign-in: {lastLogin} UTC</div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-slate-700">{u.organisation}</td>
                  {isPlatformUser && (
                    <td className="py-3 px-3">
                      {isRealAdminRow && !isProtectedAdmin ? (
                        <select
                          aria-label={`Workspace for ${u.name}`}
                          value={u.tenantId || 'tenant-gov-ng'}
                          onChange={(e) => updateUserAdmin(u.uid, { tenantId: e.target.value })}
                          className="h-8 px-2 text-xs bg-white border border-slate-300 rounded max-w-[180px]"
                        >
                          {tenants.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.shortName || t.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-[11px] text-slate-500">
                          {tenants.find((t) => t.id === (u.tenantId || 'tenant-gov-ng'))?.shortName ||
                            u.tenantId ||
                            'Default'}
                        </span>
                      )}
                    </td>
                  )}
                  <td className="py-3 px-3">
                    {isRealAdminRow && !isProtectedAdmin ? (
                      <select
                        value={u.role}
                        onChange={(e) => updateUserAdmin(u.uid, { role: e.target.value as UserRole })}
                        className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                      >
                        {ALL_ROLES.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <StatusTag label={u.role} />
                        {isProtectedAdmin && isRealAdminRow && (
                          <span className="text-[10px] text-slate-400">Protected</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3">
                    {isRealAdminRow ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAssigningUid(u.uid);
                          setSelectedProjIds(u.assignedProjectIds || []);
                        }}
                        className="px-2.5 py-1 text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                      >
                        {assignedCount > 0 ? `${assignedCount} assigned` : 'Assign projects'}
                      </button>
                    ) : (
                      <span className="font-mono text-slate-600">{assignedCount} project{assignedCount === 1 ? '' : 's'}</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {isRealAdminRow && !isProtectedAdmin ? (
                      <select
                        value={u.accountStatus}
                        onChange={(e) => updateUserAdmin(u.uid, { accountStatus: e.target.value as AccountStatus })}
                        className="h-8 px-2 text-xs bg-white border border-slate-300 rounded"
                      >
                        {['Active', 'Pending', 'Suspended'].map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <StatusTag label={u.accountStatus} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(assigningUser)}
        title={`Assign Projects — ${assigningUser?.name || ''}`}
        subtitle="Select the government infrastructure projects this user is assigned to."
        onClose={() => setAssigningUid(null)}
      >
        <div className="space-y-3">
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {projects.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">No projects exist yet.</div>
            ) : (
              projects.map((p) => {
                const checked = selectedProjIds.includes(p.id);
                return (
                  <label key={p.id} className="flex items-start gap-2.5 p-3 hover:bg-slate-50 cursor-pointer text-xs">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleProject(p.id)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{p.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{p.code} · {p.state}</div>
                    </div>
                  </label>
                );
              })
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssigningUid(null)}
              className="px-4 py-2 text-sm border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!assigningUid) return;
                await updateUserAdmin(assigningUid, { assignedProjectIds: selectedProjIds });
                setAssigningUid(null);
              }}
              className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
            >
              Save Assignments
            </button>
          </div>
        </div>
      </Modal>
        </>
      )}
    </div>
  );
}

export function SystemSettingsView() {
  const { settings, projects, activities, sites, fieldReports, issues, risks, inspections, payments, variations, canAdmin, saveSettings, notify } = useApp();
  const [draft, setDraft] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [pmtilesUrl, setPmtilesUrl] = useState(() => getCustomPmtilesUrl());

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const previewCounts = projects.reduce(
    (acc, p) => {
      const m = computeProjectMetrics(p, activities, sites, fieldReports, issues, risks, inspections, payments, variations, draft);
      acc[m.healthLevel] = (acc[m.healthLevel] || 0) + 1;
      return acc;
    },
    {} as Record<string, number>
  );

  const weightKeys: { key: keyof typeof draft.weights; label: string }[] = [
    { key: 'schedule', label: 'Schedule Performance' },
    { key: 'physicalProgress', label: 'Planned vs Actual Physical Progress' },
    { key: 'financialProgress', label: 'Financial Alignment' },
    { key: 'reportingDiscipline', label: 'Reporting Discipline' },
    { key: 'openIssues', label: 'Open & Critical Issues' },
    { key: 'quality', label: 'Quality Verification' },
    { key: 'safety', label: 'Safety Observations' },
    { key: 'overdueInspections', label: 'Overdue Inspections' },
    { key: 'riskAge', label: 'Age of Unresolved Risks' },
  ];

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="System Settings"
        subtitle="Configure project health-score thresholds and scoring weights. Changes recalculate the entire portfolio immediately."
      />

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Healthy Threshold (Minimum Score)
            </label>
            <input
              type="number"
              min={50}
              max={99}
              disabled={!canAdmin}
              value={draft.healthyMin}
              onChange={(e) => setDraft({ ...draft, healthyMin: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
            <p className="text-[11px] text-slate-500 mt-1">Default: 75 (scores {draft.healthyMin}–100 are Healthy)</p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Attention Required Threshold (Minimum Score)
            </label>
            <input
              type="number"
              min={10}
              max={draft.healthyMin - 1}
              disabled={!canAdmin}
              value={draft.attentionMin}
              onChange={(e) => setDraft({ ...draft, attentionMin: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Default: 50 (below {draft.attentionMin} is Intervention Required)
            </p>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Health Factor Weights</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            {weightKeys.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <span className="text-xs text-slate-700">{label}</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  disabled={!canAdmin}
                  value={draft.weights[key]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      weights: { ...draft.weights, [key]: Number(e.target.value) },
                    })
                  }
                  className="w-16 h-8 px-2 text-xs font-mono text-right bg-white border border-slate-300 rounded disabled:bg-slate-100"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600">
            Live Preview:{' '}
            <strong className="text-emerald-800">{previewCounts['Healthy'] || 0} Healthy</strong> ·{' '}
            <strong className="text-amber-800">{previewCounts['Attention Required'] || 0} Attention</strong> ·{' '}
            <strong className="text-red-800">{previewCounts['Intervention Required'] || 0} Intervention</strong>
          </div>
          {canAdmin ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDraft({ ...DEFAULT_SETTINGS, weights: { ...DEFAULT_SETTINGS.weights } })}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  setSaving(true);
                  try {
                    await saveSettings(draft);
                  } finally {
                    setSaving(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Thresholds'}
              </button>
            </div>
          ) : (
            <span className="text-xs text-slate-500">Only Administrators can modify thresholds.</span>
          )}
        </div>
      </div>

      {/* Security, Session Timeout & Access Scoping Policy */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-slate-700" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Security, Session &amp; Access Policy</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Control automatic inactivity sign-out, warning countdowns, and assigned-project visibility across all workspace roles.
            </p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Idle Session Timeout
            </label>
            <select
              disabled={!canAdmin}
              value={draft.sessionTimeoutMinutes ?? 30}
              onChange={(e) => setDraft({ ...draft, sessionTimeoutMinutes: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
            >
              {SESSION_TIMEOUT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Automatically signs out inactive users on shared site devices.
            </p>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Warning Countdown Window
            </label>
            <select
              disabled={!canAdmin}
              value={draft.sessionWarningSeconds ?? 120}
              onChange={(e) => setDraft({ ...draft, sessionWarningSeconds: Number(e.target.value) })}
              className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
            >
              {SESSION_WARNING_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">
              Prompts the user with a stay-signed-in dialog before expiry.
            </p>
          </div>
        </div>

        <label className="flex items-start gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 cursor-pointer">
          <input
            type="checkbox"
            disabled={!canAdmin}
            checked={Boolean(draft.enforceProjectAssignment)}
            onChange={(e) => setDraft({ ...draft, enforceProjectAssignment: e.target.checked })}
            className="mt-0.5 rounded border-slate-300"
          />
          <div className="text-xs">
            <div className="font-semibold text-slate-900">Enforce Assigned-Project Scoping</div>
            <div className="text-slate-600 mt-0.5">
              When enabled, non-admin operational users (Site Engineers, Consultants, Project Managers) with explicit project assignments only see their assigned projects and linked records.
            </div>
          </div>
        </label>

        {canAdmin && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await saveSettings(draft);
                } finally {
                  setSaving(false);
                }
              }}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Security Policy'}
            </button>
          </div>
        )}

        <div className="border-t border-slate-200 pt-4 space-y-2.5">
          <h4 className="text-xs font-semibold text-slate-900">Role Permissions Matrix</h4>
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="py-2 px-3">Capability</th>
                  {ALL_ROLES.map((r) => (
                    <th key={r} className="py-2 px-2 text-center whitespace-nowrap">
                      {r === 'Project Manager' ? 'PM' : r === 'Site Engineer' ? 'Site Eng' : r === 'Administrator' ? 'Admin' : r}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {PERMISSION_LIST.map((perm) => (
                  <tr key={perm.key} className="hover:bg-slate-50/70">
                    <td className="py-1.5 px-3 text-slate-800 font-medium whitespace-nowrap">
                      {perm.label}
                      <span className="text-slate-400 font-normal ml-1.5">{perm.group}</span>
                    </td>
                    {ALL_ROLES.map((r) => {
                      const allowed = roleHasPermission(r, perm.key);
                      return (
                        <td key={r} className="py-1.5 px-2 text-center">
                          {allowed ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700 inline-block" aria-label="Allowed" />
                          ) : (
                            <Minus className="w-3.5 h-3.5 text-slate-300 inline-block" aria-label="Denied" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Hybrid Local PC MySQL Bridge Configuration */}
      <DatabaseBridgeSettings canAdmin={canAdmin} />

      {/* Offline / Regional Nigerian PMTiles Basemap Archive */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4 text-slate-700" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Self-Hosted Protomaps (.pmtiles) Basemap</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Optional offline or regional Nigeria vector tile archive URL. Default maps use free OpenFreeMap vector tiles with no API key required.
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            disabled={!canAdmin}
            value={pmtilesUrl}
            onChange={(e) => setPmtilesUrl(e.target.value)}
            placeholder="https://tiles.example.org/nigeria.pmtiles"
            className="flex-1 h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
          />
          {canAdmin && (
            <button
              type="button"
              onClick={() => {
                setCustomPmtilesUrl(pmtilesUrl);
                notify('success', pmtilesUrl.trim() ? 'Protomaps .pmtiles URL saved for GIS Map.' : 'Cleared custom PMTiles URL (using OpenFreeMap).');
              }}
              className="h-9 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
            >
              Save Map Archive
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

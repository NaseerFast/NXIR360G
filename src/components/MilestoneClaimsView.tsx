import React, { useEffect, useState } from 'react';
import { FileCheck, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import type { ComplianceDocument, MilestoneClaim } from '../types';
import { formatNaira, exportToCsv } from '../utils/calculations';
import { ConfirmDialog, EmptyState, KpiCard, Modal, PageHeader } from './ui/Primitives';

export function MilestoneClaimsView() {
  const {
    milestoneClaims,
    complianceDocs,
    payments,
    projects,
    tenders,
    profile,
    activeRole,
    hasPermission,
    notify,
    createMilestoneClaim,
    updateMilestoneClaim,
    deleteMilestoneClaim,
    createPayment,
    updatePayment,
  } = useApp();
  const { activeTenant } = useTenant();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [autoPostIpc, setAutoPostIpc] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MilestoneClaim | null>(null);

  const [projectId, setProjectId] = useState(projects[0]?.id || '');
  const [tenderId, setTenderId] = useState('');
  const [claimantName, setClaimantName] = useState(profile?.organisation || profile?.name || '');
  const [claimAmount, setClaimAmount] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!projectId && projects[0]?.id) setProjectId(projects[0].id);
  }, [projects, projectId]);

  const isSubcontractor = activeRole === 'Subcontractor';
  const canSubmit =
    isSubcontractor ||
    hasPermission('finance.manage') ||
    activeRole === 'Project Manager' ||
    activeRole === 'Administrator';
  const canApprove =
    hasPermission('finance.manage') ||
    activeRole === 'Quantity Surveyor' ||
    activeRole === 'Finance' ||
    activeRole === 'Project Manager' ||
    activeRole === 'Administrator';
  const isAdmin = activeRole === 'Administrator';

  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const paymentMap = new Map(payments.map((p) => [p.id, p]));

  const getContractorCompliance = (claim: MilestoneClaim): 'Verified' | 'Expiring Soon' | 'Expired' | 'No Certs' => {
    const claimantLower = claim.claimantName.trim().toLowerCase();
    const matched: ComplianceDocument[] = complianceDocs.filter(
      (doc) =>
        (claim.claimantUid &&
          claim.claimantUid !== 'vendor-external' &&
          claim.claimantUid !== 'unknown' &&
          doc.contractorUid === claim.claimantUid) ||
        doc.contractorName.trim().toLowerCase() === claimantLower
    );
    if (matched.length === 0) return 'No Certs';
    if (matched.some((d) => d.status === 'Expired')) return 'Expired';
    if (matched.some((d) => d.status === 'Expiring Soon')) return 'Expiring Soon';
    return 'Verified';
  };

  const filteredClaims = milestoneClaims.filter((c) => {
    if (isSubcontractor && c.claimantUid !== profile?.uid) return false;
    if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const proj = projectMap.get(c.projectId);
    return (
      c.claimantName.toLowerCase().includes(q) ||
      c.description.toLowerCase().includes(q) ||
      (proj?.code.toLowerCase().includes(q) ?? false) ||
      (proj?.name.toLowerCase().includes(q) ?? false)
    );
  });

  const kpis = {
    total: milestoneClaims.length,
    pending: milestoneClaims.filter((c) => c.status === 'Submitted' || c.status === 'Under Valuation').length,
    approved: milestoneClaims.filter((c) => c.status === 'Approved' || c.status === 'Paid').length,
    totalAmount: milestoneClaims.reduce((sum, c) => sum + Number(c.claimAmount || 0), 0),
  };

  const handleOpenModal = () => {
    if (!projectId && projects[0]?.id) setProjectId(projects[0].id);
    setClaimantName(profile?.organisation || profile?.name || 'Contractor');
    setClaimAmount('');
    setDescription('');
    setTenderId('');
    setModalOpen(true);
  };

  const handleCreateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetProject = projectId || projects[0]?.id;
    if (!targetProject) {
      notify('error', 'Select a project for this milestone claim.');
      return;
    }
    const amt = Number(claimAmount.replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(amt) || amt <= 0) {
      notify('error', 'Please enter a valid claim amount.');
      return;
    }
    if (!description.trim() || !claimantName.trim()) {
      notify('error', 'Claimant name and description of completed milestone are required.');
      return;
    }

    setSubmitting(true);
    try {
      await createMilestoneClaim({
        projectId: targetProject,
        claimantName: claimantName.trim(),
        claimAmount: amt,
        description: description.trim(),
        status: 'Submitted',
        ...(tenderId ? { tenderId } : {}),
      });
      setModalOpen(false);
      setClaimAmount('');
      setDescription('');
      setTenderId('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (claim: MilestoneClaim, status: MilestoneClaim['status']) => {
    if (status === 'Approved') {
      let linkedPaymentCertificateId = claim.linkedPaymentCertificateId;
      if (autoPostIpc && !linkedPaymentCertificateId) {
        const certNum = `IPC-CLM-${claim.id.slice(-6).toUpperCase()}`;
        linkedPaymentCertificateId = await createPayment({
          projectId: claim.projectId,
          certificateNumber: certNum,
          submissionDate: claim.submittedAt.slice(0, 10) || new Date().toISOString().slice(0, 10),
          amount: claim.claimAmount,
          approvalStatus: 'Approved',
          paymentStatus: 'Unpaid',
        });
      }
      await updateMilestoneClaim(claim.id, {
        status: 'Approved',
        ...(linkedPaymentCertificateId ? { linkedPaymentCertificateId } : {}),
      });
      return;
    }

    if (status === 'Paid') {
      let linkedPaymentCertificateId = claim.linkedPaymentCertificateId;
      if (linkedPaymentCertificateId) {
        await updatePayment(linkedPaymentCertificateId, {
          approvalStatus: 'Approved',
          paymentStatus: 'Paid',
        });
      } else if (autoPostIpc) {
        const certNum = `IPC-CLM-${claim.id.slice(-6).toUpperCase()}`;
        linkedPaymentCertificateId = await createPayment({
          projectId: claim.projectId,
          certificateNumber: certNum,
          submissionDate: claim.submittedAt.slice(0, 10) || new Date().toISOString().slice(0, 10),
          amount: claim.claimAmount,
          approvalStatus: 'Approved',
          paymentStatus: 'Paid',
        });
      }
      await updateMilestoneClaim(claim.id, {
        status: 'Paid',
        ...(linkedPaymentCertificateId ? { linkedPaymentCertificateId } : {}),
      });
      return;
    }

    await updateMilestoneClaim(claim.id, { status });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Subcontractor Milestone Claims Portal"
        subtitle="Submit and valuate interim milestone drawdowns, progress payment applications, and contract invoicing."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  `milestone-claims-${activeTenant.code}.csv`,
                  ['Project', 'Claimant', 'Amount (NGN)', 'Description', 'Status', 'Submitted At'],
                  filteredClaims.map((c) => [
                    projectMap.get(c.projectId)?.code || c.projectId,
                    c.claimantName,
                    c.claimAmount,
                    c.description,
                    c.status,
                    c.submittedAt,
                  ])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Export CSV
            </button>
            {canSubmit && (
              <button
                type="button"
                onClick={handleOpenModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Submit Milestone Claim
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Claims" value={kpis.total} subtext="Submitted in workspace" />
        <KpiCard label="Under Valuation" value={kpis.pending} subtext="Pending QS check" tone="amber" />
        <KpiCard label="Approved / Paid" value={kpis.approved} subtext="Cleared for disbursement" tone="emerald" />
        <KpiCard
          label="Total Claim Value"
          value={formatNaira(kpis.totalAmount, true)}
          subtext="Cumulative portfolio claims"
        />
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search claimant, project code, or milestone description..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canApprove && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoPostIpc}
                onChange={(e) => setAutoPostIpc(e.target.checked)}
                className="accent-slate-900 cursor-pointer"
              />
              <span>Auto-post Payment Certificate (IPC) on Approval</span>
            </label>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
          >
            <option value="ALL">All Claim Statuses</option>
            <option value="Submitted">Submitted</option>
            <option value="Under Valuation">Under Valuation</option>
            <option value="Approved">Approved</option>
            <option value="Paid">Paid</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      {filteredClaims.length === 0 ? (
        <EmptyState
          title="No milestone claims recorded"
          description="Submit interim drawdown claims with verified work package progress to initiate quantity surveyor valuation."
          actionLabel={canSubmit ? 'Submit Milestone Claim' : undefined}
          onAction={canSubmit ? handleOpenModal : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-200">
            {filteredClaims.map((claim) => {
              const proj = projectMap.get(claim.projectId);
              const linkedIpc = claim.linkedPaymentCertificateId
                ? paymentMap.get(claim.linkedPaymentCertificateId)
                : undefined;
              const complianceState = getContractorCompliance(claim);
              const complianceTone =
                complianceState === 'Verified'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : complianceState === 'Expiring Soon'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : complianceState === 'Expired'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-slate-100 border-slate-200 text-slate-600';
              const canDeleteThis =
                isAdmin || (claim.claimantUid === profile?.uid && claim.status === 'Draft');
              return (
                <div
                  key={claim.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
                      <Receipt className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900">{claim.claimantName}</span>
                        <span className="font-mono tabular-nums text-xs font-bold text-slate-900">
                          {formatNaira(claim.claimAmount)}
                        </span>
                        {proj && (
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                            {proj.code}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border ${complianceTone}`}
                          title="Contractor statutory compliance vault status"
                        >
                          <FileCheck className="w-3 h-3" />
                          Compliance: {complianceState}
                        </span>
                        {claim.linkedPaymentCertificateId && (
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800">
                            IPC: {linkedIpc?.certificateNumber || `IPC-CLM-${claim.id.slice(-6).toUpperCase()}`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1 leading-snug">{claim.description}</p>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                        Submitted: {claim.submittedAt.slice(0, 10)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span
                      className={`px-2.5 py-1 text-xs font-medium rounded border ${
                        claim.status === 'Approved' || claim.status === 'Paid'
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : claim.status === 'Under Valuation' || claim.status === 'Submitted' || claim.status === 'Draft'
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                    >
                      {claim.status}
                    </span>

                    {canApprove && claim.status === 'Submitted' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusUpdate(claim, 'Under Valuation')}
                        className="px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg cursor-pointer"
                      >
                        Start Valuation
                      </button>
                    )}
                    {canApprove && (claim.status === 'Submitted' || claim.status === 'Under Valuation') && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleStatusUpdate(claim, 'Approved')}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleStatusUpdate(claim, 'Rejected')}
                          className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {canApprove && claim.status === 'Approved' && (
                      <button
                        type="button"
                        onClick={() => void handleStatusUpdate(claim, 'Paid')}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                      >
                        Mark Paid
                      </button>
                    )}
                    {canDeleteThis && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(claim)}
                        className="inline-flex items-center justify-center p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded border border-transparent hover:border-red-200 cursor-pointer"
                        title="Delete claim"
                        aria-label={`Delete claim from ${claim.claimantName}`}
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
      )}

      {/* Submit Claim Modal */}
      <Modal
        open={modalOpen}
        title="Submit Interim Milestone Claim"
        subtitle="Request milestone drawdown valuation for completed work package progress."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleCreateClaim} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Target Project *</label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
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
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Linked Tender (Optional)
              </label>
              <select
                value={tenderId}
                onChange={(e) => setTenderId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="">None</option>
                {tenders.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.referenceCode} — {t.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Claimant / Company *</label>
              <input
                type="text"
                required
                maxLength={160}
                value={claimantName}
                onChange={(e) => setClaimantName(e.target.value)}
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Claim Amount (NGN) *</label>
              <input
                type="number"
                required
                min="1"
                step="1000"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
                placeholder="e.g., 450000000"
                className="w-full h-9 px-3 text-xs font-mono tabular-nums bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Milestone Description & Scope *
            </label>
            <textarea
              rows={4}
              required
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detail completed milestones, chained work items, and verified physical progress percentage..."
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Submit Claim'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Milestone Claim"
        message={`Delete milestone claim (${deleteTarget ? formatNaira(deleteTarget.claimAmount) : ''}) from ${deleteTarget?.claimantName}?`}
        confirmLabel="Delete Claim"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteMilestoneClaim(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

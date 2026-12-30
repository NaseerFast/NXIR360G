import React, { useState } from 'react';
import { ExternalLink, FileCheck, Plus, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import type { ComplianceDocument } from '../types';
import { exportToCsv } from '../utils/calculations';
import { sanitizeStorageSegment, uploadFileToStorage } from '../services/storageService';
import { ConfirmDialog, EmptyState, KpiCard, Modal, PageHeader } from './ui/Primitives';

function computeComplianceStatus(expiryDate: string): ComplianceDocument['status'] {
  if (!expiryDate) return 'Valid';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const exp = new Date(`${expiryDate}T00:00:00`);
  if (Number.isNaN(exp.getTime())) return 'Valid';
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return 'Expired';
  if (diffDays <= 30) return 'Expiring Soon';
  return 'Valid';
}

export function ComplianceVaultView() {
  const {
    complianceDocs,
    activeRole,
    profile,
    authProvider,
    isOnline,
    notify,
    createComplianceDoc,
    updateComplianceDoc,
    deleteComplianceDoc,
  } = useApp();
  const { activeTenant } = useTenant();

  const canManage =
    activeRole === 'Administrator' ||
    activeRole === 'Project Manager' ||
    activeRole === 'Procurement Officer' ||
    activeRole === 'Quantity Surveyor' ||
    activeRole === 'Document Controller' ||
    activeRole === 'Subcontractor';

  const canApproveStatus =
    activeRole === 'Administrator' ||
    activeRole === 'Project Manager' ||
    activeRole === 'Procurement Officer' ||
    activeRole === 'Quantity Surveyor';

  const canDelete = activeRole === 'Administrator' || activeRole === 'Project Manager';

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ComplianceDocument | null>(null);

  const [contractorName, setContractorName] = useState(() =>
    activeRole === 'Subcontractor' ? profile?.organisation || profile?.name || '' : ''
  );
  const [docType, setDocType] = useState<ComplianceDocument['docType']>('TCC');
  const [referenceNo, setReferenceNo] = useState('');
  const [fileUrl, setFileUrl] = useState('');
  const [expiryDate, setExpiryDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [submitting, setSubmitting] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  const filteredDocs = complianceDocs.filter((d) => {
    if (typeFilter !== 'ALL' && d.docType !== typeFilter) return false;
    if (statusFilter !== 'ALL' && d.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      d.contractorName.toLowerCase().includes(q) ||
      d.referenceNo.toLowerCase().includes(q) ||
      d.docType.toLowerCase().includes(q)
    );
  });

  const kpis = {
    total: complianceDocs.length,
    valid: complianceDocs.filter((d) => d.status === 'Valid').length,
    expiring: complianceDocs.filter((d) => d.status === 'Expiring Soon').length,
    expired: complianceDocs.filter((d) => d.status === 'Expired').length,
  };

  const handleOpenModal = () => {
    setContractorName(
      activeRole === 'Subcontractor' ? profile?.organisation || profile?.name || '' : ''
    );
    setReferenceNo('');
    setFileUrl('');
    setModalOpen(true);
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contractorName.trim() || !referenceNo.trim()) {
      notify('error', 'Contractor name and reference number are required.');
      return;
    }
    if (fileUrl.trim() && !/^https?:\/\//i.test(fileUrl.trim())) {
      notify('error', 'Certificate URL must begin with https:// or http://.');
      return;
    }
    setSubmitting(true);
    try {
      const computedStatus = computeComplianceStatus(expiryDate);
      await createComplianceDoc({
        contractorName: contractorName.trim(),
        contractorUid: profile?.uid || 'vendor-external',
        docType,
        referenceNo: referenceNo.trim(),
        expiryDate,
        status: computedStatus,
        ...(fileUrl.trim() ? { fileUrl: fileUrl.trim() } : {}),
      });
      setModalOpen(false);
      setContractorName('');
      setReferenceNo('');
      setFileUrl('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCertificateFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (authProvider !== 'firebase' || !isOnline) {
      notify('info', 'Cloud Storage upload requires an online Firebase session. Enter an https:// link instead.');
      return;
    }
    setUploadingFile(true);
    try {
      const path = `tenants/${sanitizeStorageSegment(activeTenant.id)}/compliance/${sanitizeStorageSegment(
        contractorName || profile?.uid || 'vendor'
      )}-${Date.now()}-${sanitizeStorageSegment(file.name)}`;
      const url = await uploadFileToStorage(path, file);
      setFileUrl(url);
      notify('success', `Uploaded ${file.name} to Storage.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'File upload failed';
      notify('error', `Could not upload file (${msg}). You can paste an https:// document link manually.`);
    } finally {
      setUploadingFile(false);
      e.target.value = '';
    }
  };

  const handleRenewYear = async (item: ComplianceDocument) => {
    const base = new Date(`${item.expiryDate || new Date().toISOString().slice(0, 10)}T00:00:00`);
    const nextBase = Number.isNaN(base.getTime()) || base < new Date() ? new Date() : base;
    nextBase.setFullYear(nextBase.getFullYear() + 1);
    const nextExpiry = nextBase.toISOString().slice(0, 10);
    await updateComplianceDoc(item.id, {
      expiryDate: nextExpiry,
      status: computeComplianceStatus(nextExpiry),
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Subcontractor Compliance Vault"
        subtitle="Manage tax clearance certificates (TCC), pension compliance, insurance policies, and statutory NSITF clearances."
        actions={
          <>
            <button
              type="button"
              onClick={() =>
                exportToCsv(
                  `compliance-vault-${activeTenant.code}.csv`,
                  ['Contractor Name', 'Document Type', 'Reference No', 'Expiry Date', 'Status'],
                  filteredDocs.map((d) => [d.contractorName, d.docType, d.referenceNo, d.expiryDate, d.status])
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Export CSV
            </button>
            {canManage && (
              <button
                type="button"
                onClick={handleOpenModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Upload Certificate
              </button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Certificates" value={kpis.total} subtext="Registered contractors" />
        <KpiCard label="Valid Status" value={kpis.valid} subtext="Fully compliant" tone="emerald" />
        <KpiCard label="Expiring Soon" value={kpis.expiring} subtext="Renewal required (<=30d)" tone="amber" />
        <KpiCard label="Expired" value={kpis.expired} subtext="Requires renewal" tone="red" />
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between bg-white border border-slate-200 rounded-lg p-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search contractor, reference #, certificate type..."
            className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
          >
            <option value="ALL">All Document Types</option>
            <option value="TCC">Tax Clearance (TCC)</option>
            <option value="Pension">Pension (PENCOM)</option>
            <option value="Insurance">All-Risk Insurance</option>
            <option value="NSITF">NSITF Clearance</option>
            <option value="Other">Other Statutory</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 text-xs font-medium bg-white border border-slate-300 rounded-lg cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="Valid">Valid</option>
            <option value="Expiring Soon">Expiring Soon</option>
            <option value="Expired">Expired</option>
          </select>
        </div>
      </div>

      {filteredDocs.length === 0 ? (
        <EmptyState
          title="No compliance records found"
          description="Upload subcontractor statutory certificates to ensure procurement audit compliance before awarding tenders."
          actionLabel={canManage ? 'Upload Certificate' : undefined}
          onAction={canManage ? handleOpenModal : undefined}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="divide-y divide-slate-200">
            {filteredDocs.map((item) => (
              <div
                key={item.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                    <FileCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-slate-900">{item.contractorName}</span>
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700">
                        {item.docType}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                      <span>
                        Ref: <span className="font-mono">{item.referenceNo}</span>
                      </span>
                      <span>
                        Expires: <span className="font-mono">{item.expiryDate}</span>
                      </span>
                      {item.fileUrl && /^https?:\/\//i.test(item.fileUrl) && (
                        <a
                          href={item.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sky-700 hover:underline font-medium"
                        >
                          View File
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <span
                    className={`inline-flex items-center px-2.5 py-1 text-xs font-medium rounded border ${
                      item.status === 'Valid'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : item.status === 'Expiring Soon'
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                    }`}
                  >
                    {item.status}
                  </span>
                  {canApproveStatus && (
                    <button
                      type="button"
                      onClick={() => void handleRenewYear(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 cursor-pointer"
                      title="Extend expiry by 1 year"
                    >
                      <RefreshCw className="w-3 h-3" />
                      Renew +1 Yr
                    </button>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="inline-flex items-center justify-center p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded border border-transparent hover:border-red-200 cursor-pointer"
                      title="Remove certificate"
                      aria-label={`Remove ${item.referenceNo}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title="Upload Statutory Compliance Certificate"
        subtitle="Ensure valid tax clearance, pension, and insurance clearance for subcontractors."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleCreateDoc} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Contractor / Company Name *
            </label>
            <input
              type="text"
              required
              maxLength={160}
              value={contractorName}
              onChange={(e) => setContractorName(e.target.value)}
              placeholder="e.g., Meridian Civil Engineering Ltd"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Document Type</label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as ComplianceDocument['docType'])}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
              >
                <option value="TCC">Tax Clearance (TCC)</option>
                <option value="Pension">Pension (PENCOM)</option>
                <option value="Insurance">All-Risk Insurance</option>
                <option value="NSITF">NSITF Clearance</option>
                <option value="Other">Other Statutory</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reference No / Serial *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                placeholder="FIRS-TCC-2026-XXXX"
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Expiry Date *</label>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Document Link (Optional HTTPS URL)
              </label>
              <input
                type="url"
                maxLength={500}
                value={fileUrl}
                onChange={(e) => setFileUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                Attach Certificate File (Firebase Storage)
              </label>
              {uploadingFile && <span className="text-[11px] font-medium text-amber-800">Uploading...</span>}
            </div>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
              disabled={uploadingFile || submitting}
              onChange={(e) => void handleCertificateFileChange(e)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-300 file:text-xs file:font-semibold file:bg-white file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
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
              disabled={submitting || uploadingFile}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Save Certificate'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Compliance Certificate"
        message={`Delete ${deleteTarget?.docType} certificate ${deleteTarget?.referenceNo} for ${deleteTarget?.contractorName}?`}
        confirmLabel="Delete Certificate"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteComplianceDoc(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import { CheckCircle2, Printer, ShieldCheck, X } from 'lucide-react';
import type { PaymentCertificate, Project, Tender } from '../types';
import { formatNaira } from '../utils/calculations';

export type QrCertificatePayload =
  | {
      kind: 'ipc';
      certificate: PaymentCertificate;
      project?: Project;
      orgName: string;
    }
  | {
      kind: 'award';
      tender: Tender;
      orgName: string;
    };

interface QrCertificateModalProps {
  open: boolean;
  payload: QrCertificatePayload | null;
  onClose: () => void;
}

function buildVerificationHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

export function QrCertificateModal({ open, payload, onClose }: QrCertificateModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const verificationMeta = useMemo(() => {
    if (!payload) return null;
    if (payload.kind === 'ipc') {
      const c = payload.certificate;
      const hash = buildVerificationHash(`${c.id}|${c.certificateNumber}|${c.amount}|${c.submissionDate}`);
      const code = `NGX-IPC-${hash}`;
      const qrText = `NG3GRIDX VERIFY | ${code} | ${c.certificateNumber} | NGN ${c.amount} | Status: ${c.approvalStatus}/${c.paymentStatus}`;
      return { code, qrText };
    }
    const t = payload.tender;
    const hash = buildVerificationHash(`${t.id}|${t.referenceCode}|${t.awardedValue || t.estimatedValue}|${t.awardedAt || ''}`);
    const code = `NGX-AWD-${hash}`;
    const qrText = `NG3GRIDX VERIFY | ${code} | ${t.referenceCode} | Winner: ${t.awardedContractorName || 'TBD'} | NGN ${t.awardedValue || t.estimatedValue}`;
    return { code, qrText };
  }, [payload]);

  useEffect(() => {
    if (!open || !verificationMeta) return;
    let active = true;
    void QRCode.toDataURL(verificationMeta.qrText, {
      width: 180,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, verificationMeta]);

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

  if (!open || !payload || !verificationMeta) return null;

  const isIpc = payload.kind === 'ipc';
  const grossAmount = isIpc ? Number(payload.certificate.amount || 0) : 0;
  const retention = grossAmount * 0.05;
  const wht = grossAmount * 0.05;
  const vat = grossAmount * 0.075;
  const netPayable = grossAmount - retention - wht + vat;

  const content = (
    <div
      id="portfolio-pdf-brief-portal"
      className="fixed inset-0 z-[85] bg-slate-950/75 backdrop-blur-[2px] overflow-y-auto p-3 sm:p-6 flex items-start justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Printable QR-Verified Certificate"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[794px] bg-white rounded-xl shadow-2xl overflow-hidden my-auto border border-slate-200">
        {/* Toolbar (hidden when printing) */}
        <div className="px-5 py-3 bg-slate-950 text-white flex items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <ShieldCheck className="w-4 h-4 text-amber-400" />
            <span>
              {isIpc ? 'QR-Stamped Payment Certificate (IPC)' : 'QR-Stamped Contract Award Letter'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print / Save A4 PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close certificate preview"
              className="p-1.5 text-slate-300 hover:text-white rounded-md cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable A4 Certificate Body */}
        <div className="p-8 sm:p-10 space-y-7 bg-white text-slate-900">
          {/* Letterhead */}
          <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-slate-950">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded bg-slate-950 text-amber-400 font-display font-bold text-xs flex items-center justify-center">
                  NG
                </div>
                <span className="text-lg font-display font-bold tracking-tight text-slate-950">
                  {payload.orgName}
                </span>
              </div>
              <p className="text-xs uppercase tracking-[0.14em] font-semibold text-amber-800 pt-1">
                {isIpc ? 'Official Interim Payment Certificate' : 'Official Notification of Contract Award'}
              </p>
              <h1 className="text-2xl font-display font-bold text-slate-950">
                {isIpc
                  ? payload.certificate.certificateNumber
                  : payload.tender.awardReference || payload.tender.referenceCode}
              </h1>
            </div>

            <div className="text-right shrink-0 space-y-1.5">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt={`QR verification code ${verificationMeta.code}`}
                  className="w-24 h-24 border border-slate-200 rounded p-1 ml-auto bg-white"
                />
              )}
              <div className="font-mono text-[10px] font-semibold text-slate-700">
                {verificationMeta.code}
              </div>
              <div className="text-[10px] text-slate-500">Scan to verify digest</div>
            </div>
          </div>

          {isIpc ? (
            <>
              {/* IPC Details */}
              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div className="space-y-1">
                  <div className="text-slate-500 font-semibold uppercase text-[10px]">Project</div>
                  <div className="font-semibold text-slate-900">
                    {payload.project?.name || payload.certificate.projectId}
                  </div>
                  <div className="text-slate-600">
                    {payload.project?.code ? `Code: ${payload.project.code}` : ''}
                    {payload.project?.state ? ` · ${payload.project.state}` : ''}
                  </div>
                </div>
                <div className="space-y-1 sm:text-right">
                  <div className="text-slate-500 font-semibold uppercase text-[10px]">Submission &amp; Status</div>
                  <div className="font-mono text-slate-900">
                    Date: {payload.certificate.submissionDate}
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {payload.certificate.approvalStatus} · {payload.certificate.paymentStatus}
                  </div>
                </div>
              </div>

              {/* Financial Breakdown Table */}
              <table className="w-full text-sm border border-slate-200 border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-left text-xs uppercase tracking-wide text-slate-600">
                    <th className="py-2.5 px-4 border-b border-slate-200">Description</th>
                    <th className="py-2.5 px-4 border-b border-slate-200 text-right">Rate</th>
                    <th className="py-2.5 px-4 border-b border-slate-200 text-right">Amount (NGN)</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums font-mono text-xs">
                  <tr>
                    <td className="py-2.5 px-4 border-b border-slate-100 font-sans font-semibold text-slate-900">
                      Gross Certified Valuation Amount
                    </td>
                    <td className="py-2.5 px-4 border-b border-slate-100 text-right text-slate-500">—</td>
                    <td className="py-2.5 px-4 border-b border-slate-100 text-right font-semibold text-slate-900">
                      {formatNaira(grossAmount)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 border-b border-slate-100 font-sans text-slate-700">
                      Less: Retention Deduction
                    </td>
                    <td className="py-2.5 px-4 border-b border-slate-100 text-right text-slate-500">5.0%</td>
                    <td className="py-2.5 px-4 border-b border-slate-100 text-right text-red-700">
                      -{formatNaira(retention)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 border-b border-slate-100 font-sans text-slate-700">
                      Less: Withholding Tax (WHT)
                    </td>
                    <td className="py-2.5 px-4 border-b border-slate-100 text-right text-slate-500">5.0%</td>
                    <td className="py-2.5 px-4 border-b border-slate-100 text-right text-red-700">
                      -{formatNaira(wht)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-4 border-b border-slate-200 font-sans text-slate-700">
                      Add: Value Added Tax (VAT)
                    </td>
                    <td className="py-2.5 px-4 border-b border-slate-200 text-right text-slate-500">7.5%</td>
                    <td className="py-2.5 px-4 border-b border-slate-200 text-right text-emerald-800">
                      +{formatNaira(vat)}
                    </td>
                  </tr>
                  <tr className="bg-slate-950 text-white">
                    <td className="py-3 px-4 font-sans font-bold text-sm" colSpan={2}>
                      Estimated Net Payable to Contractor
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-sm text-amber-400">
                      {formatNaira(netPayable)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {payload.certificate.notes && (
                <div className="text-xs text-slate-700 border-t border-slate-100 pt-3">
                  <span className="font-semibold text-slate-900">Certification Notes: </span>
                  {payload.certificate.notes}
                </div>
              )}
            </>
          ) : (
            <>
              {/* Contract Award Body */}
              <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
                <p>
                  This certifies that following technical and financial evaluation under reference{' '}
                  <strong className="font-mono text-slate-950">{payload.tender.referenceCode}</strong>, approval has been granted to award the contract below:
                </p>

                <table className="w-full text-xs border border-slate-200 border-collapse">
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600 w-48">Contract Title</td>
                      <td className="py-2.5 px-4 font-semibold text-slate-950">{payload.tender.title}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">Client / MDA</td>
                      <td className="py-2.5 px-4 text-slate-900">{payload.tender.clientMda}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">Awarded Contractor</td>
                      <td className="py-2.5 px-4 font-bold text-slate-950">
                        {payload.tender.awardedContractorName || 'Pending Designation'}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">Awarded Contract Sum</td>
                      <td className="py-2.5 px-4 font-mono font-bold text-slate-950 tabular-nums">
                        {formatNaira(payload.tender.awardedValue ?? payload.tender.estimatedValue)}
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">Location</td>
                      <td className="py-2.5 px-4 text-slate-900">
                        {payload.tender.location} ({payload.tender.lga}, {payload.tender.state})
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-4 bg-slate-50 font-semibold text-slate-600">Approved By / Date</td>
                      <td className="py-2.5 px-4 text-slate-900">
                        {payload.tender.awardedByName || 'Approving Authority'} ·{' '}
                        {payload.tender.awardedAt ? payload.tender.awardedAt.slice(0, 10) : new Date().toISOString().slice(0, 10)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Signatory Lines */}
          <div className="grid grid-cols-3 gap-6 pt-10 text-xs">
            <div className="border-t border-slate-400 pt-2">
              <div className="font-semibold text-slate-900">
                {isIpc ? 'Quantity Surveyor' : 'Procurement Officer'}
              </div>
              <div className="text-[10px] text-slate-500">Prepared &amp; Verified</div>
            </div>
            <div className="border-t border-slate-400 pt-2">
              <div className="font-semibold text-slate-900">
                {isIpc ? 'Finance Director' : 'Accounting Officer'}
              </div>
              <div className="text-[10px] text-slate-500">Reviewed &amp; Cleared</div>
            </div>
            <div className="border-t border-slate-400 pt-2">
              <div className="font-semibold text-slate-900">Approving Executive</div>
              <div className="text-[10px] text-slate-500">Authorized Signatory</div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500 font-mono">
            <span>Verification Digest: {verificationMeta.code}</span>
            <span>Generated by NG3GRIDX · {new Date().toISOString().slice(0, 10)}</span>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

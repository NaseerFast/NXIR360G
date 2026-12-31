import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Gavel,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { DemoSoftGateAction } from '../services/demoSandboxService';

interface DemoSoftGateModalProps {
  open: boolean;
  action: DemoSoftGateAction | null;
  contextLabel?: string;
  defaultOrganisation?: string;
  onClose: () => void;
  onCreateAccount: () => void;
  onSubmitPilotRequest: (payload: {
    action: DemoSoftGateAction;
    workEmail: string;
    organisation: string;
    note?: string;
  }) => Promise<boolean>;
}

const ACTION_COPY: Record<
  DemoSoftGateAction,
  {
    badge: string;
    title: string;
    description: string;
    ctaLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  export_pdf_brief: {
    badge: 'Pilot Feature',
    title: 'Unlock Branded A4 PDF Brief Exports',
    description:
      'In a live workspace, NG3GRIDX generates board-ready A4 executive briefs with your organization letterhead, verified site photos, and live progress figures. Request a pilot or create your workspace account to export live briefs.',
    ctaLabel: 'Request Pilot Export',
    icon: FileText,
  },
  award_contract: {
    badge: 'Live Governance Action',
    title: 'Contract Award & Project Handover',
    description:
      'Awarding a contract and auto-provisioning a live delivery workspace writes an auditable governance record and notifies the winning vendor. Start a pilot or create a real workspace to run live awards.',
    ctaLabel: 'Request Procurement Pilot',
    icon: Gavel,
  },
  create_real_account: {
    badge: 'Ready to Deploy',
    title: 'Create Your NG3GRIDX Workspace',
    description:
      'Leave the sandbox and launch an isolated organization workspace with real user roles, cloud-synced field evidence, and full tender-to-delivery governance — or share your work email for a guided pilot setup.',
    ctaLabel: 'Request Guided Pilot',
    icon: UserPlus,
  },
};

export function DemoSoftGateModal({
  open,
  action,
  contextLabel,
  defaultOrganisation = '',
  onClose,
  onCreateAccount,
  onSubmitPilotRequest,
}: DemoSoftGateModalProps) {
  const [workEmail, setWorkEmail] = useState('');
  const [organisation, setOrganisation] = useState(defaultOrganisation);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setSubmitted(false);
    if (defaultOrganisation && !organisation) {
      setOrganisation(defaultOrganisation);
    }
  }, [open, action, defaultOrganisation, organisation]);

  useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', onKeyDown);
      }
    };
  }, [open, onClose]);

  if (!open || !action) return null;

  const copy = ACTION_COPY[action] || ACTION_COPY.create_real_account;
  const Icon = copy.icon;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleanEmail = workEmail.trim().toLowerCase();
    const cleanOrg = organisation.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid work email address.');
      return;
    }
    if (cleanOrg.length < 2) {
      setErrorMsg('Please enter your organization or company name.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitPilotRequest({
        action,
        workEmail: cleanEmail,
        organisation: cleanOrg,
        note: note.trim() || undefined,
      });
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-soft-gate-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl p-5 sm:p-6 space-y-4 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <span className="inline-block text-[10px] font-semibold uppercase tracking-wider text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                {copy.badge}
              </span>
              <h2
                id="demo-soft-gate-title"
                className="text-base sm:text-lg font-display font-bold text-slate-900 leading-snug"
              >
                {copy.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pilot request dialog"
            className="p-1.5 text-slate-400 hover:text-slate-800 hover:bg-slate-100 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
          {copy.description}
        </p>

        {contextLabel && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-700">
            <span className="font-semibold text-slate-900">Selected action:</span> {contextLabel}
          </div>
        )}

        {submitted ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-emerald-900">
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
              <div className="space-y-1">
                <div className="text-sm font-semibold">Pilot request received</div>
                <p className="text-xs leading-relaxed text-emerald-800">
                  Thanks — we recorded your interest for <span className="font-semibold">{organisation.trim()}</span>. You can keep exploring the sandbox freely or create a real workspace account right away.
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-9 px-3 text-xs font-semibold text-slate-800 bg-white border border-emerald-300 hover:bg-emerald-100/60 rounded-lg cursor-pointer"
              >
                Continue in Sandbox
              </button>
              <button
                type="button"
                onClick={onCreateAccount}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <span>Create Real Account</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3" noValidate>
            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900"
              >
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="soft-gate-email"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Work Email *
                </label>
                <input
                  id="soft-gate-email"
                  type="email"
                  required
                  value={workEmail}
                  onChange={(e) => setWorkEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-700"
                />
              </div>
              <div>
                <label
                  htmlFor="soft-gate-org"
                  className="block text-[11px] font-semibold text-slate-700 mb-1"
                >
                  Organization *
                </label>
                <input
                  id="soft-gate-org"
                  type="text"
                  required
                  value={organisation}
                  onChange={(e) => setOrganisation(e.target.value)}
                  placeholder="Ministry, Developer, or Contractor"
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-700"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="soft-gate-note"
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Optional Note
              </label>
              <textarea
                id="soft-gate-note"
                rows={2}
                maxLength={600}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Number of active sites, preferred timeline, or questions..."
                className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-700"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <span>{submitting ? 'Sending...' : copy.ctaLabel}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 h-9 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
              >
                Continue in Sandbox
              </button>
              <button
                type="button"
                onClick={onCreateAccount}
                className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Create Real Account</span>
              </button>
            </div>
          </form>
        )}

        <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-0.5">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>No card required. Your sandbox stays open while you decide.</span>
        </div>
      </div>
    </div>
  );
}

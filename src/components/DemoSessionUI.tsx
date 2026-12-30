import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Compass,
  Copy,
  LogOut,
  MailPlus,
  Play,
  Send,
  ShieldCheck,
  Timer,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import type { DemoAccessRequest, DemoSession, UserRole } from '../types';
import {
  DEMO_EXPIRED_MESSAGE,
  DEMO_FIXED_DURATION_MINUTES,
} from '../services/demoAccessService';

export const DEMO_DURATION_OPTIONS = [60] as const;
export type DemoDurationOption = (typeof DEMO_DURATION_OPTIONS)[number];

export const DEMO_ROLE_OPTIONS: { role: UserRole; label: string }[] = [
  { role: 'Executive', label: 'Executive' },
  { role: 'Project Manager', label: 'Project Manager' },
  { role: 'Site Engineer', label: 'Site Engineer' },
  { role: 'Consultant', label: 'Consultant' },
  { role: 'Finance', label: 'Finance' },
  { role: 'Quantity Surveyor', label: 'Quantity Surveyor' },
  { role: 'HSE Officer', label: 'HSE Officer' },
  { role: 'Subcontractor', label: 'Subcontractor' },
  { role: 'External Auditor', label: 'External Auditor' },
  { role: 'QA/QC Inspector', label: 'QA/QC Inspector' },
  { role: 'Document Controller', label: 'Document Controller' },
  { role: 'Procurement Officer', label: 'Procurement Officer' },
  { role: 'Administrator', label: 'Administrator' },
];

export function formatDemoClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function buildDemoShareUrl(minutes: number = DEMO_FIXED_DURATION_MINUTES, role: UserRole = 'Executive'): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('demo', '1');
  url.searchParams.set('minutes', String(minutes || DEMO_FIXED_DURATION_MINUTES));
  url.searchParams.set('role', role);
  return url.toString();
}

export function DemoLauncherCard({
  onStartDemo,
}: {
  onStartDemo: (minutes: number, role: UserRole) => void;
}) {
  const [role, setRole] = useState<UserRole>('Executive');
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => buildDemoShareUrl(DEMO_FIXED_DURATION_MINUTES, role), [role]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
            <Timer className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-900">60-Minute Client Demo</h3>
            <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
              Server-timed sandbox with sample multi-state projects. No live organization data affected.
            </p>
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="demo-role" className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
          Start as role
        </label>
        <select
          id="demo-role"
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
          className="w-full h-9 px-2.5 text-xs font-semibold text-slate-900 bg-white border border-amber-300/80 rounded-lg focus:outline-none focus:border-amber-600 cursor-pointer"
        >
          {DEMO_ROLE_OPTIONS.map((opt) => (
            <option key={opt.role} value={opt.role}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStartDemo(DEMO_FIXED_DURATION_MINUTES, role)}
          className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Launch 60m Demo
        </button>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          title="Copy shareable 60-minute demo link for a client"
          aria-label="Copy shareable 60-minute demo link"
          className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-white hover:bg-amber-100/70 text-slate-800 border border-amber-300 text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Copy Link'}</span>
        </button>
      </div>
    </div>
  );
}

export function DemoSessionBar({
  remainingSeconds,
  activeRole,
  sessionId,
  isAdminPreview,
  onSwitchRole,
  onEndDemo,
  tourOpen,
  onToggleTour,
}: {
  remainingSeconds: number;
  activeRole: UserRole;
  sessionId?: string | null;
  isAdminPreview?: boolean;
  onSwitchRole: (role: UserRole) => void;
  onEndDemo: () => void;
  tourOpen?: boolean;
  onToggleTour?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isCritical = remainingSeconds <= 120;
  const isWarning = !isCritical && remainingSeconds <= 300;

  const handleCopyCurrent = async () => {
    try {
      await navigator.clipboard.writeText(buildDemoShareUrl(DEMO_FIXED_DURATION_MINUTES, activeRole));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Demo session countdown and controls"
      className={`border-b px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print transition-colors ${
        isCritical
          ? 'bg-red-950 border-red-800 text-red-50'
          : isWarning
          ? 'bg-amber-950 border-amber-700 text-amber-50'
          : 'bg-slate-900 border-slate-800 text-slate-100'
      }`}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <span
          className={`inline-flex items-center gap-1.5 font-mono font-bold tabular-nums px-2 py-0.5 rounded border text-[11px] ${
            isCritical
              ? 'bg-red-900 border-red-500 text-red-50'
              : isWarning
              ? 'bg-amber-800 border-amber-400 text-amber-100'
              : 'bg-amber-600/20 border-amber-500/60 text-amber-300'
          }`}
          title="Authoritative server-synchronized time remaining"
        >
          <Clock className="w-3 h-3" />
          {formatDemoClock(remainingSeconds)}
        </span>
        <span className="font-semibold truncate">
          {isAdminPreview ? 'Admin Demo Preview' : '60-Min Demo Access'}
          {sessionId && !isAdminPreview && (
            <span className="hidden sm:inline font-mono font-normal text-slate-300 ml-1.5 text-[11px]">
              · {sessionId}
            </span>
          )}
          <span className="hidden xl:inline font-normal text-slate-300">
            {' '}
            · {isCritical ? 'Expiring soon' : 'Isolated preview sandbox'}
          </span>
        </span>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
          <UserCog className="w-3.5 h-3.5 hidden sm:inline" />
          <span className="sr-only">Switch demo role</span>
          <select
            value={activeRole}
            onChange={(e) => onSwitchRole(e.target.value as UserRole)}
            aria-label="Switch demo role"
            className="h-7 px-2 text-[11px] font-semibold bg-slate-800 border border-slate-600 text-white rounded-md focus:outline-none focus:border-amber-400 cursor-pointer"
          >
            {DEMO_ROLE_OPTIONS.map((opt) => (
              <option key={opt.role} value={opt.role}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {onToggleTour && (
          <button
            type="button"
            onClick={onToggleTour}
            aria-pressed={Boolean(tourOpen)}
            className={`h-7 inline-flex items-center gap-1 px-2 text-[11px] font-semibold border rounded-md cursor-pointer whitespace-nowrap ${
              tourOpen
                ? 'bg-amber-600 border-amber-500 text-white'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-amber-300'
            }`}
            title="Show or hide the guided demo walkthrough"
          >
            <Compass className="w-3 h-3" />
            Tour
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleCopyCurrent()}
          className="hidden sm:inline-flex h-7 items-center gap-1 px-2 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 rounded-md cursor-pointer whitespace-nowrap"
          title="Copy shareable 60-minute demo link"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Share'}
        </button>

        <button
          type="button"
          onClick={onEndDemo}
          className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-semibold bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-md cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3 h-3" />
          {isAdminPreview ? 'Exit Preview' : 'Sign Out'}
        </button>
      </div>
    </div>
  );
}

export function DemoExpiredModal({
  open,
  expiredSession,
  visitorRequests = [],
  onSubmitRequest,
  onRegisterAnotherEmail,
  onExitToLogin,
}: {
  open: boolean;
  expiredSession: DemoSession | null;
  visitorRequests?: DemoAccessRequest[];
  onSubmitRequest: (payload: { reason: string; requestedDurationMinutes: number }) => Promise<boolean>;
  onRegisterAnotherEmail: () => Promise<void> | void;
  onExitToLogin: () => void;
}) {
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [reason, setReason] = useState('');
  const [requestedDurationMinutes, setRequestedDurationMinutes] = useState(60);
  const [submitting, setSubmitting] = useState(false);
  const [submittedOk, setSubmittedOk] = useState(false);

  if (!open) return null;

  const hasPending = visitorRequests.some((r) => r.status === 'Pending');
  const latestRequest = visitorRequests[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) return;
    setSubmitting(true);
    try {
      const ok = await onSubmitRequest({ reason, requestedDurationMinutes });
      if (ok) {
        setSubmittedOk(true);
        setShowRequestForm(false);
        setReason('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="demo-expired-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl shadow-xl p-6 sm:p-7 space-y-5 my-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-red-50 border border-red-200 text-red-700 flex items-center justify-center shrink-0">
              <Timer className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h2 id="demo-expired-title" className="text-lg font-display font-bold text-slate-900">
                Demo Session Expired
              </h2>
              <p className="text-xs text-slate-700 leading-relaxed">
                {DEMO_EXPIRED_MESSAGE}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onExitToLogin}
            aria-label="Close expired notice"
            className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {expiredSession && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Session ID</div>
              <div className="font-mono font-bold text-slate-900 mt-0.5">{expiredSession.sessionId}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Account</div>
              <div className="font-mono text-slate-800 truncate mt-0.5">{expiredSession.email}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Demo Status</div>
              <div className="font-semibold text-red-700 capitalize mt-0.5">{expiredSession.status}</div>
            </div>
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Expired At</div>
              <div className="font-mono text-slate-700 mt-0.5">
                {new Date(expiredSession.expiredAtMs || expiredSession.expiresAtMs).toLocaleString()}
              </div>
            </div>
          </div>
        )}

        {expiredSession?.lastNoticeMessage && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${
              expiredSession.lastNoticeTone === 'rejected' || expiredSession.lastNoticeTone === 'revoked'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <span className="font-semibold">Admin update: </span>
            {expiredSession.lastNoticeMessage}
          </div>
        )}

        {(submittedOk || latestRequest) && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-800 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">Latest Access Request</span>
              <span
                className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                  latestRequest?.status === 'Approved'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : latestRequest?.status === 'Rejected'
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                {latestRequest?.status || 'Pending'}
              </span>
            </div>
            {latestRequest?.adminNote && (
              <p className="text-[11px] text-slate-600">{latestRequest.adminNote}</p>
            )}
            {(submittedOk || hasPending) && (
              <p className="text-[11px] text-slate-500">
                Once an administrator approves your request, sign back in with the same email to resume immediately.
              </p>
            )}
          </div>
        )}

        {showRequestForm && (
          <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <MailPlus className="w-3.5 h-3.5 text-amber-700" />
                Request Additional Demo Access
              </h3>
              <button
                type="button"
                onClick={() => setShowRequestForm(false)}
                className="text-[11px] text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  readOnly
                  value={expiredSession?.email || ''}
                  className="w-full h-9 px-2.5 text-xs bg-slate-100 border border-slate-300 rounded-lg text-slate-700 font-mono"
                />
              </div>
              <div>
                <label htmlFor="req-duration" className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
                  Additional Time Needed
                </label>
                <select
                  id="req-duration"
                  value={requestedDurationMinutes}
                  onChange={(e) => setRequestedDurationMinutes(Number(e.target.value))}
                  className="w-full h-9 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg"
                >
                  <option value={30}>+30 minutes</option>
                  <option value={60}>+60 minutes</option>
                  <option value={120}>+2 hours</option>
                  <option value={240}>+4 hours</option>
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="req-reason" className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
                Reason for Extension *
              </label>
              <textarea
                id="req-reason"
                required
                minLength={5}
                maxLength={1000}
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Preparing a walkthrough for our civil engineering partners and need more time to review the GIS map and PDF brief."
                className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
              />
            </div>
            <button
              type="submit"
              disabled={submitting || reason.trim().length < 5}
              className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Submitting Request...' : 'Submit Access Request'}
            </button>
          </form>
        )}

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-start gap-2 text-[11px] text-slate-600">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>Protected workspace data is locked at the server level. Refreshing or signing back in will not reset an expired timer.</span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          {!showRequestForm && !hasPending && !submittedOk && expiredSession && (
            <button
              type="button"
              onClick={() => setShowRequestForm(true)}
              className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 cursor-pointer"
            >
              <MailPlus className="w-3.5 h-3.5" />
              Request Additional Access
            </button>
          )}
          <button
            type="button"
            onClick={() => void onRegisterAnotherEmail()}
            className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            Register with Another Email
          </button>
        </div>
        <button
          type="button"
          onClick={onExitToLogin}
          className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
        >
          Back to Sign In
        </button>
      </div>
    </div>
  );
}

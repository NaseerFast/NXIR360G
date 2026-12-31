import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Landmark,
  LogOut,
  Play,
  RotateCcw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import type { DemoAccessRequest, DemoSession, TenantSector, UserRole } from '../types';
import {
  buildDemoShareUrl as buildSandboxShareUrl,
  formatProspectLabel,
  type DemoTrackId,
} from '../services/demoSandboxService';
import { ConfirmDialog } from './ui/Primitives';

export const DEMO_DURATION_OPTIONS = [15, 30, 60] as const;
export type DemoDurationOption = (typeof DEMO_DURATION_OPTIONS)[number];

export const DEMO_ROLE_OPTIONS: { role: UserRole; label: string }[] = [
  { role: 'Administrator', label: 'Administrator (Demo)' },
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

export function buildDemoShareUrl(
  track: DemoTrackId = 'executive',
  sector: TenantSector = 'GOVERNMENT',
  ref?: string | null
): string {
  return buildSandboxShareUrl({ track, sector, ref });
}

export function DemoLauncherCard({
  onStartDemo,
}: {
  onStartDemo: (trackId: DemoTrackId, sector: TenantSector) => void;
}) {
  const [sector, setSector] = useState<TenantSector>('GOVERNMENT');
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => buildSandboxShareUrl({ track: 'executive', sector }), [sector]);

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
      <div>
        <h3 className="text-xs font-bold text-slate-900">Timed Demo Administrator Access</h3>
        <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
          Full workspace features in an isolated sandbox — separate from the platform Super Admin console.
        </p>
      </div>

      <div>
        <label htmlFor="demo-card-sector" className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
          Sector mode
        </label>
        <select
          id="demo-card-sector"
          value={sector}
          onChange={(e) => setSector(e.target.value as TenantSector)}
          className="w-full h-9 px-2 text-xs font-semibold text-slate-900 bg-white border border-amber-300/80 rounded-lg focus:outline-none focus:border-amber-600 cursor-pointer"
        >
          <option value="GOVERNMENT">Government</option>
          <option value="PRIVATE">Private</option>
        </select>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStartDemo('executive', sector)}
          className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Start Timed Demo
        </button>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-white hover:bg-amber-100/70 text-slate-800 border border-amber-300 text-xs font-semibold rounded-lg transition-colors cursor-pointer shrink-0"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? 'Copied' : 'Share'}</span>
        </button>
      </div>
    </div>
  );
}

export function DemoSessionBar({
  activeSector,
  refSlug,
  remainingSeconds,
  visitorName,
  isAdminPreview,
  onSwitchSector,
  onResetDemo,
  onCreateAccount,
  onEndDemo,
}: {
  activeTrack?: DemoTrackId;
  activeRole?: UserRole;
  activeSector: TenantSector;
  refSlug?: string | null;
  remainingSeconds?: number;
  visitorName?: string | null;
  isAdminPreview?: boolean;
  checklistOpen?: boolean;
  onToggleChecklist?: () => void;
  onSwitchTrack?: (trackId: DemoTrackId) => void;
  onSwitchRole?: (role: UserRole) => void;
  onSwitchSector: (sector: TenantSector) => void;
  onResetDemo: () => void;
  onCreateAccount: () => void;
  onEndDemo: () => void;
}) {
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const prospectLabel = formatProspectLabel(refSlug);
  const showTimer = typeof remainingSeconds === 'number' && remainingSeconds > 0 && !isAdminPreview;
  const isCritical = showTimer && remainingSeconds <= 300;
  const isLow = showTimer && remainingSeconds > 300 && remainingSeconds <= 600;

  return (
    <>
      <div
        role="region"
        aria-label="Timed demo session controls"
        className="bg-slate-950 border-b border-slate-800 text-slate-100 px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print"
      >
        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
          <span className="text-[11px] font-semibold text-amber-400 whitespace-nowrap">
            {isAdminPreview ? 'Admin Preview' : 'Demo Administrator'}
          </span>

          {showTimer && (
            <span
              className={`inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded border whitespace-nowrap ${
                isCritical
                  ? 'bg-red-950/80 border-red-500/60 text-red-200'
                  : isLow
                  ? 'bg-amber-950/80 border-amber-500/60 text-amber-200'
                  : 'bg-slate-900 border-slate-700 text-slate-100'
              }`}
              title="Time remaining in this demo session"
            >
              <Clock className="w-3 h-3" />
              {formatDemoClock(remainingSeconds)} left
            </span>
          )}

          {(visitorName || prospectLabel) && (
            <span className="hidden md:inline text-[11px] text-slate-400 truncate max-w-[220px]">
              · {visitorName || prospectLabel}
            </span>
          )}

          <span className="hidden lg:inline text-[11px] text-slate-500 whitespace-nowrap">
            · Sandbox data · Master Admin excluded
          </span>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* GOVERNMENT / PRIVATE Sector Toggle */}
          <div
            className="inline-flex items-center bg-slate-900 border border-slate-700 rounded-md p-0.5"
            aria-label="Sector terminology switcher"
          >
            <button
              type="button"
              onClick={() => onSwitchSector('GOVERNMENT')}
              aria-pressed={activeSector === 'GOVERNMENT'}
              title="Switch to Government / Public MDA terminology"
              className={`h-6 inline-flex items-center gap-1 px-2 text-[10px] font-semibold rounded cursor-pointer whitespace-nowrap ${
                activeSector === 'GOVERNMENT'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Landmark className="w-3 h-3" />
              <span className="hidden sm:inline">GOV</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchSector('PRIVATE')}
              aria-pressed={activeSector === 'PRIVATE'}
              title="Switch to Private Developer / Contractor terminology"
              className={`h-6 inline-flex items-center gap-1 px-2 text-[10px] font-semibold rounded cursor-pointer whitespace-nowrap ${
                activeSector === 'PRIVATE'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Building2 className="w-3 h-3" />
              <span className="hidden sm:inline">PRIV</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-md cursor-pointer whitespace-nowrap"
            title="Restore clean sandbox sample data"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden md:inline">Reset Demo</span>
          </button>

          {!isAdminPreview && (
            <button
              type="button"
              onClick={onCreateAccount}
              className="hidden sm:inline-flex h-7 items-center gap-1 px-2.5 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-md cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3 h-3" />
              Create Account
            </button>
          )}

          <button
            type="button"
            onClick={onEndDemo}
            className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-semibold bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-md cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3 h-3" />
            <span className="hidden sm:inline">{isAdminPreview ? 'Exit Preview' : 'Exit Demo'}</span>
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset Sandbox Data?"
        message="This restores all sample projects, reports, payments, and bids to the clean baseline state. Your live workspace is never affected."
        confirmLabel="Reset Demo"
        onCancel={() => setConfirmResetOpen(false)}
        onConfirm={() => {
          setConfirmResetOpen(false);
          onResetDemo();
        }}
      />
    </>
  );
}

export function DemoExpiredModal({
  open,
  visitorName,
  visitorEmail,
  visitorOrganisation,
  durationMinutes,
  onCreateAccount,
  onRequestExtension,
  onExitToLogin,
}: {
  open: boolean;
  expiredSession?: DemoSession | null;
  visitorRequests?: DemoAccessRequest[];
  visitorName?: string | null;
  visitorEmail?: string | null;
  visitorOrganisation?: string | null;
  durationMinutes?: number;
  onCreateAccount?: () => void;
  onRequestExtension?: (note: string) => Promise<boolean>;
  onSubmitRequest?: (payload: { reason: string; requestedDurationMinutes: number }) => Promise<boolean>;
  onRegisterAnotherEmail?: () => Promise<void> | void;
  onExitToLogin: () => void;
}) {
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  if (!open) return null;

  const handleRequestMoreTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onRequestExtension) return;
    setSending(true);
    try {
      await onRequestExtension(note.trim() || 'Requested extended timed demo access.');
      setSent(true);
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] bg-slate-950/80 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="demo-expired-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-2xl p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2
              id="demo-expired-title"
              className="text-lg font-display font-bold text-slate-950 leading-snug"
            >
              Your timed demo has ended
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {visitorName ? `Thanks for exploring NG3GRIDX, ${visitorName}. ` : 'Thanks for exploring NG3GRIDX. '}
              Your {durationMinutes ? `${durationMinutes}-minute` : 'timed'} Demo Administrator session is complete.
            </p>
          </div>
        </div>

        {sent ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            <span>
              Extension request sent{visitorEmail ? ` for ${visitorEmail}` : ''}. Our team will follow up shortly.
            </span>
          </div>
        ) : (
          onRequestExtension && (
            <form onSubmit={handleRequestMoreTime} className="space-y-2.5 pt-1 border-t border-slate-100">
              <label
                htmlFor="demo-ext-note"
                className="block text-xs font-semibold text-slate-700"
              >
                Need more time? Request an extended walkthrough
              </label>
              <textarea
                id="demo-ext-note"
                rows={2}
                maxLength={400}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={`Optional note${visitorOrganisation ? ` for ${visitorOrganisation}` : ''}...`}
                className="w-full p-2.5 text-xs bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
              <button
                type="submit"
                disabled={sending}
                className="w-full h-9 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {sending ? 'Sending request...' : 'Request Extended Demo'}
              </button>
            </form>
          )
        )}

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
          {onCreateAccount && (
            <button
              type="button"
              onClick={onCreateAccount}
              className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
            >
              <span>Create Real Account</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onExitToLogin}
            className="flex-1 h-10 px-4 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer"
          >
            Back to Sign In
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          <span>No live client data was modified during your demo.</span>
        </div>
      </div>
    </div>
  );
}

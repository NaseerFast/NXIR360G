import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckSquare,
  Copy,
  Landmark,
  LogOut,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import type { DemoAccessRequest, DemoSession, TenantSector, UserRole } from '../types';
import { DEMO_EXPIRED_MESSAGE } from '../services/demoAccessService';
import {
  DEMO_TRACKS,
  buildDemoShareUrl as buildSandboxShareUrl,
  formatProspectLabel,
  getDemoTrackConfig,
  type DemoTrackId,
} from '../services/demoSandboxService';
import { ConfirmDialog } from './ui/Primitives';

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
  const [track, setTrack] = useState<DemoTrackId>('executive');
  const [sector, setSector] = useState<TenantSector>('GOVERNMENT');
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => buildSandboxShareUrl({ track, sector }), [track, sector]);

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
      <div className="flex items-start gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-xs font-bold text-slate-900">Instant Interactive Sandbox</h3>
          <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
            Explore 4 scenario tracks with no login required. Local resets keep live workspaces untouched.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor="demo-card-track" className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
            Scenario track
          </label>
          <select
            id="demo-card-track"
            value={track}
            onChange={(e) => setTrack(e.target.value as DemoTrackId)}
            className="w-full h-9 px-2 text-xs font-semibold text-slate-900 bg-white border border-amber-300/80 rounded-lg focus:outline-none focus:border-amber-600 cursor-pointer"
          >
            {DEMO_TRACKS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.shortLabel}
              </option>
            ))}
          </select>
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
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStartDemo(track, sector)}
          className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Try Sandbox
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
  activeTrack,
  activeRole,
  activeSector,
  refSlug,
  isAdminPreview,
  checklistOpen,
  onToggleChecklist,
  onSwitchTrack,
  onSwitchRole,
  onSwitchSector,
  onResetDemo,
  onCreateAccount,
  onEndDemo,
}: {
  activeTrack: DemoTrackId;
  activeRole: UserRole;
  activeSector: TenantSector;
  refSlug?: string | null;
  isAdminPreview?: boolean;
  checklistOpen?: boolean;
  onToggleChecklist?: () => void;
  onSwitchTrack: (trackId: DemoTrackId) => void;
  onSwitchRole: (role: UserRole) => void;
  onSwitchSector: (sector: TenantSector) => void;
  onResetDemo: () => void;
  onCreateAccount: () => void;
  onEndDemo: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const trackConfig = getDemoTrackConfig(activeTrack);
  const prospectLabel = formatProspectLabel(refSlug);
  const switchableRoles = trackConfig.switchableRoles || [];

  const handleCopyCurrent = async () => {
    try {
      await navigator.clipboard.writeText(
        buildSandboxShareUrl({ track: activeTrack, sector: activeSector, ref: refSlug })
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <div
        role="region"
        aria-label="Interactive sandbox controls"
        className="bg-slate-900 border-b border-slate-800 text-slate-100 px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print"
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <span className="inline-flex items-center gap-1.5 font-semibold px-2 py-0.5 rounded bg-amber-600/20 border border-amber-500/50 text-amber-300 text-[11px] whitespace-nowrap">
            <Sparkles className="w-3 h-3" />
            {isAdminPreview ? 'Admin Preview' : 'Interactive Sandbox'}
          </span>

          {prospectLabel && (
            <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-emerald-300 font-medium truncate max-w-[200px]">
              · Prepared for {prospectLabel}
            </span>
          )}

          {/* 4 Scenario Track Switcher */}
          <div
            className="flex items-center gap-0.5 bg-slate-800/90 border border-slate-700 rounded-md p-0.5 overflow-x-auto max-w-full"
            role="tablist"
            aria-label="Demo scenario tracks"
          >
            {DEMO_TRACKS.map((track) => {
              const selected = track.id === activeTrack;
              return (
                <button
                  key={track.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSwitchTrack(track.id)}
                  className={`h-6 px-2 text-[11px] font-medium rounded whitespace-nowrap cursor-pointer transition-colors ${
                    selected
                      ? 'bg-amber-600 text-white font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700/70'
                  }`}
                >
                  {track.shortLabel}
                </button>
              );
            })}
          </div>

          {/* Sub-role toggle for multi-role tracks (Field Loop & Commercial) */}
          {switchableRoles.length > 1 && (
            <div className="hidden sm:flex items-center gap-0.5 bg-slate-800/70 border border-slate-700 rounded-md p-0.5">
              {switchableRoles.map((roleOpt) => {
                const isActiveRole = roleOpt === activeRole;
                return (
                  <button
                    key={roleOpt}
                    type="button"
                    onClick={() => onSwitchRole(roleOpt)}
                    className={`h-6 px-2 text-[10px] font-semibold rounded whitespace-nowrap cursor-pointer transition-colors ${
                      isActiveRole
                        ? 'bg-white text-slate-900'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {roleOpt}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {/* GOVERNMENT / PRIVATE Sector Toggle */}
          <div
            className="inline-flex items-center bg-slate-800 border border-slate-700 rounded-md p-0.5"
            aria-label="Sector terminology switcher"
          >
            <button
              type="button"
              onClick={() => onSwitchSector('GOVERNMENT')}
              aria-pressed={activeSector === 'GOVERNMENT'}
              title="Switch to Government / Public MDA terminology"
              className={`h-6 inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold rounded cursor-pointer whitespace-nowrap ${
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
              className={`h-6 inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold rounded cursor-pointer whitespace-nowrap ${
                activeSector === 'PRIVATE'
                  ? 'bg-sky-700 text-white'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Building2 className="w-3 h-3" />
              <span className="hidden sm:inline">PRIV</span>
            </button>
          </div>

          {onToggleChecklist && (
            <button
              type="button"
              onClick={onToggleChecklist}
              aria-pressed={Boolean(checklistOpen)}
              className={`h-7 inline-flex items-center gap-1 px-2 text-[11px] font-semibold border rounded-md cursor-pointer whitespace-nowrap ${
                checklistOpen
                  ? 'bg-amber-600 border-amber-500 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-600 text-amber-300'
              }`}
              title="Show or hide the 3-step scenario checklist"
            >
              <CheckSquare className="w-3 h-3" />
              <span className="hidden sm:inline">Steps</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setConfirmResetOpen(true)}
            className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 rounded-md cursor-pointer whitespace-nowrap"
            title="Restore clean sandbox sample data"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden md:inline">Reset Demo</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyCurrent()}
            className="hidden lg:inline-flex h-7 items-center gap-1 px-2 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 rounded-md cursor-pointer whitespace-nowrap"
            title="Copy targeted scenario share link"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Share'}</span>
          </button>

          {!isAdminPreview && (
            <button
              type="button"
              onClick={onCreateAccount}
              className="hidden sm:inline-flex h-7 items-center gap-1 px-2.5 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 border border-amber-500 text-white rounded-md cursor-pointer whitespace-nowrap"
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
        message="This restores all synthetic sample projects, reports, payments, and bids to the clean baseline state. Your live workspace is never affected."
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

/**
 * @deprecated Kept only so archived legacy views compile cleanly. Not mounted in the default demo flow.
 */
export function DemoExpiredModal({
  open,
  expiredSession,
  onExitToLogin,
}: {
  open: boolean;
  expiredSession: DemoSession | null;
  visitorRequests?: DemoAccessRequest[];
  onSubmitRequest?: (payload: { reason: string; requestedDurationMinutes: number }) => Promise<boolean>;
  onRegisterAnotherEmail?: () => Promise<void> | void;
  onExitToLogin: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-display font-bold text-slate-900">Legacy Demo Notice</h2>
          <button
            type="button"
            onClick={onExitToLogin}
            aria-label="Close notice"
            className="text-slate-400 hover:text-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">{DEMO_EXPIRED_MESSAGE}</p>
        {expiredSession && (
          <div className="text-[11px] font-mono text-slate-500">{expiredSession.sessionId}</div>
        )}
        <div className="flex items-center justify-end gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700 mr-auto" />
          <button
            type="button"
            onClick={onExitToLogin}
            className="h-9 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
          >
            Return to Sign In
          </button>
        </div>
      </div>
    </div>
  );
}

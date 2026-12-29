import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Compass,
  Copy,
  LogOut,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Timer,
  UserCog,
} from 'lucide-react';
import type { UserRole } from '../types';

export const DEMO_DURATION_OPTIONS = [15, 30, 60] as const;
export type DemoDurationOption = (typeof DEMO_DURATION_OPTIONS)[number];

export const DEMO_ROLE_OPTIONS: { role: UserRole; label: string }[] = [
  { role: 'Executive', label: 'Executive' },
  { role: 'Project Manager', label: 'Project Manager' },
  { role: 'Site Engineer', label: 'Site Engineer' },
  { role: 'Consultant', label: 'Consultant' },
  { role: 'Finance', label: 'Finance' },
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

export function buildDemoShareUrl(minutes: number, role: UserRole): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('demo', '1');
  url.searchParams.set('minutes', String(minutes));
  url.searchParams.set('role', role);
  return url.toString();
}

export function DemoLauncherCard({
  onStartDemo,
}: {
  onStartDemo: (minutes: number, role: UserRole) => void;
}) {
  const [minutes, setMinutes] = useState<DemoDurationOption>(30);
  const [role, setRole] = useState<UserRole>('Executive');
  const [copied, setCopied] = useState(false);

  const shareUrl = useMemo(() => buildDemoShareUrl(minutes, role), [minutes, role]);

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
            <h3 className="text-xs font-bold text-slate-900">Timed Client Demo</h3>
            <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
              Instant sandbox with sample multi-state projects. No login required and no live data affected.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        <div>
          <label htmlFor="demo-duration" className="block text-[10px] font-semibold uppercase tracking-wide text-slate-600 mb-1">
            Duration
          </label>
          <select
            id="demo-duration"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value) as DemoDurationOption)}
            className="w-full h-9 px-2.5 text-xs font-semibold text-slate-900 bg-white border border-amber-300/80 rounded-lg focus:outline-none focus:border-amber-600 cursor-pointer"
          >
            {DEMO_DURATION_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </select>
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
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onStartDemo(minutes, role)}
          className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          Launch {minutes}m Demo
        </button>
        <button
          type="button"
          onClick={() => void handleCopyLink()}
          title="Copy shareable timed demo link for a client"
          aria-label="Copy shareable timed demo link"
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
  onSwitchRole,
  onExtend,
  onEndDemo,
  tourOpen,
  onToggleTour,
}: {
  remainingSeconds: number;
  activeRole: UserRole;
  onSwitchRole: (role: UserRole) => void;
  onExtend: (extraMinutes: number) => void;
  onEndDemo: () => void;
  tourOpen?: boolean;
  onToggleTour?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const isLow = remainingSeconds <= 120;

  const handleCopyCurrent = async () => {
    const mins = Math.max(15, Math.ceil(remainingSeconds / 60));
    const rounded = mins <= 15 ? 15 : mins <= 30 ? 30 : 60;
    try {
      await navigator.clipboard.writeText(buildDemoShareUrl(rounded, activeRole));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Timed demo session controls"
      className={`border-b px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs no-print transition-colors ${
        isLow
          ? 'bg-red-950 border-red-800 text-red-50'
          : 'bg-slate-900 border-slate-800 text-slate-100'
      }`}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <span
          className={`inline-flex items-center gap-1.5 font-mono font-bold tabular-nums px-2 py-0.5 rounded border text-[11px] ${
            isLow
              ? 'bg-red-900 border-red-600 text-red-100'
              : 'bg-amber-600/20 border-amber-500/60 text-amber-300'
          }`}
        >
          <Clock className="w-3 h-3" />
          {formatDemoClock(remainingSeconds)}
        </span>
        <span className="font-semibold truncate">
          Timed Demo Sandbox
          <span className="hidden md:inline font-normal text-slate-300">
            {' '}
            · Changes stay local to this preview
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
          onClick={() => onExtend(10)}
          className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white rounded-md cursor-pointer whitespace-nowrap"
          title="Add 10 more minutes to this demo session"
        >
          <Plus className="w-3 h-3" />
          10m
        </button>

        <button
          type="button"
          onClick={() => void handleCopyCurrent()}
          className="hidden sm:inline-flex h-7 items-center gap-1 px-2 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 rounded-md cursor-pointer whitespace-nowrap"
          title="Copy shareable demo link"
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
          End
        </button>
      </div>
    </div>
  );
}

export function DemoExpiredModal({
  open,
  durationMinutes,
  onRestart,
  onExitToLogin,
}: {
  open: boolean;
  durationMinutes: number;
  onRestart: (minutes: number, role: UserRole) => void;
  onExitToLogin: () => void;
}) {
  const [selectedMinutes, setSelectedMinutes] = useState<DemoDurationOption>(30);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="demo-expired-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl p-6 sm:p-7 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
            <Timer className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 id="demo-expired-title" className="text-lg font-display font-bold text-slate-900">
              Demo Session Ended
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your {durationMinutes}-minute timed preview of NG3GRIDX has expired and all temporary sandbox data has been cleared.
            </p>
          </div>
        </div>

        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-start gap-2 text-xs text-slate-700">
          <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <span>No live organization records were modified during this demo.</span>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="restart-demo-duration" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
            New session:
          </label>
          <select
            id="restart-demo-duration"
            value={selectedMinutes}
            onChange={(e) => setSelectedMinutes(Number(e.target.value) as DemoDurationOption)}
            className="flex-1 h-9 px-2.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600 cursor-pointer"
          >
            {DEMO_DURATION_OPTIONS.map((m) => (
              <option key={m} value={m}>
                {m} minutes
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onExitToLogin}
            className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Back to Sign In
          </button>
          <button
            type="button"
            onClick={() => onRestart(selectedMinutes, 'Executive')}
            className="flex-1 h-10 inline-flex items-center justify-center gap-1.5 px-4 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restart {selectedMinutes}m Demo
          </button>
        </div>
      </div>
    </div>
  );
}

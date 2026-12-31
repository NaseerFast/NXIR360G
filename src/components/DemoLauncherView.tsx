import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Clock,
  Landmark,
  ShieldCheck,
} from 'lucide-react';
import type { TenantSector } from '../types';
import {
  formatProspectLabel,
  type DemoTrackId,
} from '../services/demoSandboxService';

export const TIMED_DEMO_DURATION_OPTIONS = [15, 30, 60] as const;
export type TimedDemoDurationMinutes = (typeof TIMED_DEMO_DURATION_OPTIONS)[number];

interface DemoLauncherViewProps {
  initialTrack?: DemoTrackId | null;
  initialSector?: TenantSector | null;
  refSlug?: string | null;
  onBackToSignIn: () => void;
  onLaunchSandbox: (opts: {
    trackId: DemoTrackId;
    sector: TenantSector;
    refSlug?: string | null;
    visitorName: string;
    visitorEmail: string;
    visitorOrganisation?: string;
    durationMinutes: number;
  }) => void;
}

export function DemoLauncherView({
  initialSector,
  refSlug,
  onBackToSignIn,
  onLaunchSandbox,
}: DemoLauncherViewProps) {
  const prospectLabel = formatProspectLabel(refSlug);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organisation, setOrganisation] = useState(prospectLabel || '');
  const [sector, setSector] = useState<TenantSector>(initialSector || 'GOVERNMENT');
  const [durationMinutes, setDurationMinutes] = useState<TimedDemoDurationMinutes>(60);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanOrg = organisation.trim();

    if (cleanName.length < 2) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setErrorMsg('Please enter a valid work email address.');
      return;
    }

    setSubmitting(true);
    try {
      onLaunchSandbox({
        trackId: 'executive',
        sector,
        refSlug,
        visitorName: cleanName,
        visitorEmail: cleanEmail,
        visitorOrganisation: cleanOrg || undefined,
        durationMinutes,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7fa] flex flex-col">
      {/* Top Header */}
      <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
            NG
          </div>
          <div className="min-w-0">
            <div className="text-lg font-display font-bold text-slate-950 tracking-tight leading-none">
              NG3GRIDX
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              Timed Workspace Demo
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToSignIn}
          className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 hover:text-slate-950 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer shrink-0 whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-800 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Timed Admin &amp; Executive Demo</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1 text-slate-600 normal-case tracking-normal font-medium tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {durationMinutes} min session
              </span>
            </p>
            <h1
              className="text-2xl sm:text-3xl font-display font-bold text-slate-950 tracking-tight leading-[1.15]"
              style={{ textWrap: 'balance' }}
            >
              Start your guided full-feature demo
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Enter your details to explore the entire workspace as a <strong className="font-semibold text-slate-900">Demo Administrator</strong> — separate from the platform Super Admin console. Your session runs in an isolated sandbox with sample records.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {errorMsg && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900"
              >
                {errorMsg}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="demo-name"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Full Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="demo-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Engr. Amina Yusuf"
                  className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                />
              </div>

              <div>
                <label
                  htmlFor="demo-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Work Email <span className="text-red-600">*</span>
                </label>
                <input
                  id="demo-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="demo-org"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Organization / Company <span className="font-normal text-slate-400">(optional)</span>
              </label>
              <input
                id="demo-org"
                type="text"
                autoComplete="organization"
                value={organisation}
                onChange={(e) => setOrganisation(e.target.value)}
                placeholder="Ministry, Developer, or Consultancy"
                className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
              />
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-1">
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-1.5">
                  Sector Terminology
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSector('GOVERNMENT')}
                    aria-pressed={sector === 'GOVERNMENT'}
                    className={`h-10 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                      sector === 'GOVERNMENT'
                        ? 'bg-slate-950 border-slate-950 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Landmark className="w-3.5 h-3.5" />
                    Government
                  </button>
                  <button
                    type="button"
                    onClick={() => setSector('PRIVATE')}
                    aria-pressed={sector === 'PRIVATE'}
                    className={`h-10 inline-flex items-center justify-center gap-1.5 px-3 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                      sector === 'PRIVATE'
                        ? 'bg-sky-700 border-sky-700 text-white'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Private
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="demo-duration"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Session Timer
                </label>
                <select
                  id="demo-duration"
                  value={durationMinutes}
                  onChange={(e) =>
                    setDurationMinutes(Number(e.target.value) as TimedDemoDurationMinutes)
                  }
                  className="w-full h-10 px-3 text-xs font-semibold bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 cursor-pointer tabular-nums"
                >
                  {TIMED_DEMO_DURATION_OPTIONS.map((mins) => (
                    <option key={mins} value={mins}>
                      {mins} minutes
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-11 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              <span>{submitting ? 'Starting Demo...' : `Start ${durationMinutes}-Minute Demo`}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="pt-4 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Includes dashboards, projects, GIS map, field reports, reviews, tenders, payments, variations, compliance, users, settings, and billing — using synthetic data with zero access to live client workspaces or the Master Admin console.
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}

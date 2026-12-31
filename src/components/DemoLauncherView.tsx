import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Building2,
  Check,
  ClipboardCheck,
  Copy,
  Gavel,
  Landmark,
  Play,
  Receipt,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { TenantSector } from '../types';
import {
  DEMO_TRACKS,
  buildDemoShareUrl,
  formatProspectLabel,
  type DemoTrackId,
} from '../services/demoSandboxService';

interface DemoLauncherViewProps {
  initialTrack?: DemoTrackId | null;
  initialSector?: TenantSector | null;
  refSlug?: string | null;
  onBackToSignIn: () => void;
  onLaunchSandbox: (opts: {
    trackId: DemoTrackId;
    sector: TenantSector;
    refSlug?: string | null;
  }) => void;
}

const TRACK_ICONS: Record<DemoTrackId, React.ComponentType<{ className?: string }>> = {
  executive: BarChart3,
  field_verification: ClipboardCheck,
  commercial: Receipt,
  vendor_bidding: Gavel,
};

export function DemoLauncherView({
  initialTrack,
  initialSector,
  refSlug,
  onBackToSignIn,
  onLaunchSandbox,
}: DemoLauncherViewProps) {
  const [selectedTrack, setSelectedTrack] = useState<DemoTrackId>(initialTrack || 'executive');
  const [sector, setSector] = useState<TenantSector>(initialSector || 'GOVERNMENT');
  const [copiedLink, setCopiedLink] = useState(false);

  const prospectLabel = formatProspectLabel(refSlug);
  const shareUrl = useMemo(
    () => buildDemoShareUrl({ track: selectedTrack, sector, ref: refSlug }),
    [selectedTrack, sector, refSlug]
  );

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7fa] flex flex-col">
      {/* Top header */}
      <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
            NG
          </div>
          <div className="min-w-0">
            <div className="text-lg font-display font-bold text-slate-900 tracking-tight leading-none">
              NG3GRIDX
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 truncate">
              Interactive Product Sandbox
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onBackToSignIn}
          className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold text-slate-700 hover:text-slate-950 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Sign In
        </button>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-8 py-8 sm:py-12 space-y-8">
        {/* Intro + Sector Switch */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                <Sparkles className="w-3.5 h-3.5" />
                Zero-Login Local Sandbox
              </span>
              {prospectLabel && (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                  Welcome, {prospectLabel}
                </span>
              )}
            </div>
            <h1
              className="text-2xl sm:text-4xl font-display font-bold text-slate-900 tracking-tight leading-[1.15]"
              style={{ textWrap: 'balance' }}
            >
              Pick a scenario track and start exploring immediately.
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              No account, password, or countdown required. Every edit stays safely inside your browser and resets in one click without touching live workspaces.
            </p>
          </div>

          <div className="space-y-1.5 shrink-0">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Terminology Sector
            </div>
            <div className="inline-flex p-1 bg-slate-200/80 border border-slate-300 rounded-lg">
              <button
                type="button"
                onClick={() => setSector('GOVERNMENT')}
                aria-pressed={sector === 'GOVERNMENT'}
                className={`h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  sector === 'GOVERNMENT'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <Landmark className="w-3.5 h-3.5" />
                Government
              </button>
              <button
                type="button"
                onClick={() => setSector('PRIVATE')}
                aria-pressed={sector === 'PRIVATE'}
                className={`h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-md cursor-pointer transition-colors ${
                  sector === 'PRIVATE'
                    ? 'bg-sky-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Private
              </button>
            </div>
          </div>
        </div>

        {/* 4 Scenario Track Cards */}
        <div className="grid sm:grid-cols-2 gap-4">
          {DEMO_TRACKS.map((track) => {
            const Icon = TRACK_ICONS[track.id];
            const selected = track.id === selectedTrack;
            return (
              <div
                key={track.id}
                role="button"
                tabIndex={0}
                onClick={() => setSelectedTrack(track.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedTrack(track.id);
                  }
                }}
                className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition-all cursor-pointer ${
                  selected
                    ? 'bg-white border-amber-500 ring-2 ring-amber-500/20 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-amber-600 text-white'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-[10px] font-mono font-semibold text-slate-500 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                      {track.defaultRole}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-base font-display font-bold text-slate-900">
                      {track.label}
                    </h2>
                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {track.summary}
                    </p>
                  </div>

                  <ol className="space-y-1.5 pt-1 border-t border-slate-100">
                    {track.steps.map((step, idx) => (
                      <li key={step.id} className="flex items-start gap-2 text-xs text-slate-700">
                        <span className="font-mono text-[10px] font-bold text-amber-700 mt-0.5 shrink-0">
                          0{idx + 1}
                        </span>
                        <span className="leading-snug">{step.label}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] font-medium text-slate-500">
                    {track.allowedHighlightRoutes.length} key modules
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLaunchSandbox({
                        trackId: track.id,
                        sector,
                        refSlug,
                      });
                    }}
                    className={`h-8 inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
                      selected
                        ? 'bg-amber-600 hover:bg-amber-700 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Launch Track
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Primary CTA + Security Note */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs text-slate-600 max-w-xl">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Sandbox fixtures use redacted synthetic records with zero live tenant data. In the Vendor Bidding track, competitor pricing and internal scoring remarks stay strictly private.
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyShare()}
              className="h-10 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedLink ? 'Link Copied' : 'Copy Track Link'}
            </button>
            <button
              type="button"
              onClick={() =>
                onLaunchSandbox({
                  trackId: selectedTrack,
                  sector,
                  refSlug,
                })
              }
              className="h-10 inline-flex items-center gap-2 px-5 text-xs sm:text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <span>Enter Sandbox Now</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

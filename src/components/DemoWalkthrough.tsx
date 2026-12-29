import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Minus,
  RotateCcw,
  X,
} from 'lucide-react';
import type { PageRoute, UserRole } from '../types';

interface WalkthroughStep {
  id: string;
  title: string;
  role: UserRole;
  route: PageRoute;
  tag: string;
  summary: string;
  tryIt: string;
}

const WALKTHROUGH_STEPS: WalkthroughStep[] = [
  {
    id: 'field-capture',
    title: 'Capture Offline Site Report & Watermarked Photo',
    role: 'Site Engineer',
    route: 'field-report',
    tag: 'Site Engineer',
    summary:
      'Low-signal civil sites stay productive. Reports queue safely inside IndexedDB with automatic duplicate protection and tamper-evident GPS + timestamp stamps burned right onto site photos.',
    tryIt: 'Open Step 4 (Photos) to preview the GPS & project watermark toggle.',
  },
  {
    id: 'consultant-review',
    title: 'Verify Submitted Reports Before Progress Counts',
    role: 'Consultant',
    route: 'review-queue',
    tag: 'Supervising Consultant',
    summary:
      'Contractor updates do not distort project health until the supervising consultant reviews, requests correction, or approves them — creating a defensible audit trail.',
    tryIt: 'Click any submitted daily report to inspect activities, labour counts, and sign-off actions.',
  },
  {
    id: 'evidence-proof',
    title: 'Inspect Geo-Tagged Construction Evidence',
    role: 'Consultant',
    route: 'evidence',
    tag: 'Quality & Claims Proof',
    summary:
      'Every photograph stays linked to its project, site, activity, capture time, and uploader so milestone verification and variation claims are backed by real field proof.',
    tryIt: 'Filter evidence by project or open a photo card to check its verification status.',
  },
  {
    id: 'gis-oversight',
    title: 'Track Multi-Site Corridors on the GIS Map',
    role: 'Project Manager',
    route: 'map',
    tag: 'Project Manager',
    summary:
      'Spot stalled sites, access bottlenecks, and regional clusters immediately across your road, drainage, or building sites without chasing WhatsApp threads.',
    tryIt: 'Select a pin on the map to inspect the site status and latest field report date.',
  },
  {
    id: 'executive-brief',
    title: 'Deliver Board-Ready Health & PDF Briefs',
    role: 'Executive',
    route: 'dashboard',
    tag: 'Director / Client',
    summary:
      'Weighted physical vs. planned progress, commercial exposure (IPCs & variations), and 9-factor health scoring come together — ready to export as a printable PDF Portfolio Brief.',
    tryIt: 'Click "Export PDF Brief" at the top of the dashboard to preview the client sign-off report.',
  },
];

interface DemoWalkthroughProps {
  open: boolean;
  onClose: () => void;
  onSwitchRole: (role: UserRole) => void;
  onNavigate: (route: PageRoute) => void;
}

export function DemoWalkthrough({
  open,
  onClose,
  onSwitchRole,
  onNavigate,
}: DemoWalkthroughProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [minimized, setMinimized] = useState(false);

  const step = WALKTHROUGH_STEPS[stepIndex];

  useEffect(() => {
    if (!open) return;
    onSwitchRole(step.role);
    onNavigate(step.route);
    // Only navigate when the step changes or tour opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIndex, open]);

  if (!open) return null;

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        className="no-print fixed bottom-20 lg:bottom-5 left-4 z-40 inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-slate-900 text-white border border-amber-500/70 shadow-lg text-xs font-semibold hover:bg-slate-800 cursor-pointer"
      >
        <Compass className="w-4 h-4 text-amber-400" />
        Tour {stepIndex + 1}/{WALKTHROUGH_STEPS.length}
      </button>
    );
  }

  return (
    <aside
      aria-label="Guided demo walkthrough"
      className="no-print fixed bottom-20 lg:bottom-5 left-3 right-3 sm:left-5 sm:right-auto sm:w-[370px] z-40 bg-slate-900 text-white border border-slate-700 rounded-xl shadow-2xl overflow-hidden"
    >
      {/* Progress bar */}
      <div className="h-1 bg-slate-800 w-full">
        <div
          className="h-full bg-amber-500 transition-all duration-300"
          style={{ width: `${((stepIndex + 1) / WALKTHROUGH_STEPS.length) * 100}%` }}
        />
      </div>

      <div className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-6 h-6 rounded-md bg-amber-600/25 border border-amber-500/50 text-amber-300 flex items-center justify-center shrink-0">
              <Compass className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                Step {stepIndex + 1} of {WALKTHROUGH_STEPS.length} · {step.tag}
              </div>
              <h3 className="text-xs font-bold text-white leading-snug mt-0.5">
                {step.title}
              </h3>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setMinimized(true)}
              aria-label="Minimize walkthrough"
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close walkthrough"
              className="p-1 text-slate-400 hover:text-white hover:bg-slate-800 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <p className="text-[11px] text-slate-200 leading-relaxed">
          {step.summary}
        </p>

        <div className="rounded-lg bg-slate-800/80 border border-slate-700 px-2.5 py-2 text-[11px] text-amber-200">
          <span className="font-semibold text-amber-300">Try it: </span>
          {step.tryIt}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            disabled={stepIndex === 0}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            className="h-8 inline-flex items-center gap-1 px-2.5 text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-600 rounded-lg cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <div className="flex items-center gap-1">
            {WALKTHROUGH_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Jump to step ${idx + 1}: ${s.title}`}
                onClick={() => setStepIndex(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === stepIndex ? 'w-5 bg-amber-500' : 'w-1.5 bg-slate-600 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>

          {stepIndex < WALKTHROUGH_STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(WALKTHROUGH_STEPS.length - 1, i + 1))}
              className="h-8 inline-flex items-center gap-1 px-3 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded-lg cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex(0)}
              className="h-8 inline-flex items-center gap-1 px-3 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Restart
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

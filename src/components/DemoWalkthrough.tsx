import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckSquare,
  Minus,
  X,
} from 'lucide-react';
import type { PageRoute, UserRole } from '../types';
import { getDemoTrackConfig, type DemoTrackId } from '../services/demoSandboxService';

interface DemoWalkthroughProps {
  open: boolean;
  trackId: DemoTrackId;
  completedStepIds: string[];
  onToggleStepComplete: (stepId: string) => void;
  onClose: () => void;
  onSwitchRole: (role: UserRole) => void;
  onNavigate: (route: PageRoute) => void;
}

export function DemoWalkthrough({
  open,
  trackId,
  completedStepIds,
  onToggleStepComplete,
  onClose,
  onSwitchRole,
  onNavigate,
}: DemoWalkthroughProps) {
  const [minimized, setMinimized] = useState(false);

  if (!open) return null;

  const track = getDemoTrackConfig(trackId);
  const doneCount = track.steps.filter((s) => completedStepIds.includes(s.id)).length;

  if (minimized) {
    return (
      <div className="fixed bottom-20 lg:bottom-5 left-4 z-40 no-print">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="inline-flex items-center gap-2 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-full shadow-lg border border-slate-700 cursor-pointer"
        >
          <CheckSquare className="w-3.5 h-3.5 text-amber-400" />
          <span>{track.shortLabel} Steps</span>
          <span className="font-mono text-[10px] text-amber-300">
            {doneCount}/{track.steps.length}
          </span>
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Scenario track checklist"
      className="fixed bottom-20 lg:bottom-5 left-4 z-40 w-[calc(100vw-2rem)] sm:w-80 bg-white border border-slate-300 rounded-xl shadow-xl overflow-hidden no-print"
    >
      <div className="bg-slate-900 text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CheckSquare className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold truncate">{track.label}</div>
            <div className="text-[10px] text-slate-300">
              {doneCount} of {track.steps.length} completed
            </div>
          </div>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimize checklist"
            className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide checklist"
            className="p-1 text-slate-400 hover:text-white rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
        {track.steps.map((step, idx) => {
          const isDone = completedStepIds.includes(step.id);
          return (
            <div key={step.id} className="p-3 flex items-start gap-2.5 hover:bg-slate-50">
              <button
                type="button"
                onClick={() => onToggleStepComplete(step.id)}
                aria-label={isDone ? `Mark "${step.label}" incomplete` : `Mark "${step.label}" complete`}
                className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                  isDone
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white border-slate-300 hover:border-amber-500'
                }`}
              >
                {isDone && <Check className="w-3 h-3" />}
              </button>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-xs font-semibold leading-snug ${
                      isDone ? 'text-slate-400 line-through' : 'text-slate-900'
                    }`}
                  >
                    {idx + 1}. {step.label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">{step.detail}</p>
                <button
                  type="button"
                  onClick={() => {
                    onSwitchRole(step.role);
                    onNavigate(step.route);
                    if (!isDone) onToggleStepComplete(step.id);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 hover:text-amber-900 cursor-pointer"
                >
                  <span>Go as {step.role}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

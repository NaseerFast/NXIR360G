import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  RefreshCw,
  Settings2,
  X,
} from 'lucide-react';
import {
  FIRESTORE_ONLY_MODULES,
  SYNCED_MIRROR_MODULES,
  laragonMysqlService,
  type BridgeStatus,
} from '../services/laragonMysqlService';

interface DatabaseBridgeBadgeProps {
  onClick?: () => void;
}

function formatTs(iso: string | null): string {
  if (!iso) return 'None yet';
  return `${iso.slice(0, 19).replace('T', ' ')} UTC`;
}

export function DatabaseBridgeBadge({ onClick }: DatabaseBridgeBadgeProps) {
  const [status, setStatus] = useState<BridgeStatus>(() => laragonMysqlService.getStatus());
  const [checking, setChecking] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const runPing = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setChecking(true);
    try {
      const next = await laragonMysqlService.checkHealth();
      setStatus(next);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    let active = true;
    laragonMysqlService.checkHealth().then((next) => {
      if (active) setStatus(next);
    });
    const onBridgeUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<BridgeStatus>;
      if (custom.detail && active) setStatus(custom.detail);
    };
    window.addEventListener('nxir360-mysql-status', onBridgeUpdate);
    return () => {
      active = false;
      window.removeEventListener('nxir360-mysql-status', onBridgeUpdate);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const isLive = status.mode === 'CONNECTED_LIVE';
  const hasErrors = status.mirrorErrorCount > 0;
  const tooltipSummary = [
    `Primary Source of Truth: ${status.primarySourceOfTruth}`,
    `Local Mirror: ${status.mirrorDirection} (${SYNCED_MIRROR_MODULES.map((m) => m.route).join(', ')})`,
    `Bridge State: ${isLive ? 'MySQL Live' : 'Preview / Offline Fallback'} — ${status.message}`,
    `Last Mirror Success: ${formatTs(status.lastMirrorSuccessAt)}`,
    `Mirror Errors: ${status.mirrorErrorCount}`,
  ].join('\n');

  return (
    <div
      ref={containerRef}
      className="relative hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700 shrink-0"
      title={tooltipSummary}
      role="status"
      aria-live="polite"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Inspect Firebase and MySQL bridge sync status"
        className="inline-flex items-center gap-1.5 cursor-pointer hover:text-slate-900"
      >
        <span className="inline-flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500" aria-hidden="true" />
          <span className="hidden xl:inline">Firebase</span>
        </span>
        <span className="text-slate-300" aria-hidden="true">|</span>
        <Database className={`w-3 h-3 ${isLive ? 'text-emerald-700' : 'text-amber-700'}`} />
        <span className={isLive ? 'text-emerald-800' : 'text-amber-800'}>
          {isLive ? 'MySQL Live' : 'MySQL Preview'}
        </span>
        {hasErrors && (
          <span
            className="inline-flex items-center justify-center min-w-[16px] h-4 px-1 rounded bg-red-100 text-red-800 text-[10px] font-bold font-mono"
            title={`${status.mirrorErrorCount} mirror error(s)`}
          >
            {status.mirrorErrorCount}
          </span>
        )}
      </button>
      <button
        type="button"
        onClick={runPing}
        disabled={checking}
        title="Ping Laragon MySQL bridge"
        aria-label="Ping Laragon MySQL bridge"
        className="p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer disabled:opacity-50"
      >
        <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Hybrid Database Bridge Status"
          className="absolute right-0 top-full mt-2 w-[360px] max-w-[90vw] bg-white border border-slate-200 rounded-xl shadow-xl z-50 text-left overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-slate-900">Hybrid Database Bridge</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {status.mirrorDirection}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close bridge status panel"
              className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 space-y-3 text-[11px] text-slate-700">
            {!isLive ? (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 flex items-start gap-2 text-amber-950">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Preview / Offline Fallback Active</div>
                  <div className="text-[10px] mt-0.5 text-amber-900 leading-relaxed">
                    {status.message}. Primary Cloud Firestore writes continue normally; local MySQL mirror is paused in fallback mode.
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 flex items-start gap-2 text-emerald-950">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Laragon MySQL Bridge Connected</div>
                  <div className="text-[10px] mt-0.5 text-emerald-900 font-mono truncate max-w-[265px]">
                    {status.endpointUrl}
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] text-slate-500">Primary Source of Truth</div>
                <div className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  {status.primarySourceOfTruth}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] text-slate-500">Local Mirror Mode</div>
                <div className="font-semibold text-slate-900 mt-0.5 inline-flex items-center gap-1">
                  <span>One-way</span>
                  <ArrowRight className="w-3 h-3 text-slate-400" />
                  <span>MySQL</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
              <div className="rounded-lg border border-slate-200 px-2.5 py-2">
                <div className="font-sans text-slate-500">Last Mirror Success</div>
                <div className="text-slate-900 mt-0.5 font-semibold">
                  {formatTs(status.lastMirrorSuccessAt)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 px-2.5 py-2">
                <div className="font-sans text-slate-500">Mirror Error Count</div>
                <div className={`mt-0.5 font-semibold ${hasErrors ? 'text-red-700' : 'text-emerald-700'}`}>
                  {status.mirrorErrorCount}
                </div>
              </div>
            </div>

            {status.lastMirrorError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[10px] text-red-900 break-words">
                <span className="font-semibold">Latest mirror error:</span> {status.lastMirrorError}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                Active One-Way Mirrored Modules ({SYNCED_MIRROR_MODULES.length})
              </div>
              <div className="flex flex-wrap gap-1">
                {SYNCED_MIRROR_MODULES.map((m) => (
                  <span
                    key={m.route}
                    className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-mono text-[10px]"
                    title={m.direction}
                  >
                    {m.route}
                  </span>
                ))}
              </div>
            </div>

            <div className="text-[10px] text-slate-500 leading-relaxed border-t border-slate-100 pt-2">
              <span className="font-semibold text-slate-700">Firestore-only:</span>{' '}
              {FIRESTORE_ONLY_MODULES.slice(0, 8).join(', ')}, and {FIRESTORE_ONLY_MODULES.length - 8} more. No MySQL → Firestore reverse sync.
            </div>
          </div>

          <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={runPing}
              disabled={checking}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
              {checking ? 'Pinging...' : 'Ping Bridge'}
            </button>
            {onClick && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onClick();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Settings2 className="w-3 h-3" />
                Bridge Settings
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

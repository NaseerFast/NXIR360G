import React, { useEffect, useState } from 'react';
import { Database, RefreshCw } from 'lucide-react';
import { laragonMysqlService, type BridgeStatus } from '../services/laragonMysqlService';

interface DatabaseBridgeBadgeProps {
  onClick?: () => void;
}

export function DatabaseBridgeBadge({ onClick }: DatabaseBridgeBadgeProps) {
  const [status, setStatus] = useState<BridgeStatus>(() => laragonMysqlService.getStatus());
  const [checking, setChecking] = useState(false);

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

  const isLive = status.mode === 'CONNECTED_LIVE';

  return (
    <div
      className="hidden md:inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700 shrink-0"
      title={`Firebase: Active · MySQL Bridge: ${status.message} (${status.endpointUrl})`}
      role="status"
      aria-live="polite"
    >
      <button
        type="button"
        onClick={onClick}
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
    </div>
  );
}

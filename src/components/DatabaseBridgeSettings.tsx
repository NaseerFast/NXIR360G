import React, { useEffect, useState } from 'react';
import { Database, CheckCircle2, AlertCircle, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import {
  FIRESTORE_ONLY_MODULES,
  SYNCED_MIRROR_MODULES,
  laragonMysqlService,
  type BridgeStatus,
} from '../services/laragonMysqlService';

export function DatabaseBridgeSettings({ canAdmin }: { canAdmin: boolean }) {
  const [urlInput, setUrlInput] = useState(() => laragonMysqlService.getEndpointUrl());
  const [status, setStatus] = useState<BridgeStatus>(() => laragonMysqlService.getStatus());
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setStatus(laragonMysqlService.getStatus());
    const onUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<BridgeStatus>;
      if (custom.detail) setStatus(custom.detail);
    };
    window.addEventListener('nxir360-mysql-status', onUpdate);
    return () => window.removeEventListener('nxir360-mysql-status', onUpdate);
  }, []);

  const handleSaveAndTest = async () => {
    setTesting(true);
    try {
      laragonMysqlService.setRuntimeEndpointUrl(urlInput);
      setUrlInput(laragonMysqlService.getEndpointUrl());
      const next = await laragonMysqlService.checkHealth();
      setStatus(next);
    } finally {
      setTesting(false);
    }
  };

  const handleClearOverride = async () => {
    laragonMysqlService.setRuntimeEndpointUrl('');
    const fallbackUrl = laragonMysqlService.getEndpointUrl();
    setUrlInput(fallbackUrl);
    setTesting(true);
    try {
      const next = await laragonMysqlService.checkHealth();
      setStatus(next);
    } finally {
      setTesting(false);
    }
  };

  const isLive = status.mode === 'CONNECTED_LIVE';

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="w-4 h-4 text-slate-700" />
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Hybrid Database Bridge — Laragon MySQL
            </h3>
            <p className="text-xs text-slate-500">
              Primary source of truth is <span className="font-semibold text-slate-700">Cloud Firestore</span>. Mirrors 5 core routes one-way to your PHP REST endpoint (<code className="font-mono">api.php?route=...</code>).
            </p>
          </div>
        </div>
        <div
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold shrink-0 ${
            isLive
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          {isLive ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
          {isLive ? 'MySQL Live' : 'Preview / Offline Fallback'}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
        <div>
          <div className="text-[11px] text-slate-500">Primary Source of Truth</div>
          <div className="font-semibold text-slate-900 mt-0.5">{status.primarySourceOfTruth}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Mirror Direction</div>
          <div className="font-semibold text-slate-900 mt-0.5">{status.mirrorDirection}</div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500">Last Successful Mirror</div>
          <div className="font-mono text-slate-900 mt-0.5">
            {status.lastMirrorSuccessAt
              ? `${status.lastMirrorSuccessAt.slice(0, 19).replace('T', ' ')} UTC`
              : 'None yet'}
          </div>
        </div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] text-slate-500">Mirror Errors</div>
            <div className={`font-mono font-semibold mt-0.5 ${status.mirrorErrorCount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
              {status.mirrorErrorCount}
            </div>
          </div>
          {canAdmin && status.mirrorErrorCount > 0 && (
            <button
              type="button"
              onClick={() => laragonMysqlService.clearMirrorErrors()}
              title="Clear mirror error log"
              className="p-1 text-slate-500 hover:text-slate-900 rounded cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
          <div className="font-semibold text-slate-800">Active One-Way Mirrored Routes ({SYNCED_MIRROR_MODULES.length})</div>
          <ul className="space-y-1 text-[11px] text-slate-600">
            {SYNCED_MIRROR_MODULES.map((m) => (
              <li key={m.route}>
                <code className="font-mono font-semibold text-slate-800">{m.route}</code> — {m.direction}
              </li>
            ))}
          </ul>
        </div>
        <div className="border border-slate-200 rounded-lg p-3 space-y-1.5">
          <div className="font-semibold text-slate-800">Firestore-Only Modules ({FIRESTORE_ONLY_MODULES.length})</div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            {FIRESTORE_ONLY_MODULES.join(', ')}. Failed MySQL mirror calls are logged silently and never block primary Firestore writes.
          </p>
        </div>
      </div>

      {status.lastMirrorError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900">
          <span className="font-semibold">Latest mirror error:</span> {status.lastMirrorError}
          {status.lastMirrorErrorAt && (
            <span className="ml-2 font-mono text-[10px] text-red-700">
              ({status.lastMirrorErrorAt.slice(0, 19).replace('T', ' ')} UTC)
            </span>
          )}
        </div>
      )}

      <div className="text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
        <span><span className="text-slate-500">Status:</span> <span className="font-medium text-slate-900">{status.message}</span></span>
        <span className="font-mono text-[11px] text-slate-500">Last ping: {status.lastCheckedAt.slice(0, 19).replace('T', ' ')} UTC</span>
      </div>

      <div className="space-y-2">
        <label className="block text-xs font-semibold text-slate-700">
          PHP API Endpoint or HTTPS Tunnel URL (`cloudflared` / `ngrok`)
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="url"
            disabled={!canAdmin}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://your-tunnel.ngrok-free.app/nxir360-api/api.php"
            className="flex-1 h-10 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg disabled:bg-slate-100"
          />
          {canAdmin && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSaveAndTest}
                disabled={testing}
                className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                {testing ? 'Testing...' : 'Save & Test'}
              </button>
              <button
                type="button"
                onClick={handleClearOverride}
                disabled={testing}
                title="Reset to default endpoint"
                className="inline-flex items-center gap-1 h-10 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>
          )}
        </div>
        <p className="text-[11px] text-slate-500 leading-relaxed">
          You can paste either the base HTTPS tunnel URL or the full <code className="font-mono">.../nxir360-api/api.php</code> path (missing <code className="font-mono">/nxir360-api/api.php</code> is appended automatically). For free-tier <code className="font-mono">ngrok</code> URLs, ensure <code className="font-mono">api.php</code> includes <code className="font-mono">ngrok-skip-browser-warning</code> in <code className="font-mono">Access-Control-Allow-Headers</code>.
        </p>
      </div>
    </div>
  );
}

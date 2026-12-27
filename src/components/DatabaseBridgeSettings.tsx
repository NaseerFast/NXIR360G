import React, { useEffect, useState } from 'react';
import { Database, CheckCircle2, AlertCircle, RefreshCw, RotateCcw } from 'lucide-react';
import { laragonMysqlService, type BridgeStatus } from '../services/laragonMysqlService';

export function DatabaseBridgeSettings({ canAdmin }: { canAdmin: boolean }) {
  const [urlInput, setUrlInput] = useState(() => laragonMysqlService.getEndpointUrl());
  const [status, setStatus] = useState<BridgeStatus>(() => laragonMysqlService.getStatus());
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    setStatus(laragonMysqlService.getStatus());
  }, []);

  const broadcast = (next: BridgeStatus) => {
    setStatus(next);
    window.dispatchEvent(new CustomEvent('nxir360-mysql-status', { detail: next }));
  };

  const handleSaveAndTest = async () => {
    setTesting(true);
    try {
      laragonMysqlService.setRuntimeEndpointUrl(urlInput);
      setUrlInput(laragonMysqlService.getEndpointUrl());
      const next = await laragonMysqlService.checkHealth();
      broadcast(next);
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
      broadcast(next);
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
              Mirrors tenants, projects, verified field reports, commercial records, and audit logs to your local PHP REST endpoint (<code className="font-mono">api.php?route=...</code>).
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
          {isLive ? 'MySQL Live' : 'MySQL Preview Fallback'}
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
        <div>
          <span className="text-slate-500">Status:</span>{' '}
          <span className="font-medium text-slate-900">{status.message}</span>
        </div>
        <div className="font-mono text-slate-600 sm:text-right">
          Last ping: {status.lastCheckedAt.slice(0, 19).replace('T', ' ')} UTC
        </div>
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

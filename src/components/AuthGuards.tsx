import React from 'react';
import { Clock, Lock, LogOut, RefreshCw, ShieldAlert, UserX } from 'lucide-react';
import { ROUTE_ACCESS, getDefaultRouteForRole } from '../config/permissions';
import type { PageRoute, UserProfile, UserRole } from '../types';

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function AccountStatusGate({
  profile,
  onLogout,
  onRecheck,
}: {
  profile: UserProfile;
  onLogout: () => Promise<void>;
  onRecheck: () => void;
}) {
  const isSuspended = profile.accountStatus === 'Suspended';

  return (
    <div className="min-h-screen bg-[#f5f7fa] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-7 shadow-sm space-y-5">
        <div
          className={`w-11 h-11 rounded-lg flex items-center justify-center border ${
            isSuspended
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-amber-50 border-amber-200 text-amber-800'
          }`}
        >
          {isSuspended ? <UserX className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
        </div>

        <div className="space-y-1.5">
          <h1 className="text-xl font-display font-bold text-slate-900">
            {isSuspended ? 'Account Suspended' : 'Approval Pending'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {isSuspended
              ? 'Your access to NXIR360 Connect has been suspended by a workspace Administrator. Contact your organisation administrator to restore access.'
              : 'Your account is currently awaiting Administrator approval before workspace data can be accessed.'}
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Account</span>
            <span className="font-mono text-slate-900 truncate">{profile.email}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Assigned Role</span>
            <span className="font-semibold text-slate-900">{profile.role}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-slate-500">Status</span>
            <span className={`font-semibold ${isSuspended ? 'text-red-700' : 'text-amber-800'}`}>
              {profile.accountStatus}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onRecheck}
            className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Check Status
          </button>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}

export function AccessRestrictedView({
  route,
  activeRole,
  onReturn,
}: {
  route: PageRoute;
  activeRole: UserRole;
  onReturn: (target: PageRoute) => void;
}) {
  const policy = ROUTE_ACCESS[route];
  const fallbackRoute = getDefaultRouteForRole(activeRole);

  return (
    <div className="max-w-lg mx-auto my-12 bg-white border border-slate-200 rounded-xl p-7 text-center space-y-4">
      <div className="w-11 h-11 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
        <Lock className="w-5 h-5" />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-lg font-display font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600 leading-relaxed">
          Your active role (<strong className="text-slate-900">{activeRole}</strong>) does not have permission to open{' '}
          <strong className="text-slate-900">{policy?.label || route}</strong>.
        </p>
      </div>
      {policy && (
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-left text-xs space-y-1">
          <div className="text-slate-500 font-medium">Allowed Roles</div>
          <div className="font-semibold text-slate-800">{policy.roles.join(', ')}</div>
        </div>
      )}
      <div className="pt-2">
        <button
          type="button"
          onClick={() => onReturn(fallbackRoute)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
        >
          Return to {ROUTE_ACCESS[fallbackRoute]?.label || 'Dashboard'}
        </button>
      </div>
    </div>
  );
}

export function SessionWarningModal({
  open,
  remainingSeconds,
  onExtend,
  onLogout,
}: {
  open: boolean;
  remainingSeconds: number;
  onExtend: () => void;
  onLogout: () => Promise<void>;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="session-timeout-title"
    >
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 id="session-timeout-title" className="text-sm font-bold text-slate-900">
              Session expiring soon
            </h3>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              For workspace security, you will be automatically signed out due to inactivity in{' '}
              <span className="font-mono font-bold text-amber-900">{formatCountdown(remainingSeconds)}</span>.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => void onLogout()}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Sign Out Now
          </button>
          <button
            type="button"
            onClick={onExtend}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            Stay Signed In
          </button>
        </div>
      </div>
    </div>
  );
}

export function SessionTimerBadge({
  remainingSeconds,
  onExtend,
}: {
  remainingSeconds: number;
  onExtend: () => void;
}) {
  const isLow = remainingSeconds <= 180;
  return (
    <button
      type="button"
      onClick={onExtend}
      title="Idle session countdown — click to refresh session"
      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-[11px] border cursor-pointer transition-colors ${
        isLow
          ? 'bg-amber-950/60 border-amber-700 text-amber-300 hover:bg-amber-900/60'
          : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:bg-slate-800'
      }`}
    >
      <span className="inline-flex items-center gap-1.5">
        <Clock className="w-3 h-3" />
        Session timeout
      </span>
      <span className="font-mono font-semibold tabular-nums">{formatCountdown(remainingSeconds)}</span>
    </button>
  );
}

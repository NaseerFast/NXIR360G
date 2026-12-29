import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Check,
  Clock,
  History,
  Mail,
  MailPlus,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Timer,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  adminExtendDemoSession,
  adminRejectDemoRequest,
  adminRevokeDemoSession,
  getEmailNotificationStatus,
  listAllDemoAccessRequests,
  listAllDemoSessions,
  listDemoAuditLogs,
  sendDemoEmailNotification,
  subscribeAllDemoAccessRequests,
  subscribeAllDemoSessions,
  subscribeDemoAuditLogs,
  sweepExpiredDemoSessions,
  type EmailNotificationStatus,
} from '../services/demoAccessService';
import type { DemoAccessRequest, DemoAuditLog, DemoSession } from '../types';
import { formatDemoClock } from './DemoSessionUI';
import { KpiCard, Modal, StatusTag } from './ui/Primitives';

const PRESET_EXTENSION_MINUTES = [30, 60, 120, 240] as const;
const SWEEP_INTERVAL_MS = 60 * 1000;

export function DemoAccessManagementPanel() {
  const { profile, authProvider, notify, isMasterAdmin, activePlatformRole } = useApp();
  const [subTab, setSubTab] = useState<'sessions' | 'requests' | 'audit'>('sessions');
  const [sessions, setSessions] = useState<DemoSession[]>([]);
  const [requests, setRequests] = useState<DemoAccessRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<DemoAuditLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [emailStatus, setEmailStatus] = useState<EmailNotificationStatus | null>(null);
  const [sweeping, setSweeping] = useState(false);
  const [lastSweepInfo, setLastSweepInfo] = useState<{ ranAtMs: number; expiredCount: number } | null>(null);

  const sessionsRef = useRef<DemoSession[]>([]);
  const sweepRunningRef = useRef(false);

  const [search, setSearch] = useState('');
  const [sessionFilter, setSessionFilter] = useState<'all' | 'active' | 'expired' | 'revoked'>('all');
  const [requestFilter, setRequestFilter] = useState<'Pending' | 'Approved' | 'Rejected' | 'all'>('Pending');

  // Action modals
  const [extendTarget, setExtendTarget] = useState<{
    session: DemoSession;
    request?: DemoAccessRequest;
  } | null>(null);
  const [extendMinutes, setExtendMinutes] = useState<number>(60);
  const [actionNote, setActionNote] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<DemoSession | null>(null);
  const [rejectTarget, setRejectTarget] = useState<DemoAccessRequest | null>(null);
  const [saving, setSaving] = useState(false);

  const actorName = profile?.name || 'Administrator';
  const actorUid = profile?.uid || '';
  const actorRole = isMasterAdmin ? 'Master Admin' : activePlatformRole !== 'None' ? activePlatformRole : profile?.role || 'Administrator';

  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  const runExpirySweep = useCallback(
    async (source: 'scheduled' | 'manual', targetSessions?: DemoSession[]) => {
      if (authProvider !== 'firebase' || !actorUid || sweepRunningRef.current) return;
      const list = targetSessions ?? sessionsRef.current;
      const overdueCount = list.filter(
        (s) => s.status === 'active' && s.expiresAtMs <= Date.now()
      ).length;
      if (source === 'scheduled' && overdueCount === 0) return;
      sweepRunningRef.current = true;
      setSweeping(true);
      try {
        const res = await sweepExpiredDemoSessions({
          sessions: list,
          adminUid: actorUid,
          adminName: actorName,
          adminRole: actorRole,
          source,
        });
        setLastSweepInfo({ ranAtMs: res.ranAtMs, expiredCount: res.expiredCount });
        if (source === 'manual') {
          notify(
            res.expiredCount > 0 ? 'success' : 'info',
            res.expiredCount > 0
              ? `Expiry sweep finalized ${res.expiredCount} overdue demo session${res.expiredCount === 1 ? '' : 's'}.`
              : `All active demo sessions checked (${res.checkedCount}). None are overdue.`
          );
        } else if (res.expiredCount > 0) {
          notify(
            'info',
            `Scheduled sweep marked ${res.expiredCount} overdue demo session${res.expiredCount === 1 ? '' : 's'} as expired.`
          );
        }
      } catch (err) {
        if (source === 'manual') {
          notify('error', err instanceof Error ? err.message : 'Expiry sweep failed.');
        }
      } finally {
        sweepRunningRef.current = false;
        setSweeping(false);
      }
    },
    [authProvider, actorUid, actorName, actorRole, notify]
  );

  // Manual refresh fallback (live listeners already keep data synchronized)
  const loadData = useCallback(async () => {
    if (authProvider !== 'firebase') {
      setLoadError('Live demo session management requires signing in to the main Firebase workspace as an Administrator.');
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [sessList, reqList, logList] = await Promise.all([
        listAllDemoSessions(),
        listAllDemoAccessRequests(),
        listDemoAuditLogs(),
      ]);
      setSessions(sessList);
      setRequests(reqList);
      setAuditLogs(logList);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLoadError(`Could not load demo access records: ${msg}`);
    } finally {
      setLoading(false);
    }
  }, [authProvider]);

  // Subscribe to real-time Firestore queues while admin panel is open
  useEffect(() => {
    if (authProvider !== 'firebase') {
      setLiveConnected(false);
      setLoadError('Live demo session management requires signing in to the main Firebase workspace as an Administrator.');
      return;
    }
    setLoading(true);
    setLoadError(null);

    let gotSessions = false;
    let gotRequests = false;
    let initialSweepDone = false;

    const markReady = () => {
      if (gotSessions && gotRequests) {
        setLoading(false);
        setLiveConnected(true);
      }
    };

    const unsubSessions = subscribeAllDemoSessions(
      (list) => {
        setSessions(list);
        gotSessions = true;
        markReady();
        if (!initialSweepDone && actorUid) {
          initialSweepDone = true;
          void runExpirySweep('scheduled', list);
        }
      },
      (err) => {
        setLoadError(`Live sessions sync unavailable: ${err.message}`);
        setLiveConnected(false);
        setLoading(false);
      }
    );

    const unsubRequests = subscribeAllDemoAccessRequests(
      (list, meta) => {
        setRequests(list);
        gotRequests = true;
        markReady();
        if (!meta.fromInitial && meta.newlyAddedPending.length > 0) {
          const latest = meta.newlyAddedPending[0];
          notify(
            'info',
            `New demo access request from ${latest.name} (${latest.sessionId}) awaiting review.`
          );
        }
      },
      (err) => {
        setLoadError(`Live request queue unavailable: ${err.message}`);
        setLiveConnected(false);
        setLoading(false);
      }
    );

    const unsubLogs = subscribeDemoAuditLogs(
      (list) => {
        setAuditLogs(list);
      },
      (err) => {
        console.warn('Audit log live listener warning:', err.message);
      }
    );

    void getEmailNotificationStatus().then((st) => {
      if (st) setEmailStatus(st);
    });

    return () => {
      unsubSessions();
      unsubRequests();
      unsubLogs();
      setLiveConnected(false);
    };
  }, [authProvider, actorUid, notify, runExpirySweep]);

  // Scheduled automated expiry sweep every 60 seconds while admin panel is open
  useEffect(() => {
    if (authProvider !== 'firebase' || !actorUid) return;
    const id = window.setInterval(() => {
      void runExpirySweep('scheduled');
    }, SWEEP_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [authProvider, actorUid, runExpirySweep]);

  // Local display tick every second (zero Firestore calls)
  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const getEffectiveStatus = useCallback(
    (s: DemoSession): 'active' | 'expired' | 'revoked' => {
      if (s.status === 'revoked') return 'revoked';
      if (s.status === 'expired' || nowTick >= s.expiresAtMs) return 'expired';
      return 'active';
    },
    [nowTick]
  );

  const overdueActiveCount = useMemo(
    () => sessions.filter((s) => s.status === 'active' && nowTick >= s.expiresAtMs).length,
    [sessions, nowTick]
  );

  const stats = useMemo(() => {
    const activeCount = sessions.filter((s) => getEffectiveStatus(s) === 'active').length;
    const expiredCount = sessions.filter((s) => getEffectiveStatus(s) === 'expired').length;
    const revokedCount = sessions.filter((s) => getEffectiveStatus(s) === 'revoked').length;
    const pendingReqs = requests.filter((r) => r.status === 'Pending').length;
    return { total: sessions.length, activeCount, expiredCount, revokedCount, pendingReqs };
  }, [sessions, requests, getEffectiveStatus]);

  const filteredSessions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      const eff = getEffectiveStatus(s);
      if (sessionFilter !== 'all' && eff !== sessionFilter) return false;
      if (q) {
        const hay = `${s.sessionId} ${s.email} ${s.name} ${s.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sessions, search, sessionFilter, getEffectiveStatus]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (requestFilter !== 'all' && r.status !== requestFilter) return false;
      if (q) {
        const hay = `${r.sessionId} ${r.email} ${r.name} ${r.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [requests, search, requestFilter]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((l) =>
      `${l.action} ${l.sessionId} ${l.targetEmail} ${l.actorName} ${l.details}`.toLowerCase().includes(q)
    );
  }, [auditLogs, search]);

  const handleConfirmExtend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTarget || !actorUid) return;
    setSaving(true);
    try {
      const updated = await adminExtendDemoSession({
        session: extendTarget.session,
        extraMinutes: extendMinutes,
        adminUid: actorUid,
        adminName: actorName,
        adminRole: actorRole,
        note: actionNote,
        request: extendTarget.request,
      });

      let emailSummary = '';
      if (extendTarget.request) {
        const emailRes = await sendDemoEmailNotification({
          event: 'request_approved',
          sessionId: updated.sessionId,
          recipientEmail: updated.email,
          recipientName: updated.name,
          grantedMinutes: extendMinutes,
          adminName: actorName,
          note: actionNote.trim() || undefined,
        });
        emailSummary = emailRes.delivered
          ? ` Confirmation email sent to ${updated.email}.`
          : ' Visitor will also see the approval notice on sign-in.';
      }

      notify(
        'success',
        extendTarget.request
          ? `Approved request and granted +${extendMinutes}m to ${updated.email}.${emailSummary}`
          : `Extended ${updated.sessionId} by +${extendMinutes} minutes.`
      );
      setExtendTarget(null);
      setActionNote('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to extend demo session.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRevoke = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revokeTarget || !actorUid) return;
    setSaving(true);
    try {
      const updated = await adminRevokeDemoSession({
        session: revokeTarget,
        adminUid: actorUid,
        adminName: actorName,
        adminRole: actorRole,
        note: actionNote,
      });
      const emailRes = await sendDemoEmailNotification({
        event: 'session_revoked',
        sessionId: updated.sessionId,
        recipientEmail: updated.email,
        recipientName: updated.name,
        adminName: actorName,
        note: actionNote.trim() || undefined,
      });
      notify(
        'success',
        `Revoked demo session ${updated.sessionId}.${emailRes.delivered ? ` Notice emailed to ${updated.email}.` : ''}`
      );
      setRevokeTarget(null);
      setActionNote('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to revoke session.');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !actorUid) return;
    setSaving(true);
    try {
      const updated = await adminRejectDemoRequest({
        request: rejectTarget,
        adminUid: actorUid,
        adminName: actorName,
        adminRole: actorRole,
        note: actionNote,
      });
      const emailRes = await sendDemoEmailNotification({
        event: 'request_rejected',
        sessionId: updated.sessionId,
        recipientEmail: updated.email,
        recipientName: updated.name,
        adminName: actorName,
        note: actionNote.trim() || undefined,
      });
      notify(
        'info',
        `Rejected extension request from ${updated.email}.${emailRes.delivered ? ' Decision emailed to visitor.' : ' Visitor will see the update on next sign-in.'}`
      );
      setRejectTarget(null);
      setActionNote('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to reject request.');
    } finally {
      setSaving(false);
    }
  };

  const openApproveModal = (req: DemoAccessRequest) => {
    const matched = sessions.find((s) => s.uid === req.uid);
    if (!matched) {
      notify('error', 'The matching demo session record could not be found.');
      return;
    }
    setExtendMinutes(req.requestedDurationMinutes || 60);
    setActionNote('');
    setExtendTarget({ session: matched, request: req });
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Demo Sessions" value={stats.total} subtext="All unique visitor accounts" />
        <KpiCard
          label="Active Now"
          value={stats.activeCount}
          tone="emerald"
          subtext="Server-verified live countdowns"
        />
        <KpiCard
          label="Expired / Revoked"
          value={stats.expiredCount + stats.revokedCount}
          subtext={`${stats.expiredCount} expired · ${stats.revokedCount} revoked`}
        />
        <KpiCard
          label="Pending Requests"
          value={stats.pendingReqs}
          tone={stats.pendingReqs > 0 ? 'amber' : undefined}
          subtext={liveConnected ? 'Live queue syncing automatically' : 'Awaiting admin decision'}
        />
      </div>

      {/* Live Queue, Sweep Schedule & Email Delivery Bar */}
      {authProvider === 'firebase' && (
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-900">
              <span
                className={`w-2 h-2 rounded-full ${liveConnected ? 'bg-emerald-600' : 'bg-slate-400'}`}
                aria-hidden="true"
              />
              {liveConnected ? 'Live queue active' : 'Connecting queue…'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <Mail className="w-3.5 h-3.5 shrink-0" />
              {emailStatus?.configured
                ? `Email alerts enabled (Resend · ${emailStatus.adminRecipientsCount} admin recipient${emailStatus.adminRecipientsCount === 1 ? '' : 's'})`
                : 'Email alerts standby — add RESEND_API_KEY in server secrets to send outbound emails'}
            </span>
            {lastSweepInfo && (
              <span className="text-slate-500">
                Last sweep: {new Date(lastSweepInfo.ranAtMs).toLocaleTimeString()} ({lastSweepInfo.expiredCount} expired)
              </span>
            )}
          </div>
          <button
            type="button"
            disabled={sweeping}
            onClick={() => void runExpirySweep('manual')}
            className="h-7 w-fit inline-flex items-center gap-1.5 px-2.5 text-[11px] font-semibold text-slate-800 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Clock className={`w-3 h-3 ${sweeping ? 'animate-spin' : ''}`} />
            {sweeping
              ? 'Sweeping…'
              : overdueActiveCount > 0
              ? `Sweep ${overdueActiveCount} Overdue`
              : 'Run Expiry Sweep'}
          </button>
        </div>
      )}

      {loadError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          {loadError}
        </div>
      )}

      {/* Toolbar & Sub-tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-fit overflow-x-auto">
          <button
            type="button"
            onClick={() => setSubTab('sessions')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === 'sessions' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            Sessions ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('requests')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === 'requests' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MailPlus className="w-3.5 h-3.5" />
            Requests
            {stats.pendingReqs > 0 && (
              <span className="font-mono text-[10px] font-bold bg-amber-600 text-white px-1.5 py-0.5 rounded">
                {stats.pendingReqs}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('audit')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === 'audit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Audit Log ({auditLogs.length})
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search email, name, or session ID..."
              className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
            />
          </div>
          {subTab === 'sessions' && (
            <select
              aria-label="Filter demo sessions by status"
              value={sessionFilter}
              onChange={(e) => setSessionFilter(e.target.value as typeof sessionFilter)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="expired">Expired</option>
              <option value="revoked">Revoked</option>
            </select>
          )}
          {subTab === 'requests' && (
            <select
              aria-label="Filter demo requests by status"
              value={requestFilter}
              onChange={(e) => setRequestFilter(e.target.value as typeof requestFilter)}
              className="h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg"
            >
              <option value="Pending">Pending Only</option>
              <option value="Approved">Approved</option>
              <option value="Rejected">Rejected</option>
              <option value="all">All Requests</option>
            </select>
          )}
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Sub-tab 1: Sessions */}
      {subTab === 'sessions' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Session / Visitor</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Started / Expires</th>
                <th className="py-3 px-3 text-right">Time Left</th>
                <th className="py-3 px-3 text-center">Granted</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredSessions.map((s) => {
                const eff = getEffectiveStatus(s);
                const remainingSecs = Math.max(0, Math.ceil((s.expiresAtMs - nowTick) / 1000));
                return (
                  <tr key={s.uid} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono text-[11px] font-bold text-slate-900">{s.sessionId}</div>
                      <div className="font-medium text-slate-800">{s.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{s.email}</div>
                    </td>
                    <td className="py-3 px-3">
                      <StatusTag label={s.role} />
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                      <div>In: {new Date(s.createdAtMs).toLocaleString()}</div>
                      <div>Exp: {new Date(s.expiresAtMs).toLocaleString()}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold">
                      {eff === 'active' ? (
                        <span className={remainingSecs <= 300 ? 'text-amber-700' : 'text-emerald-700'}>
                          {formatDemoClock(remainingSecs)}
                        </span>
                      ) : (
                        <span className="text-slate-400">00:00</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-[11px] text-slate-700">
                      <div>{s.totalGrantedMinutes}m</div>
                      {s.extensionCount > 0 && (
                        <div className="text-[10px] text-amber-700">+{s.extensionCount} ext</div>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <StatusTag label={eff === 'active' ? 'Active' : eff === 'revoked' ? 'Suspended' : 'Overdue'} />
                      <div className="text-[10px] text-slate-500 capitalize mt-0.5">{eff}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setExtendMinutes(60);
                            setActionNote('');
                            setExtendTarget({ session: s });
                          }}
                          className="h-7 inline-flex items-center gap-1 px-2.5 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          {eff === 'active' ? 'Extend' : 'Reactivate'}
                        </button>
                        {eff === 'active' && (
                          <button
                            type="button"
                            onClick={() => {
                              setActionNote('');
                              setRevokeTarget(s);
                            }}
                            className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
                            title="Immediately expire and revoke this demo session"
                          >
                            <Ban className="w-3 h-3" />
                            Revoke
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredSessions.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-500">
                    {loading ? 'Loading demo sessions...' : 'No demo sessions match the current filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Sub-tab 2: Additional Access Requests */}
      {subTab === 'requests' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Requester &amp; Session</th>
                <th className="py-3 px-3">Requested</th>
                <th className="py-3 px-3">Reason</th>
                <th className="py-3 px-3">Submitted</th>
                <th className="py-3 px-3">Status / Decision</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRequests.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{r.name}</div>
                    <div className="font-mono text-[11px] text-slate-500">{r.email}</div>
                    <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                      {r.sessionId} · {r.previousRole}
                    </div>
                  </td>
                  <td className="py-3 px-3 font-mono font-semibold text-slate-900">
                    +{r.requestedDurationMinutes}m
                    {r.grantedDurationMinutes !== undefined && (
                      <div className="text-[10px] text-emerald-700 font-normal">
                        Granted +{r.grantedDurationMinutes}m
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 max-w-xs text-slate-700 leading-snug">
                    {r.reason}
                  </td>
                  <td className="py-3 px-3 font-mono text-[11px] text-slate-600">
                    {new Date(r.createdAtMs).toLocaleString()}
                  </td>
                  <td className="py-3 px-3">
                    <StatusTag label={r.status} />
                    {r.reviewedByName && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        by {r.reviewedByName}
                      </div>
                    )}
                    {r.adminNote && (
                      <div className="text-[10px] text-slate-600 italic mt-0.5 max-w-[180px] truncate" title={r.adminNote}>
                        "{r.adminNote}"
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {r.status === 'Pending' ? (
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openApproveModal(r)}
                          className="h-7 inline-flex items-center gap-1 px-2.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setActionNote('');
                            setRejectTarget(r);
                          }}
                          className="h-7 inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                          Reject
                        </button>
                      </div>
                    ) : (
                      <div className="text-right text-[11px] text-slate-400">
                        {r.visitorNotified ? 'Visitor notified' : 'Reviewed'}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filteredRequests.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-xs text-slate-500">
                    {loading ? 'Loading access requests...' : 'No access requests match the current filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Sub-tab 3: Immutable Audit Log */}
      {subTab === 'audit' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <tr>
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-3">Action</th>
                <th className="py-3 px-3">Session / Visitor</th>
                <th className="py-3 px-3">Actor</th>
                <th className="py-3 px-4">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredLogs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                    {new Date(l.createdAtMs).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 whitespace-nowrap">
                      {l.action}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 font-mono text-[11px]">
                    <div className="font-semibold text-slate-900">{l.sessionId}</div>
                    <div className="text-slate-500">{l.targetEmail}</div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">
                    <div className="font-medium">{l.actorName}</div>
                    <div className="text-[10px] text-slate-500">{l.actorRole}</div>
                  </td>
                  <td className="py-2.5 px-4 text-slate-700 max-w-md">
                    {l.details}
                    {(l.previousValue || l.newValue) && (
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5 truncate">
                        {l.previousValue || '—'} → {l.newValue || '—'}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filteredLogs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                    {loading ? 'Loading audit log...' : 'No demo audit events recorded yet.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Extend / Approve Request Modal */}
      <Modal
        open={Boolean(extendTarget)}
        title={
          extendTarget?.request
            ? `Approve Request — ${extendTarget.session.email}`
            : `Extend Demo Session — ${extendTarget?.session.sessionId || ''}`
        }
        subtitle="Configure the additional server-enforced access duration. The visitor will see your update immediately on sign-in."
        onClose={() => setExtendTarget(null)}
      >
        <form onSubmit={handleConfirmExtend} className="space-y-4">
          <div className="grid grid-cols-4 gap-2">
            {PRESET_EXTENSION_MINUTES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setExtendMinutes(m)}
                className={`h-9 rounded-lg border text-xs font-semibold cursor-pointer ${
                  extendMinutes === m
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                +{m}m
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="admin-extend-mins" className="block text-xs font-semibold text-slate-700 mb-1">
              Custom Duration (minutes, 5–1440)
            </label>
            <input
              id="admin-extend-mins"
              type="number"
              min={5}
              max={1440}
              required
              value={extendMinutes}
              onChange={(e) => setExtendMinutes(Number(e.target.value))}
              className="w-full h-10 px-3 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label htmlFor="admin-extend-note" className="block text-xs font-semibold text-slate-700 mb-1">
              Message to Visitor (optional)
            </label>
            <textarea
              id="admin-extend-note"
              rows={2}
              maxLength={500}
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
              placeholder="e.g., Happy to give you extra time for your partner review."
              className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 flex items-start gap-2 text-[11px] text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Action is permanently logged in the Demo Audit Log with your account and timestamp.
            </span>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setExtendTarget(null)}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : extendTarget?.request ? `Approve (+${extendMinutes}m)` : `Grant +${extendMinutes}m`}
            </button>
          </div>
        </form>
      </Modal>

      {/* Revoke Session Modal */}
      <Modal
        open={Boolean(revokeTarget)}
        title={`Revoke Session — ${revokeTarget?.sessionId || ''}`}
        subtitle={`This immediately locks ${revokeTarget?.email || ''} out of all protected demo pages and data.`}
        onClose={() => setRevokeTarget(null)}
      >
        <form onSubmit={handleConfirmRevoke} className="space-y-4">
          <div>
            <label htmlFor="admin-revoke-note" className="block text-xs font-semibold text-slate-700 mb-1">
              Reason (shown to visitor, optional)
            </label>
            <textarea
              id="admin-revoke-note"
              rows={2}
              maxLength={500}
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
              placeholder="e.g., Scheduled preview window completed."
              className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRevokeTarget(null)}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Revoking...' : 'Revoke Access Now'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Request Modal */}
      <Modal
        open={Boolean(rejectTarget)}
        title={`Reject Request — ${rejectTarget?.email || ''}`}
        subtitle="The visitor will see your decision the next time they check their expired demo screen."
        onClose={() => setRejectTarget(null)}
      >
        <form onSubmit={handleConfirmReject} className="space-y-4">
          <div>
            <label htmlFor="admin-reject-note" className="block text-xs font-semibold text-slate-700 mb-1">
              Admin Note (optional)
            </label>
            <textarea
              id="admin-reject-note"
              rows={2}
              maxLength={500}
              value={actionNote}
              onChange={(e) => setActionNote(e.target.value)}
              placeholder="e.g., Please contact our sales team to schedule a guided live session."
              className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Rejecting...' : 'Confirm Rejection'}
            </button>
          </div>
        </form>
      </Modal>

      <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        All session creations, extensions, revocations, approvals, and rejections are enforced by Firestore Security Rules using server timestamps.
      </div>
    </div>
  );
}

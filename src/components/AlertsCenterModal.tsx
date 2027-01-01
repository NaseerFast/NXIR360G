import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Check,
  Copy,
  Mail,
  MessageCircle,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { auth } from '../firebase';
import {
  buildWhatsAppUrl,
  formatAlertsWhatsAppText,
  generateAutomatedAlerts,
  type AutomatedAlertSeverity,
} from '../utils/alertsEngine';
import { loadEnterpriseRegisters } from '../services/enterpriseRegistersStore';

interface AlertsCenterModalProps {
  open: boolean;
  onClose: () => void;
}

export function AlertsCenterModal({ open, onClose }: AlertsCenterModalProps) {
  const {
    fieldReports,
    complianceDocs,
    tenders,
    issues,
    inspections,
    projects,
    isDemoSession,
    profile,
  } = useApp();
  const { activeTenant, activeTenantId } = useTenant();

  const [severityFilter, setSeverityFilter] = useState<'all' | AutomatedAlertSeverity>('all');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [recipientEmail, setRecipientEmail] = useState(profile?.email || '');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('keydown', onKey);
      }
    };
  }, [open, onClose]);

  const registers = useMemo(
    () => loadEnterpriseRegisters(activeTenantId, projects[0]?.id || 'proj-1'),
    [activeTenantId, projects, open]
  );

  const allAlerts = useMemo(
    () =>
      generateAutomatedAlerts({
        fieldReports,
        complianceDocs,
        tenders,
        issues,
        inspections,
        rfis: registers.rfis,
        submittals: registers.submittals,
        snags: registers.snags,
      }),
    [fieldReports, complianceDocs, tenders, issues, inspections, registers]
  );

  const filteredAlerts = useMemo(
    () =>
      severityFilter === 'all'
        ? allAlerts
        : allAlerts.filter((a) => a.severity === severityFilter),
    [allAlerts, severityFilter]
  );

  const criticalCount = allAlerts.filter((a) => a.severity === 'critical').length;
  const orgName = activeTenant?.name || 'NG3GRIDX Workspace';
  const digestText = useMemo(
    () => formatAlertsWhatsAppText(orgName, filteredAlerts),
    [orgName, filteredAlerts]
  );
  const whatsappUrl = useMemo(
    () => buildWhatsAppUrl(digestText, phoneNumber),
    [digestText, phoneNumber]
  );

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(digestText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSendEmail = async () => {
    setEmailFeedback(null);
    const cleanEmail = recipientEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
      setEmailFeedback({ ok: false, text: 'Enter a valid recipient email address.' });
      return;
    }
    if (isDemoSession || !auth.currentUser) {
      setEmailFeedback({
        ok: true,
        text: `Demo mode preview: ${filteredAlerts.length} alert(s) formatted for ${cleanEmail}. Sign in to a live workspace to dispatch emails via Resend.`,
      });
      return;
    }
    setSendingEmail(true);
    try {
      const idToken = await auth.currentUser.getIdToken();
      const resp = await fetch('/api/alerts/send-email', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          toEmail: cleanEmail,
          organisation: orgName,
          alerts: filteredAlerts.slice(0, 20).map((a) => ({
            severity: a.severity,
            title: a.title,
            detail: a.detail,
            dueLabel: a.dueLabel,
          })),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        delivered?: boolean;
        reason?: string;
        error?: string;
      };
      if (!resp.ok) {
        setEmailFeedback({
          ok: false,
          text: data.error || 'Could not dispatch alert email right now.',
        });
      } else if (data.delivered) {
        setEmailFeedback({
          ok: true,
          text: `Digest emailed to ${cleanEmail} (${filteredAlerts.length} items).`,
        });
      } else {
        setEmailFeedback({
          ok: false,
          text:
            data.reason === 'not_configured'
              ? 'Email server key (RESEND_API_KEY) is not configured yet. Use WhatsApp or Copy Digest.'
              : `Email queued but provider returned ${data.reason || 'standby'}.`,
        });
      }
    } catch {
      setEmailFeedback({ ok: false, text: 'Network error while sending email alert.' });
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alerts-center-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden my-auto flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-slate-950 text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="alerts-center-title"
                className="text-base font-display font-bold text-slate-950 leading-tight"
              >
                Automated Alerts Center
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {allAlerts.length} active triggers · {criticalCount} critical · WhatsApp &amp; Email dispatch
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alerts center"
            className="p-1.5 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter Bar */}
        <div className="px-5 py-2.5 border-b border-slate-100 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'all', label: `All (${allAlerts.length})` },
                { id: 'critical', label: `Critical (${criticalCount})` },
                { id: 'warning', label: `Action (${allAlerts.length - criticalCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setSeverityFilter(f.id)}
                className={`h-7 px-2.5 text-xs font-semibold rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  severityFilter === f.id
                    ? 'bg-slate-950 text-white'
                    : 'bg-white text-slate-600 border border-slate-200 hover:text-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-slate-500">
            Covers reviews, TCC/NSITF, bid deadlines, RFIs &amp; snags
          </span>
        </div>

        {/* Alerts List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 min-h-[180px] max-h-[340px]">
          {filteredAlerts.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No active automated alerts for this filter. Everything looks on track.
            </div>
          ) : (
            filteredAlerts.map((alert) => (
              <div
                key={alert.id}
                className="px-5 py-3 flex items-start justify-between gap-3 hover:bg-slate-50/80"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {alert.severity === 'critical' ? (
                    <ShieldAlert className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 leading-snug">
                      {alert.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {alert.detail}
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                    alert.severity === 'critical' ? 'text-red-700' : 'text-amber-700'
                  }`}
                >
                  {alert.dueLabel}
                </span>
              </div>
            ))
          )}
        </div>

        {/* Dispatch Controls */}
        <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 space-y-3">
          {emailFeedback && (
            <div
              role="status"
              className={`rounded-lg border px-3 py-2 text-xs leading-snug ${
                emailFeedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              {emailFeedback.text}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="alert-wa-phone"
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                WhatsApp Number <span className="font-normal text-slate-400">(optional, e.g. 23480...)</span>
              </label>
              <input
                id="alert-wa-phone"
                type="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="2348012345678"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 font-mono"
              />
            </div>

            <div>
              <label
                htmlFor="alert-email-to"
                className="block text-[11px] font-semibold text-slate-700 mb-1"
              >
                Recipient Email
              </label>
              <input
                id="alert-email-to"
                type="email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="director@agency.gov.ng"
                className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="h-9 inline-flex items-center gap-1.5 px-3 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Digest'}
            </button>

            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              Send via WhatsApp
            </a>

            <button
              type="button"
              disabled={sendingEmail || filteredAlerts.length === 0}
              onClick={() => void handleSendEmail()}
              className="h-9 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold text-white bg-slate-950 hover:bg-slate-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
            >
              <Mail className="w-3.5 h-3.5" />
              {sendingEmail ? 'Sending...' : 'Email Digest'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Mail,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  User,
  Inbox,
  Clock,
  Trash2,
  Paperclip,
} from 'lucide-react';
import { GoogleAuthProvider, signInWithPopup, getAuth } from 'firebase/auth';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import { ConfirmDialog, EmptyState, KpiCard, Modal, PageHeader, StatusTag } from './ui/Primitives';

interface GmailMessageSummary {
  id: string;
  threadId: string;
  snippet?: string;
  subject?: string;
  from?: string;
  date?: string;
  unread?: boolean;
}

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.compose',
];

export function GmailInboxView() {
  const {
    profile,
    notify,
    workspaceAccessToken,
    workspaceUserEmail,
    setWorkspaceSession,
    clearWorkspaceSession,
  } = useApp();
  const { terms } = useTenant();

  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedMsg, setSelectedMsg] = useState<any | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Compose Modal State
  const [composeOpen, setComposeOpen] = useState(false);
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [sending, setSending] = useState(false);
  const [sendConfirmOpen, setSendConfirmOpen] = useState(false);

  const accessToken = workspaceAccessToken;
  const googleUserEmail = workspaceUserEmail;

  const handleGoogleWorkspaceSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const auth = getAuth();
      const provider = new GoogleAuthProvider();
      for (const scope of GMAIL_SCOPES) {
        provider.addScope(scope);
      }
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Failed to retrieve Google OAuth access token.');
      }
      setWorkspaceSession(credential.accessToken, result.user.email || profile?.email || 'User');
      notify('success', 'Connected to Gmail successfully.');
      await fetchInbox(credential.accessToken);
    } catch (err: any) {
      console.error('Gmail OAuth error:', err);
      setErrorMsg(err.message || 'Google sign-in was cancelled or blocked.');
    } finally {
      setLoading(false);
    }
  };

  const fetchInbox = async (token: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=25', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        if (res.status === 401) {
          clearWorkspaceSession();
          throw new Error('Session expired or unauthorized. Please reconnect your Google account.');
        }
        throw new Error(`Failed to fetch Gmail messages (${res.status})`);
      }
      const data = await res.json();
      const list = data.messages || [];

      // Fetch summary headers for each message
      const summaries: GmailMessageSummary[] = await Promise.all(
        list.slice(0, 15).map(async (m: { id: string; threadId: string }) => {
          try {
            const detailRes = await fetch(
              `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
              { headers: { Authorization: `Bearer ${token}` } }
            );
            if (!detailRes.ok) return { id: m.id, threadId: m.threadId, subject: '(Unable to load)' };
            const detail = await detailRes.json();
            const headers = detail.payload?.headers || [];
            const getH = (name: string) => headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
            const unread = (detail.labelIds || []).includes('UNREAD');
            return {
              id: m.id,
              threadId: m.threadId,
              snippet: detail.snippet,
              subject: getH('Subject') || '(No Subject)',
              from: getH('From') || 'Unknown Sender',
              date: getH('Date') || '',
              unread,
            };
          } catch {
            return { id: m.id, threadId: m.threadId, subject: '(Error)' };
          }
        })
      );
      setMessages(summaries);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (workspaceAccessToken && messages.length === 0) {
      void fetchInbox(workspaceAccessToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceAccessToken]);

  const loadMessageDetails = async (id: string) => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Failed to load message content.');
      const data = await res.json();
      const headers = data.payload?.headers || [];
      const getH = (name: string) => headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      
      let decodedBody = data.snippet || '';
      // Simple parser for plain text parts
      const parts = data.payload?.parts || [];
      const textPart = parts.find((p: any) => p.mimeType === 'text/plain');
      if (textPart?.body?.data) {
        decodedBody = atob(textPart.body.data.replace(/-/g, '+').replace(/_/g, '/'));
      } else if (data.payload?.body?.data) {
        decodedBody = atob(data.payload.body.data.replace(/-/g, '+').replace(/_/g, '/'));
      }

      setSelectedMsg({
        id: data.id,
        subject: getH('Subject'),
        from: getH('From'),
        to: getH('To'),
        date: getH('Date'),
        body: decodedBody,
      });
    } catch (err: any) {
      notify('error', err.message || 'Could not load email message.');
    } finally {
      setLoading(false);
    }
  };

  // MANDATORY USER CONFIRMATION before sending email on behalf of user
  const handleSendEmail = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    if (!recipient.trim() || !subject.trim() || !bodyText.trim()) {
      notify('error', 'Please fill in recipient, subject, and message body.');
      return;
    }
    setSendConfirmOpen(true);
  };

  const executeSendEmail = async () => {
    if (!accessToken) return;
    setSendConfirmOpen(false);
    setSending(true);
    try {
      const emailLines = [
        `To: ${recipient.trim()}`,
        `Subject: ${subject.trim()}`,
        'Content-Type: text/plain; charset="UTF-8"',
        'MIME-Version: 1.0',
        '',
        bodyText.trim(),
      ];
      const rawEmail = btoa(unescape(encodeURIComponent(emailLines.join('\n'))))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');

      const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ raw: rawEmail }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error?.message || `Failed to send email (${res.status})`);
      }

      notify('success', 'Email sent successfully via Gmail.');
      setComposeOpen(false);
      setRecipient('');
      setSubject('');
      setBodyText('');
      await fetchInbox(accessToken);
    } catch (err: any) {
      notify('error', err.message || 'Failed to send email.');
    } finally {
      setSending(false);
    }
  };

  const filteredMessages = messages.filter((m) => {
    const q = searchQuery.toLowerCase();
    if (!q) return true;
    return (
      (m.subject || '').toLowerCase().includes(q) ||
      (m.from || '').toLowerCase().includes(q) ||
      (m.snippet || '').toLowerCase().includes(q)
    );
  });

  if (!accessToken) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Gmail Communications"
          subtitle="Connect your Google Workspace Gmail account to manage communications, tender notices, and project correspondence."
        />

        <div className="max-w-xl mx-auto bg-white border border-slate-200 rounded-2xl p-8 shadow-sm text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-red-50 border border-red-100 text-red-600 flex items-center justify-center mx-auto shadow-xs">
            <Mail className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-display font-bold text-slate-900">
              Connect Gmail to NG3GRIDX
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed max-w-md mx-auto">
              Securely access your mailbox to review stakeholder updates, respond to tender inquiries, and send formal contract notifications with permission from your Google account.
            </p>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-900 text-left">
              {errorMsg}
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGoogleWorkspaceSignIn()}
            className="w-full h-12 inline-flex items-center justify-center gap-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer shadow-sm"
          >
            <svg className="w-5 h-5 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>{loading ? 'Connecting to Google...' : 'Sign in with Google to Connect Gmail'}</span>
          </button>

          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-500 pt-2">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>OAuth access tokens are held securely in memory only.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Gmail Communications"
        subtitle={`Connected as ${googleUserEmail || profile?.email}`}
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchInbox(accessToken)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => setComposeOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Compose Email
            </button>
          </div>
        }
      />

      {errorMsg && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Inbox List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs">
          <div className="p-3 border-b border-slate-200">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages..."
                className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-slate-500"
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
            {filteredMessages.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No messages found in your inbox.
              </div>
            ) : (
              filteredMessages.map((m) => {
                const isSelected = selectedMsg?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void loadMessageDetails(m.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer space-y-1 ${
                      isSelected
                        ? 'bg-amber-50/70 border-l-4 border-amber-600'
                        : m.unread
                        ? 'bg-slate-50 font-semibold'
                        : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-slate-900 truncate">{m.from}</span>
                      <span className="text-[10px] text-slate-400 shrink-0 font-mono">
                        {m.date ? m.date.slice(0, 16) : ''}
                      </span>
                    </div>
                    <div className="text-xs text-slate-900 font-medium truncate">{m.subject}</div>
                    <p className="text-[11px] text-slate-500 line-clamp-1">{m.snippet}</p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Message Reader */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 min-h-[500px] flex flex-col shadow-xs">
          {selectedMsg ? (
            <div className="space-y-4 flex-1">
              <div className="border-b border-slate-200 pb-4 space-y-2">
                <h3 className="text-base font-display font-bold text-slate-900">
                  {selectedMsg.subject}
                </h3>
                <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-semibold text-slate-900">From: </span>
                    <span className="font-mono">{selectedMsg.from}</span>
                  </div>
                  <div className="font-mono text-slate-500">{selectedMsg.date}</div>
                </div>
              </div>

              <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed py-2 bg-slate-50 border border-slate-200 p-4 rounded-lg font-mono">
                {selectedMsg.body}
              </div>

              <div className="flex items-center justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setRecipient(selectedMsg.from.match(/<([^>]+)>/)?.[1] || selectedMsg.from);
                    setSubject(`Re: ${selectedMsg.subject}`);
                    setComposeOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Reply via Gmail
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-slate-400 space-y-2">
              <Inbox className="w-10 h-10 stroke-1" />
              <div className="text-xs font-semibold text-slate-700">Select an email to read</div>
              <p className="text-[11px] text-slate-500 max-w-xs">
                Choose a message from your inbox on the left to inspect content or reply.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Compose Modal */}
      <Modal
        open={composeOpen}
        title="Compose & Send Email via Gmail"
        subtitle={`Sending from ${googleUserEmail || profile?.email}`}
        onClose={() => setComposeOpen(false)}
      >
        <form onSubmit={handleSendEmail} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">To (Recipient Email) *</label>
            <input
              type="email"
              required
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="contractor@domain.com"
              className="w-full h-9 px-3 text-xs font-mono bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Subject *</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Tender Clarification Response — Lot 5"
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Message Body *</label>
            <textarea
              required
              rows={6}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              placeholder="Type your formal project communication or response here..."
              className="w-full p-2.5 text-xs bg-white border border-slate-300 rounded-lg font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setComposeOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Sending via Gmail...' : 'Send Email'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={sendConfirmOpen}
        title="Confirm Outbound Gmail Message"
        message={`Send email to "${recipient.trim()}" with subject "${subject.trim()}" using your connected Gmail account (${googleUserEmail || profile?.email})?`}
        confirmLabel="Send Email"
        onCancel={() => setSendConfirmOpen(false)}
        onConfirm={() => void executeSendEmail()}
      />
    </div>
  );
}

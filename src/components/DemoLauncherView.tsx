import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ClipboardCheck,
  Clock,
  Compass,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Link2,
  MapPin,
  Play,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type { UserRole } from '../types';
import { useApp } from '../context/AppContext';
import { DEMO_FIXED_DURATION_MINUTES } from '../services/demoAccessService';
import {
  DEMO_ROLE_OPTIONS,
  DemoExpiredModal,
  buildDemoShareUrl,
} from './DemoSessionUI';

interface DemoLauncherViewProps {
  onBackToSignIn: () => void;
  onStartDemo: (minutes: number, role: UserRole) => void;
  onEndDemo: () => void;
  demoExpired: boolean;
  demoDurationMinutes: number;
}

const TOUR_PREVIEW_STEPS = [
  {
    number: '01',
    role: 'Site Engineer',
    title: 'Offline Site Report & Watermarked Photo',
    summary: 'Draft reports offline with IndexedDB queuing and GPS + timestamp stamps.',
    icon: WifiOff,
  },
  {
    number: '02',
    role: 'Supervising Consultant',
    title: 'Verify Reports Before Progress Counts',
    summary: 'Review contractor updates and record auditable sign-off decisions.',
    icon: ClipboardCheck,
  },
  {
    number: '03',
    role: 'Quality & Claims Proof',
    title: 'Geo-Tagged Evidence Gallery',
    summary: 'Every photo tied to project, site, activity, capture time, and uploader.',
    icon: Camera,
  },
  {
    number: '04',
    role: 'Project Manager',
    title: 'Multi-Site GIS Corridor Map',
    summary: 'Track stalled sites, access issues, and regional clusters at a glance.',
    icon: MapPin,
  },
  {
    number: '05',
    role: 'Executive / Client',
    title: 'Board-Ready Health & PDF Brief',
    summary: 'Weighted progress, commercial exposure, and printable portfolio brief.',
    icon: FileText,
  },
];

const ROLE_HINTS: Record<UserRole, string> = {
  Executive: 'Opens on the portfolio dashboard with health scoring and PDF brief export.',
  'Project Manager': 'Opens on project delivery tracking, milestones, and site oversight.',
  'Site Engineer': 'Opens on mobile-ready field reporting and offline photo capture.',
  Consultant: 'Opens on the consultant review queue and evidence verification tools.',
  Finance: 'Opens on payment certificates (IPCs), variations, and exposure tracking.',
  'Quantity Surveyor': 'Opens on IPC valuations, variation pricing, and physical-vs-cost checks.',
  'HSE Officer': 'Opens on safety inspections, hazard logs, and field safety observations.',
  Subcontractor: 'Opens scoped to assigned work packages for daily site logs and photo proof.',
  'External Auditor': 'Opens read-only across verified evidence, IPCs, variations, and audit exports.',
  'QA/QC Inspector': 'Opens on report verification, materials inspections, and photo QA checks.',
  'Document Controller': 'Opens on project records, instructions, drawings, and register exports.',
  'Procurement Officer': 'Opens on tenders, sealed bids, evaluation matrices, and award workflows.',
  Administrator: 'Opens with full demo workspace view across roles, templates, and controls.',
};

function buildDemoPageUrl(): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('view', 'demo');
  return url.toString();
}

function readInitialAuthTab(): 'login' | 'signup' {
  if (typeof window === 'undefined') return 'login';
  return new URLSearchParams(window.location.search).get('mode') === 'signup' ? 'signup' : 'login';
}

export function DemoLauncherView({
  onBackToSignIn,
  onStartDemo,
  onEndDemo,
  demoExpired,
}: DemoLauncherViewProps) {
  const {
    signInWithGoogle,
    signInWithFirebaseEmail,
    registerWithFirebaseEmail,
    signingIn,
    authError,
    clearAuthError,
    sessionNotice,
    clearSessionNotice,
    pendingDemoRoleIntent,
    firebaseUser,
    isMasterAdmin,
    isPlatformUser,
    expiredDemoSession,
    demoRequestsForVisitor,
    submitExpiredDemoRequest,
    clearExpiredDemoForNewSignup,
    dismissDemoExpired,
  } = useApp();

  const [role, setRole] = useState<UserRole>(pendingDemoRoleIntent || 'Executive');
  const [authTab, setAuthTab] = useState<'login' | 'signup'>(readInitialAuthTab);
  const [showEmailForm, setShowEmailForm] = useState<boolean>(() => readInitialAuthTab() === 'signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedDirect, setCopiedDirect] = useState(false);
  const [copiedPage, setCopiedPage] = useState(false);

  const directShareUrl = useMemo(
    () => buildDemoShareUrl(DEMO_FIXED_DURATION_MINUTES, role),
    [role]
  );
  const demoPageUrl = useMemo(() => buildDemoPageUrl(), []);
  const displayError = localError || authError;
  const isSignedInAdmin = Boolean(firebaseUser && (isMasterAdmin || isPlatformUser));

  const handleCopyDirect = async () => {
    try {
      await navigator.clipboard.writeText(directShareUrl);
      setCopiedDirect(true);
      window.setTimeout(() => setCopiedDirect(false), 2200);
    } catch {
      setCopiedDirect(false);
    }
  };

  const handleCopyPage = async () => {
    try {
      await navigator.clipboard.writeText(demoPageUrl);
      setCopiedPage(true);
      window.setTimeout(() => setCopiedPage(false), 2200);
    } catch {
      setCopiedPage(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (authTab === 'login') {
      if (!password) {
        setLocalError('Please enter your password.');
        return;
      }
      await signInWithFirebaseEmail(
        { email: cleanEmail, password },
        { demoMode: true, demoRole: role }
      );
      return;
    }
    if (name.trim().length < 2) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match.');
      return;
    }
    const ok = await registerWithFirebaseEmail(
      { name: name.trim(), email: cleanEmail, password },
      { demoMode: true, demoRole: role }
    );
    if (ok) {
      setPassword('');
      setConfirmPassword('');
      setAuthTab('login');
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f7fa] grid lg:grid-cols-12">
      {/* Left Sandbox & Walkthrough Overview */}
      <div className="relative lg:col-span-7 bg-slate-950 text-white min-h-[320px] lg:min-h-screen overflow-hidden flex flex-col justify-between p-6 sm:p-10 lg:p-12">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(217,119,6,0.16),transparent_42%),radial-gradient(circle_at_85%_85%,rgba(51,65,85,0.45),transparent_50%)]"
        />

        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-600 text-white font-display font-bold text-sm flex items-center justify-center">
              NG
            </div>
            <span className="text-xl font-display font-bold text-white tracking-tight">
              NG3GRIDX
            </span>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs font-mono text-amber-300 border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 rounded-md">
            <Compass className="w-3.5 h-3.5" />
            60-Min Managed Sandbox
          </span>
        </div>

        <div className="relative z-10 max-w-2xl space-y-6 my-8 lg:my-0">
          <div className="space-y-3">
            <h1
              className="text-3xl sm:text-4xl font-display font-bold text-white leading-[1.14] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              Explore NG3GRIDX before you commit.
            </h1>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              Every new visitor receives an authoritative 60-minute demo session backed by server timestamps. Refreshing, switching roles, or signing back in with the same email retains your original countdown.
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Included 5-Step Guided Walkthrough
            </div>
            <ol className="divide-y divide-white/10 rounded-xl border border-white/10 bg-white/[0.03] overflow-hidden">
              {TOUR_PREVIEW_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <li
                    key={step.number}
                    className="flex items-start gap-3.5 px-4 py-3 hover:bg-white/[0.03] transition-colors"
                  >
                    <span className="font-mono text-[11px] font-bold text-amber-400 mt-0.5 shrink-0">
                      {step.number}
                    </span>
                    <div className="w-7 h-7 rounded-md bg-slate-800/90 border border-white/10 text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <span className="text-xs sm:text-[13px] font-semibold text-white">
                          {step.title}
                        </span>
                        <span className="text-[11px] text-slate-400 shrink-0">{step.role}</span>
                      </div>
                      <p className="text-[11px] text-slate-300 leading-snug mt-0.5">
                        {step.summary}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Built for civil engineering contractors, supervising consultants, and project directors.</span>
        </div>
      </div>

      {/* Right Demo Configurator & Auth Gate */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 bg-white">
        <div className="w-full max-w-sm space-y-5">
          <button
            type="button"
            onClick={onBackToSignIn}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Sign In
          </button>

          <div>
            <h2 className="text-2xl font-display font-bold text-slate-900">
              Start your 60-minute demo
            </h2>
            <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">
              Select a starting role, then sign in or register to activate your unique 60-minute sandbox session.
            </p>
          </div>

          {sessionNotice && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed flex items-start gap-2"
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <span className="flex-1">{sessionNotice}</span>
              <button
                type="button"
                onClick={clearSessionNotice}
                aria-label="Dismiss notice"
                className="text-amber-700 hover:text-amber-950 cursor-pointer text-xs font-bold"
              >
                ×
              </button>
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 leading-relaxed"
            >
              {displayError}
            </div>
          )}

          {/* Fixed Authoritative 60-Minute Badge */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center shrink-0">
                <Clock className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900">60 Minutes · Server-Verified</div>
                <div className="text-[11px] text-slate-600">
                  Locked per email account
                </div>
              </div>
            </div>
            <span className="font-mono text-xs font-bold text-slate-900 bg-white border border-slate-200 px-2 py-1 rounded-md">
              60:00
            </span>
          </div>

          <div className="space-y-4">
            {/* Starting Role Selector */}
            <div className="space-y-1.5">
              <label htmlFor="demo-page-role" className="block text-xs font-semibold text-slate-800">
                Start as role
              </label>
              <select
                id="demo-page-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full h-11 px-3 text-sm font-medium text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-700 cursor-pointer"
              >
                {DEMO_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.role} value={opt.role}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 leading-snug">
                {ROLE_HINTS[role]}
              </p>
            </div>

            {isSignedInAdmin ? (
              <button
                type="button"
                onClick={() => onStartDemo(DEMO_FIXED_DURATION_MINUTES, role)}
                className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer shadow-xs"
              >
                <Play className="w-4 h-4 fill-current" />
                Launch Admin Demo Preview
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={signingIn}
                  onClick={() => void signInWithGoogle({ demoMode: true, demoRole: role })}
                  className="w-full h-11 inline-flex items-center justify-center gap-2.5 px-4 bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer shadow-xs"
                >
                  <svg className="w-4 h-4 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                  <span>{signingIn ? 'Opening Google...' : 'Continue with Google to Enter Demo'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowEmailForm((v) => !v)}
                  className="w-full h-9 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  {showEmailForm ? 'Hide email registration' : 'Or use email & password'}
                </button>

                {showEmailForm && (
                  <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="grid grid-cols-2 p-0.5 bg-slate-200/70 rounded-lg">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('login');
                          setLocalError(null);
                          clearAuthError();
                        }}
                        className={`h-7 text-[11px] font-semibold rounded-md cursor-pointer ${
                          authTab === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        Existing Email
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('signup');
                          setLocalError(null);
                          clearAuthError();
                        }}
                        className={`h-7 text-[11px] font-semibold rounded-md cursor-pointer ${
                          authTab === 'signup' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        New Email
                      </button>
                    </div>

                    <form onSubmit={handleEmailSubmit} className="space-y-2.5" noValidate>
                      {authTab === 'signup' && (
                        <input
                          type="text"
                          required
                          placeholder="Full name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      )}
                      <input
                        type="email"
                        required
                        placeholder="Work email address"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          placeholder={authTab === 'signup' ? 'Create password (8+ chars)' : 'Password'}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full h-9 pl-3 pr-9 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      {authTab === 'signup' && (
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          placeholder="Confirm password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      )}
                      <button
                        type="submit"
                        disabled={signingIn}
                        className="w-full h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        <span>
                          {signingIn
                            ? 'Please wait...'
                            : authTab === 'login'
                            ? 'Sign In to Demo'
                            : 'Create Demo Account'}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Share Options */}
          <div className="border-t border-slate-200 pt-4 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Share with a client or stakeholder
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyDirect()}
                className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {copiedDirect ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{copiedDirect ? 'Copied!' : 'Direct Link'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyPage()}
                className="h-9 inline-flex items-center justify-center gap-1.5 px-3 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {copiedPage ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{copiedPage ? 'Copied!' : 'Demo Page Link'}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-slate-600">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <span>
              Demo data stays isolated from live client workspaces, and your 60-minute timer is enforced server-side.
            </span>
          </div>
        </div>
      </div>

      <DemoExpiredModal
        open={demoExpired}
        expiredSession={expiredDemoSession}
        visitorRequests={demoRequestsForVisitor}
        onSubmitRequest={submitExpiredDemoRequest}
        onRegisterAnotherEmail={async () => {
          await clearExpiredDemoForNewSignup();
          setShowEmailForm(true);
          setAuthTab('signup');
        }}
        onExitToLogin={() => {
          dismissDemoExpired();
          onEndDemo();
          onBackToSignIn();
        }}
      />
    </div>
  );
}

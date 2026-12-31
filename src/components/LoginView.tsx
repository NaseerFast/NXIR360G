import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  Clock,
  Database,
  Eye,
  EyeOff,
  Play,
  Settings2,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { laragonMysqlService } from '../services/laragonMysqlService';
import { GOV_TENANT_ID, useTenant } from '../context/TenantContext';
import { SafeImage } from './ui/Primitives';
import { DemoLauncherView } from './DemoLauncherView';
import {
  DEMO_TRACKS,
  formatProspectLabel,
  parseDemoUrlParams,
  type DemoTrackId,
} from '../services/demoSandboxService';

function readInitialAuthView(): 'login' | 'demo' {
  if (typeof window === 'undefined') return 'login';
  return parseDemoUrlParams().shouldOpenDemo ? 'demo' : 'login';
}

function readInitialAuthMode(): 'login' | 'signup' {
  if (typeof window === 'undefined') return 'login';
  return new URLSearchParams(window.location.search).get('auth') === 'signup' ? 'signup' : 'login';
}

const GOOGLE_MARK = (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
    />
    <path
      fill="#34A853"
      d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
    />
  </svg>
);

const TRACK_SHORT_LABELS: Record<DemoTrackId, string> = {
  executive: 'Executive',
  field_verification: 'Field Loop',
  commercial: 'Commercial',
  vendor_bidding: 'Vendor Bid',
};

export function LoginView() {
  const { tenants } = useTenant();
  const {
    signInWithLaragon,
    registerWithLaragon,
    signInWithGoogle,
    signInWithFirebaseEmail,
    registerWithFirebaseEmail,
    sendFirebasePasswordReset,
    signingIn,
    authError,
    clearAuthError,
    sessionNotice,
    clearSessionNotice,
    startDemoSandbox,
    activeDemoTrack,
    activeDemoSector,
    demoRefSlug,
  } = useApp();

  const [view, setView] = useState<'login' | 'demo'>(readInitialAuthView);
  const [portalType, setPortalType] = useState<'staff' | 'vendor'>('staff');
  const [mode, setMode] = useState<'login' | 'signup'>(readInitialAuthMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [tenantId, setTenantId] = useState<string>(GOV_TENANT_ID);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [endpointUrl, setEndpointUrl] = useState<string>(() => laragonMysqlService.getEndpointUrl());
  const [showEndpointConfig, setShowEndpointConfig] = useState(false);
  const [draftEndpoint, setDraftEndpoint] = useState<string>(() => laragonMysqlService.getEndpointUrl());
  const [endpointStatusMsg, setEndpointStatusMsg] = useState<string | null>(null);
  const [testingEndpoint, setTestingEndpoint] = useState(false);

  const selectableTenants = tenants.filter((t) => t.status !== 'Suspended');
  const isVendorPortal = portalType === 'vendor';
  const displayError = localError || authError;
  const parsedDemo = parseDemoUrlParams();
  const prospectLabel = formatProspectLabel(parsedDemo.refSlug || demoRefSlug);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onPopState = () => setView(readInitialAuthView());
    window.addEventListener('popstate', onPopState);
    return () => {
      if (typeof window.removeEventListener === 'function') {
        window.removeEventListener('popstate', onPopState);
      }
    };
  }, []);

  const switchView = (next: 'login' | 'demo') => {
    setView(next);
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (next === 'demo') {
      url.searchParams.set('view', 'demo');
    } else {
      url.searchParams.delete('view');
    }
    window.history.pushState({}, '', url.toString());
  };

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setLocalError(null);
    clearAuthError();
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (next === 'signup') {
      url.searchParams.set('auth', 'signup');
    } else {
      url.searchParams.delete('auth');
    }
    window.history.replaceState({}, '', url.toString());
  };

  const switchPortal = (next: 'staff' | 'vendor') => {
    setPortalType(next);
    setLocalError(null);
    clearAuthError();
  };

  const handleSaveEndpoint = async () => {
    setEndpointStatusMsg(null);
    setLocalError(null);
    const trimmed = draftEndpoint.trim();
    if (!trimmed) {
      laragonMysqlService.setRuntimeEndpointUrl('');
      setEndpointUrl('');
      setEndpointStatusMsg('External SQL API URL cleared.');
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setLocalError('API URL must start with https:// or http://');
        return;
      }
    } catch {
      setLocalError('Enter a valid API URL (for example https://your-api.com/api).');
      return;
    }
    laragonMysqlService.setRuntimeEndpointUrl(trimmed);
    const normalized = laragonMysqlService.getEndpointUrl();
    setEndpointUrl(normalized);
    setDraftEndpoint(normalized);
    setTestingEndpoint(true);
    try {
      const status = await laragonMysqlService.checkHealth();
      setEndpointStatusMsg(
        status.mode === 'CONNECTED_LIVE'
          ? 'Connected to SQL API. You can now sign in or create an account.'
          : status.message
      );
    } finally {
      setTestingEndpoint(false);
    }
  };

  const handleGoogleContinue = () => {
    if (isVendorPortal && mode === 'signup' && !organisation.trim()) {
      setLocalError(
        'Enter your company or contractor name below first, then continue with Google.'
      );
      return;
    }
    void signInWithGoogle(
      isVendorPortal
        ? {
            role: 'Subcontractor',
            tenantId,
            organisation: organisation.trim() || undefined,
          }
        : undefined
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }

    if (mode === 'login') {
      if (!password) {
        setLocalError('Please enter your password.');
        return;
      }
      if (endpointUrl) {
        await signInWithLaragon({ email: cleanEmail, password });
      } else {
        await signInWithFirebaseEmail({ email: cleanEmail, password });
      }
      return;
    }

    if (name.trim().length < 2) {
      setLocalError('Please enter your full name.');
      return;
    }
    if (isVendorPortal && organisation.trim().length < 2) {
      setLocalError('Please enter your company or contractor name.');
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

    const signupRole = isVendorPortal ? 'Subcontractor' : 'Site Engineer';

    if (endpointUrl) {
      await registerWithLaragon({
        name: name.trim(),
        email: cleanEmail,
        password,
        organisation: organisation.trim() || undefined,
        tenantId,
        role: signupRole,
      });
    } else {
      const ok = await registerWithFirebaseEmail(
        {
          name: name.trim(),
          email: cleanEmail,
          password,
        },
        {
          role: signupRole,
          tenantId,
          organisation: organisation.trim() || undefined,
        }
      );
      if (ok) {
        setPassword('');
        setConfirmPassword('');
        switchMode('login');
      }
    }
  };

  const quickLaunchTrack = (trackId: DemoTrackId) => {
    startDemoSandbox({
      trackId,
      sector: parsedDemo.sector || activeDemoSector || 'GOVERNMENT',
      refSlug: parsedDemo.refSlug || demoRefSlug,
    });
  };

  if (view === 'demo') {
    return (
      <DemoLauncherView
        initialTrack={parsedDemo.trackId || activeDemoTrack}
        initialSector={parsedDemo.sector || activeDemoSector}
        refSlug={parsedDemo.refSlug || demoRefSlug}
        onBackToSignIn={() => switchView('login')}
        onLaunchSandbox={(opts) => startDemoSandbox(opts)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-white grid lg:grid-cols-12 items-stretch">
      {/* Left Architectural Brand & Instant Sandbox Column */}
      <aside className="hidden lg:flex lg:col-span-6 relative bg-slate-950 overflow-hidden flex-col justify-between p-10 xl:p-14">
        <SafeImage
          src="/src/assets/images/login_hero_highway_1798316704139.jpg"
          alt="Multi-lane highway interchange infrastructure construction corridor"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/65 to-slate-950/40" />

        {/* Brand Header */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-600 text-white font-display font-bold text-sm flex items-center justify-center shrink-0">
              NG
            </div>
            <span className="text-xl font-display font-bold text-white tracking-tight">
              NG3GRIDX
            </span>
          </div>
          <span className="text-xs font-medium text-slate-300 tracking-wide">
            Capital Projects · Delivery Control
          </span>
        </div>

        {/* Center Editorial Statement */}
        <div className="relative z-10 max-w-xl space-y-6 my-auto py-12">
          {prospectLabel && (
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-amber-400">
              Prepared for {prospectLabel}
            </p>
          )}
          <h1
            className="text-4xl xl:text-[46px] font-display font-bold text-white leading-[1.08] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            From active site reports to executive delivery control.
          </h1>
          <p className="text-[15px] text-slate-200 leading-relaxed max-w-lg">
            Unify mobile field inspections, GPS-tagged evidence, certified payments, and sealed vendor bidding in one accountable workspace.
          </p>
          <p className="text-xs font-medium text-slate-300 pt-2 border-t border-white/15 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span>Field Verification</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Weighted BOQ Progress</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Offline Queue</span>
            <span aria-hidden="true" className="text-slate-500">·</span>
            <span>Multi-State GIS</span>
          </p>
        </div>

        {/* Instant Sandbox Launch Strip */}
        <div className="relative z-10 border-t border-white/15 pt-6 space-y-3.5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-display font-semibold text-white">
                Zero-login interactive sandbox
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Jump straight into a scenario track — no account or countdown.
              </p>
            </div>
            <button
              type="button"
              onClick={() => switchView('demo')}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-950 bg-white hover:bg-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>All Tracks</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {DEMO_TRACKS.map((track) => (
              <button
                key={track.id}
                type="button"
                onClick={() => quickLaunchTrack(track.id)}
                className="group h-10 px-2.5 rounded-lg bg-white/10 hover:bg-amber-600 text-white border border-white/15 hover:border-amber-500 text-xs font-medium flex items-center justify-between gap-1.5 transition-colors cursor-pointer"
              >
                <span className="truncate">{TRACK_SHORT_LABELS[track.id]}</span>
                <Play className="w-3 h-3 fill-current opacity-75 group-hover:opacity-100 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Right Authentication Canvas */}
      <main className="lg:col-span-6 flex flex-col min-h-screen bg-white">
        {/* Top Utility Header */}
        <header className="h-16 px-6 sm:px-10 flex items-center justify-between gap-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-8 h-8 rounded-lg bg-amber-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
              NG
            </div>
            <span className="text-base font-display font-bold text-slate-950 tracking-tight">
              NG3GRIDX
            </span>
          </div>
          <div className="hidden lg:block text-xs text-slate-500">
            {isVendorPortal ? 'External Vendor & Contractor Portal' : 'Organization Member Access'}
          </div>

          <button
            type="button"
            onClick={() => switchView('demo')}
            className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 hover:text-amber-950 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Try Sandbox</span>
          </button>
        </header>

        {/* Centered Form Column */}
        <div className="flex-1 flex items-center justify-center px-6 sm:px-10 py-8 sm:py-12">
          <div className="w-full max-w-[440px] space-y-6">
            {/* Primary Mode Underline Tabs */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="flex items-center gap-6 border-b border-slate-200"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`pb-3 -mb-px text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'login'
                    ? isVendorPortal
                      ? 'border-amber-600 text-slate-950'
                      : 'border-slate-950 text-slate-950'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                onClick={() => switchMode('signup')}
                className={`pb-3 -mb-px text-sm font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'signup'
                    ? isVendorPortal
                      ? 'border-amber-600 text-slate-950'
                      : 'border-slate-950 text-slate-950'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                Create account
              </button>
            </div>

            {/* Dynamic Heading */}
            <div className="space-y-1.5">
              <h2
                className="text-2xl sm:text-[28px] font-display font-bold text-slate-950 tracking-tight leading-tight"
                style={{ textWrap: 'balance' }}
              >
                {isVendorPortal
                  ? mode === 'login'
                    ? 'Contractor bid portal'
                    : 'Register your company'
                  : mode === 'login'
                  ? 'Welcome back'
                  : 'Create your workspace account'}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                {isVendorPortal
                  ? mode === 'login'
                    ? 'Access open tenders, compliance records, and your sealed bids.'
                    : 'Set up vendor access to inspect scope and submit sealed bids.'
                  : mode === 'login'
                  ? 'Sign in with Google or your workspace email to continue.'
                  : 'Get started with field reporting, verification, and delivery tracking.'}
              </p>
            </div>

            {/* Portal Selector (Quiet Two-Option Toggle) */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium mr-1">Signing in as:</span>
              <button
                type="button"
                onClick={() => switchPortal('staff')}
                aria-pressed={!isVendorPortal}
                className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-md border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  !isVendorPortal
                    ? 'bg-slate-950 border-slate-950 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5" />
                Staff &amp; Engineers
              </button>
              <button
                type="button"
                onClick={() => switchPortal('vendor')}
                aria-pressed={isVendorPortal}
                className={`h-8 px-3 inline-flex items-center gap-1.5 rounded-md border font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  isVendorPortal
                    ? 'bg-amber-700 border-amber-700 text-white'
                    : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5" />
                Vendor / Subcontractor
              </button>
            </div>

            {/* Notices & Errors */}
            {sessionNotice && (
              <div
                role="status"
                className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 leading-relaxed flex items-start gap-2.5"
              >
                <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                <span className="flex-1">{sessionNotice}</span>
                <button
                  type="button"
                  onClick={clearSessionNotice}
                  aria-label="Dismiss notice"
                  className="text-amber-700 hover:text-amber-950 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {displayError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 leading-relaxed flex items-start justify-between gap-2"
              >
                <span>{displayError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setLocalError(null);
                    clearAuthError();
                  }}
                  aria-label="Dismiss error"
                  className="text-red-700 hover:text-red-950 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Google Single Sign-On */}
            <button
              type="button"
              disabled={signingIn}
              onClick={handleGoogleContinue}
              className="w-full h-11 flex items-center justify-center gap-2.5 px-4 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-60 text-slate-900 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              {GOOGLE_MARK}
              <span>
                {signingIn
                  ? 'Opening Google Sign-In...'
                  : isVendorPortal
                  ? 'Continue as Vendor with Google'
                  : 'Continue with Google'}
              </span>
            </button>

            <div className="relative flex items-center gap-3">
              <div className="flex-1 border-t border-slate-200" />
              <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                {endpointUrl ? 'or SQL API email & password' : 'or continue with email'}
              </span>
              <div className="flex-1 border-t border-slate-200" />
            </div>

            {/* Email & Password Form */}
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {mode === 'signup' && (
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <div className={isVendorPortal ? 'sm:col-span-2' : 'sm:col-span-1'}>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Full Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Engr. Amina Yusuf"
                      className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                    />
                  </div>
                  {!isVendorPortal && (
                    <div>
                      <label
                        htmlFor="auth-org"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Department <span className="font-normal text-slate-400">(optional)</span>
                      </label>
                      <input
                        id="auth-org"
                        type="text"
                        value={organisation}
                        onChange={(e) => setOrganisation(e.target.value)}
                        placeholder="Ministry / Firm"
                        className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                      />
                    </div>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-semibold text-slate-700 mb-1.5"
                >
                  Work Email
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                />
              </div>

              {(mode === 'signup' || isVendorPortal) && (
                <div className="grid sm:grid-cols-2 gap-3.5 pt-1">
                  <div className={isVendorPortal ? 'sm:col-span-2' : 'sm:col-span-2'}>
                    <label
                      htmlFor="auth-tenant"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      {isVendorPortal ? 'Contracting Organization' : 'Organization Workspace'}
                    </label>
                    <select
                      id="auth-tenant"
                      value={tenantId}
                      onChange={(e) => setTenantId(e.target.value)}
                      className="w-full h-11 px-3 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                    >
                      {(selectableTenants.length > 0 ? selectableTenants : tenants).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.sectorType === 'GOVERNMENT' ? 'Public MDA' : 'Private'})
                        </option>
                      ))}
                    </select>
                  </div>

                  {isVendorPortal && (
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="auth-org"
                        className="block text-xs font-semibold text-slate-700 mb-1.5"
                      >
                        Company / Contractor Name{' '}
                        {mode === 'signup' ? (
                          <span className="text-red-600">*</span>
                        ) : (
                          <span className="font-normal text-slate-400">(for new vendors)</span>
                        )}
                      </label>
                      <input
                        id="auth-org"
                        type="text"
                        value={organisation}
                        onChange={(e) => setOrganisation(e.target.value)}
                        placeholder="e.g., Meridian Civil Engineering Ltd"
                        className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                      />
                    </div>
                  )}
                </div>
              )}

              <div className={mode === 'signup' ? 'grid sm:grid-cols-2 gap-3.5' : ''}>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="auth-password"
                      className="block text-xs font-semibold text-slate-700"
                    >
                      Password
                    </label>
                    {mode === 'login' && !endpointUrl && (
                      <button
                        type="button"
                        disabled={signingIn}
                        onClick={() => void sendFirebasePasswordReset(email)}
                        className="text-xs font-medium text-amber-800 hover:text-amber-950 hover:underline cursor-pointer disabled:opacity-50"
                      >
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'signup' ? 'Min. 8 chars' : 'Enter password'}
                      className="w-full h-11 pl-3.5 pr-11 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {mode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-confirm"
                      className="block text-xs font-semibold text-slate-700 mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="auth-confirm"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full h-11 px-3.5 text-sm bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition-colors"
                    />
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={signingIn}
                className={`w-full h-11 flex items-center justify-center gap-2 px-4 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  isVendorPortal
                    ? 'bg-amber-700 hover:bg-amber-800'
                    : 'bg-slate-950 hover:bg-slate-800'
                }`}
              >
                <span>
                  {signingIn
                    ? mode === 'login'
                      ? 'Signing in...'
                      : 'Creating account...'
                    : mode === 'login'
                    ? isVendorPortal
                      ? 'Sign in to Bid Portal'
                      : 'Sign in with Email'
                    : isVendorPortal
                    ? 'Create Vendor Account'
                    : 'Create Account'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>

            {/* Optional External SQL API Config */}
            {showEndpointConfig && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-api-url"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Optional Node.js / Laragon SQL API URL
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowEndpointConfig(false)}
                    aria-label="Close SQL API configuration"
                    className="text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    id="login-api-url"
                    type="url"
                    value={draftEndpoint}
                    onChange={(e) => setDraftEndpoint(e.target.value)}
                    placeholder="https://your-api.example.com/api"
                    className="flex-1 h-10 px-3 text-xs bg-slate-50/50 focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-900 font-mono"
                  />
                  <button
                    type="button"
                    disabled={testingEndpoint}
                    onClick={() => void handleSaveEndpoint()}
                    className="h-10 inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold bg-slate-950 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {testingEndpoint ? 'Testing...' : 'Save'}
                  </button>
                </div>
                {endpointStatusMsg && (
                  <p className="text-xs text-slate-600 leading-snug">{endpointStatusMsg}</p>
                )}
              </div>
            )}

            {/* Mobile Quick Sandbox Strip */}
            <div className="lg:hidden pt-4 border-t border-slate-200 flex items-center justify-between gap-3">
              <div className="text-xs text-slate-600">
                Just evaluating?{' '}
                <button
                  type="button"
                  onClick={() => switchView('demo')}
                  className="font-semibold text-amber-800 hover:underline cursor-pointer"
                >
                  Open the zero-login sandbox
                </button>
              </div>
              <ArrowUpRight className="w-4 h-4 text-amber-700 shrink-0" />
            </div>
          </div>
        </div>

        {/* Quiet Footer Row */}
        <footer className="px-6 sm:px-10 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span>Role-based access · Automatic inactivity timeout</span>
          </div>

          <button
            type="button"
            onClick={() => setShowEndpointConfig((v) => !v)}
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-slate-950 cursor-pointer shrink-0"
          >
            {endpointUrl ? (
              <>
                <Database className="w-3.5 h-3.5 text-slate-500" />
                <span className="font-mono max-w-[160px] truncate" title={endpointUrl}>
                  {endpointUrl}
                </span>
              </>
            ) : (
              <>
                <Settings2 className="w-3.5 h-3.5" />
                <span>{showEndpointConfig ? 'Hide SQL API' : 'SQL API'}</span>
              </>
            )}
          </button>
        </footer>
      </main>
    </div>
  );
}

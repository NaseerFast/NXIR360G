import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  MapPin,
  Camera,
  WifiOff,
  ArrowRight,
  Clock,
  X,
  Eye,
  EyeOff,
  Database,
  Settings2,
  Check,
  Compass,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { laragonMysqlService } from '../services/laragonMysqlService';
import { GOV_TENANT_ID, useTenant } from '../context/TenantContext';
import { SafeImage } from './ui/Primitives';
import { DemoExpiredModal } from './DemoSessionUI';
import { DemoLauncherView } from './DemoLauncherView';

function readInitialAuthView(): 'login' | 'demo' {
  if (typeof window === 'undefined') return 'login';
  return new URLSearchParams(window.location.search).get('view') === 'demo' ? 'demo' : 'login';
}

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
    startDemoSession,
    endDemoSession,
    demoExpired,
    demoDurationMinutes,
    expiredDemoSession,
    demoRequestsForVisitor,
    submitExpiredDemoRequest,
    clearExpiredDemoForNewSignup,
    dismissDemoExpired,
  } = useApp();

  const [view, setView] = useState<'login' | 'demo'>(readInitialAuthView);
  const [portalType, setPortalType] = useState<'staff' | 'vendor'>('staff');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [organisation, setOrganisation] = useState('');
  const [tenantId, setTenantId] = useState<string>(GOV_TENANT_ID);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const selectableTenants = tenants.filter((t) => t.status !== 'Suspended');
  const isVendorPortal = portalType === 'vendor';
  const [endpointUrl, setEndpointUrl] = useState<string>(() => laragonMysqlService.getEndpointUrl());
  const [showEndpointConfig, setShowEndpointConfig] = useState(false);
  const [draftEndpoint, setDraftEndpoint] = useState<string>(() => laragonMysqlService.getEndpointUrl());
  const [endpointStatusMsg, setEndpointStatusMsg] = useState<string | null>(null);
  const [testingEndpoint, setTestingEndpoint] = useState(false);

  const displayError = localError || authError;

  useEffect(() => {
    const onPopState = () => setView(readInitialAuthView());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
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

  const handleSaveEndpoint = async () => {
    setEndpointStatusMsg(null);
    setLocalError(null);
    const trimmed = draftEndpoint.trim();
    if (!trimmed) {
      laragonMysqlService.setRuntimeEndpointUrl('');
      setEndpointUrl('');
      setEndpointStatusMsg('Cleared external SQL API URL.');
      return;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        setLocalError('API URL must start with https:// or http://');
        return;
      }
    } catch {
      setLocalError('Please enter a valid API URL (for example https://your-api.com/api).');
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
          ? 'Connected to SQL API successfully. You can now sign in or create an account.'
          : status.message
      );
    } finally {
      setTestingEndpoint(false);
    }
  };

  const switchMode = (next: 'login' | 'signup') => {
    setMode(next);
    setLocalError(null);
    clearAuthError();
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

    // Signup validation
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
        setMode('login');
      }
    }
  };

  if (view === 'demo') {
    return (
      <DemoLauncherView
        onBackToSignIn={() => switchView('login')}
        onStartDemo={(mins, role) => startDemoSession(mins, role)}
        onEndDemo={() => endDemoSession()}
        demoExpired={demoExpired}
        demoDurationMinutes={demoDurationMinutes}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#f5f7fa] grid lg:grid-cols-12">
      {/* Left Brand / Infrastructure Split */}
      <div className="relative lg:col-span-7 bg-slate-900 min-h-[300px] lg:min-h-screen overflow-hidden flex flex-col justify-between">
        <SafeImage
          src="/src/assets/images/login_hero_highway_1798316704139.jpg"
          alt="Multi-lane government highway interchange construction project in Abuja, Nigeria"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/35" />

        <div className="relative z-10 p-6 sm:p-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-600 text-white font-display font-bold text-sm flex items-center justify-center">
              NG
            </div>
            <span className="text-xl font-display font-bold text-white tracking-tight">
              NG3GRIDX
            </span>
          </div>
          <span className="text-xs text-slate-200 font-mono">Infrastructure Delivery OS</span>
        </div>

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl space-y-5">
          <h1
            className="text-3xl sm:text-4xl lg:text-5xl font-display font-bold text-white leading-[1.12] tracking-tight"
            style={{ textWrap: 'balance' }}
          >
            One source of truth from active construction sites to executive command.
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
            Replace scattered spreadsheets, WhatsApp updates, and unverified photos with structured mobile field reporting, GPS-tagged evidence, weighted progress tracking, and multi-state project health intelligence.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-white/15">
            <div className="flex items-start gap-2.5 text-slate-100">
              <Camera className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-semibold">GPS-Linked Evidence</div>
                <div className="text-slate-300 mt-0.5">Verified photos tied to site &amp; activity</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-slate-100">
              <WifiOff className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-semibold">Offline-Ready Queue</div>
                <div className="text-slate-300 mt-0.5">Draft &amp; sync when signal returns</div>
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-slate-100">
              <MapPin className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <div className="font-semibold">Multi-State GIS Map</div>
                <div className="text-slate-300 mt-0.5">Track federal &amp; state projects live</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Panel */}
      <div className="lg:col-span-5 flex items-center justify-center p-6 sm:p-10 bg-white">
        <div className="w-full max-w-sm space-y-5">
          <div className="space-y-3">
            {/* Portal Switcher */}
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
              <button
                type="button"
                onClick={() => {
                  setPortalType('staff');
                  setLocalError(null);
                  clearAuthError();
                }}
                className={`h-8 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  !isVendorPortal
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Workspace Staff
              </button>
              <button
                type="button"
                onClick={() => {
                  setPortalType('vendor');
                  setLocalError(null);
                  clearAuthError();
                }}
                className={`h-8 text-[11px] font-semibold rounded-md transition-colors cursor-pointer ${
                  isVendorPortal
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Vendor / Subcontractor
              </button>
            </div>

            <div>
              <h2 className="text-2xl font-display font-bold text-slate-900">
                {isVendorPortal
                  ? mode === 'login'
                    ? 'Contractor Bid Portal'
                    : 'Register as a Vendor'
                  : mode === 'login'
                  ? 'Sign in to workspace'
                  : 'Create your account'}
              </h2>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                {isVendorPortal
                  ? 'Sign in or register to view open contracts, inspect project scope, upload compliance documents, and submit sealed bids.'
                  : 'Sign in with Google or your workspace email and password.'}
              </p>
            </div>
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
                className="text-amber-700 hover:text-amber-950 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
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

          <button
            type="button"
            disabled={signingIn}
            onClick={() => {
              if (isVendorPortal && mode === 'signup' && !organisation.trim()) {
                setLocalError('Enter your company name below first, then continue with Google (or use email signup).');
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
            }}
            className="w-full h-11 flex items-center justify-center gap-2.5 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer shadow-xs"
          >
            <svg className="w-4 h-4 shrink-0 bg-white rounded-full p-0.5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>
              {signingIn
                ? 'Opening Google Sign-In...'
                : isVendorPortal
                ? 'Continue as Vendor with Google'
                : 'Continue with Google'}
            </span>
          </button>

          <div className="relative py-0.5">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-white px-2.5 text-[11px] text-slate-400">
                {endpointUrl ? 'or workspace email & password (SQL API)' : 'or email & password'}
              </span>
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`h-8 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('signup')}
              className={`h-8 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-slate-700 mb-1">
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
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
              />
            </div>

            {(mode === 'signup' || isVendorPortal) && (
              <div className="space-y-3 rounded-lg bg-slate-50 border border-slate-200 p-3">
                <div>
                  <label htmlFor="auth-tenant" className="block text-[11px] font-semibold text-slate-700 mb-1">
                    {isVendorPortal ? 'Contracting Organization Workspace *' : 'Organization Workspace'}
                  </label>
                  <select
                    id="auth-tenant"
                    value={tenantId}
                    onChange={(e) => setTenantId(e.target.value)}
                    className="w-full h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
                  >
                    {(selectableTenants.length > 0 ? selectableTenants : tenants).map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.sectorType === 'GOVERNMENT' ? 'Public MDA' : 'Private'})
                      </option>
                    ))}
                  </select>
                </div>
                {(mode === 'signup' || isVendorPortal) && (
                  <div>
                    <label htmlFor="auth-org" className="block text-[11px] font-semibold text-slate-700 mb-1">
                      {isVendorPortal
                        ? mode === 'signup'
                          ? 'Company / Contractor Name *'
                          : 'Company Name (for new vendor accounts)'
                        : 'Organisation / Department (optional)'}
                    </label>
                    <input
                      id="auth-org"
                      type="text"
                      value={organisation}
                      onChange={(e) => setOrganisation(e.target.value)}
                      placeholder={isVendorPortal ? 'e.g., Meridian Civil Engineering Ltd' : 'Ministry / Firm'}
                      className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                  Password
                </label>
                {mode === 'login' && !endpointUrl && (
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void sendFirebasePasswordReset(email)}
                    className="text-[11px] font-medium text-amber-800 hover:underline cursor-pointer disabled:opacity-50"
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
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter password'}
                  className="w-full h-10 pl-3 pr-10 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-confirm" className="block text-xs font-semibold text-slate-700 mb-1">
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
                  className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full h-10 flex items-center justify-center gap-2 px-4 bg-white hover:bg-slate-50 border border-slate-300 disabled:opacity-50 text-slate-900 text-sm font-semibold rounded-lg transition-colors cursor-pointer"
            >
              <span>
                {signingIn
                  ? mode === 'login'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'login'
                  ? 'Sign In with Email'
                  : 'Create Account'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {/* Optional External SQL API Config (Collapsed by Default) */}
          <div className="space-y-2">
            {endpointUrl ? (
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                <div className="flex items-center gap-1.5 font-mono min-w-0">
                  <Database className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate" title={endpointUrl}>
                    {endpointUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEndpointConfig((v) => !v)}
                  className="text-slate-600 hover:text-slate-900 underline shrink-0 cursor-pointer"
                >
                  {showEndpointConfig ? 'Hide' : 'Change'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowEndpointConfig((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <Settings2 className="w-3.5 h-3.5" />
                {showEndpointConfig ? 'Hide external SQL API setup' : 'Connect optional Node.js / Laragon SQL API'}
              </button>
            )}

            {showEndpointConfig && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
                <label htmlFor="login-api-url" className="block text-[11px] font-semibold text-slate-700">
                  Node.js / Laragon API Endpoint URL (optional)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="login-api-url"
                    type="url"
                    value={draftEndpoint}
                    onChange={(e) => setDraftEndpoint(e.target.value)}
                    placeholder="https://your-api.example.com/api"
                    className="flex-1 h-9 px-2.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-slate-600 font-mono"
                  />
                  <button
                    type="button"
                    disabled={testingEndpoint}
                    onClick={() => void handleSaveEndpoint()}
                    className="h-9 inline-flex items-center gap-1 px-3 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg cursor-pointer shrink-0"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {testingEndpoint ? 'Testing...' : 'Save'}
                  </button>
                </div>
                {endpointStatusMsg && (
                  <p className="text-[11px] text-slate-700 leading-snug">{endpointStatusMsg}</p>
                )}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-start gap-2 text-[11px] text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Sessions use in-memory Bearer tokens with automatic inactivity timeout and role-based route protection.
              </span>
            </div>

            <button
              type="button"
              onClick={() => switchView('demo')}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 px-3.5 py-3 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-amber-600/10 border border-amber-600/20 text-amber-700 flex items-center justify-center shrink-0">
                  <Compass className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900">
                    Evaluating NG3GRIDX?
                  </div>
                  <div className="text-[11px] text-slate-600 truncate">
                    Try the interactive sandbox — no login needed
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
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
          switchView('demo');
        }}
        onExitToLogin={() => {
          dismissDemoExpired();
          endDemoSession();
        }}
      />
    </div>
  );
}

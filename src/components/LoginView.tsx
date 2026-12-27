import React from 'react';
import { ShieldCheck, MapPin, Camera, WifiOff, ArrowRight } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SafeImage } from './ui/Primitives';

export function LoginView() {
  const { signInWithGoogle, signingIn, authError } = useApp();

  return (
    <div className="min-h-screen bg-[#f5f7fa] grid lg:grid-cols-12">
      {/* Left Brand / Infrastructure Split */}
      <div className="relative lg:col-span-7 bg-slate-900 min-h-[340px] lg:min-h-screen overflow-hidden flex flex-col justify-between">
        <SafeImage
          src="/src/assets/images/login_hero_highway_1798316704139.jpg"
          alt="Multi-lane government highway interchange construction project in Abuja, Nigeria"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-slate-950/35" />

        <div className="relative z-10 p-6 sm:p-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-amber-600 text-white font-display font-bold text-sm flex items-center justify-center">
              NX
            </div>
            <span className="text-xl font-display font-bold text-white tracking-tight">
              NXIR360 Connect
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
        <div className="w-full max-w-sm space-y-6">
          <div>
            <h2 className="text-2xl font-display font-bold text-slate-900">Sign in to workspace</h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              Access your assigned government construction projects, mobile field reports, review queue, and executive dashboards.
            </p>
          </div>

          {authError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 leading-relaxed"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={signInWithGoogle}
            className="w-full h-12 flex items-center justify-center gap-3 px-4 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.2.8 3.9 1.5l2.7-2.6C16.9 3.3 14.7 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
              />
            </svg>
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
            <ArrowRight className="w-4 h-4 ml-auto opacity-75" />
          </button>

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Role-based access control enforces separate permissions for Administrators, Executives, Project Managers, Site Engineers, Consultants, and Finance teams.
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Demonstration Notice: Seeded projects, values, and inspection logs provided inside the workspace are demonstration data modeled on Nigerian public infrastructure projects and are not live government records.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

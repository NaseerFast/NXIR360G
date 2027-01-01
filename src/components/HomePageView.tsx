import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  FileSpreadsheet,
  Menu,
  Minus,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { SafeImage } from './ui/Primitives';
import { demoTelemetry } from '../services/demoTelemetry';
import { parseDemoUrlParams } from '../services/demoSandboxService';

interface HomePageViewProps {
  prospectLabel?: string | null;
  onStartDemo: () => void;
  onSignIn: (opts?: { mode?: 'login' | 'signup'; portal?: 'staff' | 'vendor' }) => void;
}

const HERO_REEL_SLIDES = [
  {
    src: '/src/assets/images/login_hero_highway_1798316704139.jpg',
    alt: 'Active highway corridor construction overseen in NG3GRIDX',
    caption: 'Corridor works · Highway earthworks & interchange',
    metric: 'Phase 02 · Live field tracking',
  },
  {
    src: '/src/assets/images/drone_ortho_highway_1798400066308.jpg',
    alt: 'Aerial orthomosaic view of multi-lane highway construction corridor',
    caption: 'Aerial orthomosaic · Multi-lane corridor alignment',
    metric: 'GIS overlay · Planned vs actual',
  },
  {
    src: '/src/assets/images/drone_ortho_bridge_1798400066869.jpg',
    alt: 'Aerial view of river bridge abutment and deck construction',
    caption: 'Structural crossing · Pier & deck inspection pass',
    metric: 'QA/QC log · Verified evidence',
  },
];

const CORE_PILLARS = [
  {
    title: 'Procurement & BOQ',
    description:
      'Manage sealed vendor tenders, evaluate technical and financial bids, track line-item BOQs, and issue QR-verified award certificates.',
    image: '/src/assets/images/evidence_bridge_pier_1798316705429.jpg',
    alt: 'Bridge pier structural concrete reinforcement site inspection',
    actionLabel: 'Explore procurement',
  },
  {
    title: 'Field & Site Controls',
    description:
      'Capture offline daily site reports, GPS-tagged photo evidence, RFIs, material submittals, and pinned blueprint markups from one workspace.',
    image: '/src/assets/images/evidence_hospital_wing_1798316706549.jpg',
    alt: 'Hospital wing multi-storey structural building progress',
    actionLabel: 'Explore field ops',
  },
  {
    title: 'Quality & Financials',
    description:
      'Close out inspections and snagging punch lists while automating milestone claims, variations, and QR-verified payment certificates.',
    image: '/src/assets/images/evidence_school_block_1798316706291.jpg',
    alt: 'Public school block construction masonry and roofing work',
    actionLabel: 'Explore financials',
  },
];

const PLATFORM_SPOTLIGHTS = [
  {
    title: 'GIS Corridor & Drone Oversight',
    description:
      'Map every active corridor and building site across states, compare planned versus actual weighted progress, and flag schedule slip early.',
    image: '/src/assets/images/drone_ortho_highway_1798400066308.jpg',
    alt: 'Aerial orthomosaic view of multi-lane highway construction corridor',
    actionLabel: 'View live map in demo',
  },
  {
    title: 'QR-Verified Certificates & Alerts',
    description:
      'Generate printable IPC and award certificates with embedded QR verification hashes and dispatch overdue alerts via WhatsApp or email.',
    image: '/src/assets/images/drone_ortho_building_1798400066715.jpg',
    alt: 'Aerial orthomosaic inspection view of commercial building footprint',
    actionLabel: 'Inspect certificates in demo',
  },
];

const WORKFLOW_MODULES = [
  {
    title: 'Line-Item BOQ Ledger',
    summary: 'Unit rates, previous vs current certification, and instant CSV exports.',
    image: '/src/assets/images/evidence_solar_water_1798316706513.jpg',
    alt: 'Solar powered borehole and water infrastructure installation',
  },
  {
    title: 'RFIs, Submittals & Snags',
    summary: 'Numbered registers with due dates, reviewer sign-off, and compressed site photos.',
    image: '/src/assets/images/drone_ortho_bridge_1798400066869.jpg',
    alt: 'Aerial view of river bridge abutment and deck construction',
  },
  {
    title: 'Interactive Plan Pins',
    summary: 'Upload drawings, drop color-coded issue or snag pins, and inspect details on site.',
    image: '/src/assets/images/drone_ortho_corridor_1798400066652.jpg',
    alt: 'Overhead engineering corridor mapping view',
  },
  {
    title: 'Sealed Vendor Bidding',
    summary: 'Strict bid privacy for contractors alongside role-gated internal evaluation.',
    image: '/src/assets/images/evidence_road_paving_1798316704410.jpg',
    alt: 'Asphalt road paving roller compaction crew on site',
  },
];

const OPERATIONAL_PILLARS = [
  {
    icon: WifiOff,
    title: 'Offline-first mobile field capture',
    description:
      'Install NG3GRIDX on phone or tablet, compress field photos automatically, and queue reports locally until connectivity returns.',
    actionLabel: 'Test field reporting',
  },
  {
    icon: Bell,
    title: 'Automated WhatsApp & email alerts',
    description:
      'Consolidate overdue reviews, expiring compliance certificates, critical snags, overdue RFIs, and approaching bid deadlines in one digest.',
    actionLabel: 'Preview alerts center',
  },
  {
    icon: ShieldCheck,
    title: 'Role-based workspace governance',
    description:
      'Separate tenant records and terminology for government or private teams, with dedicated access for staff, consultants, and vendors.',
    actionLabel: 'Launch timed demo',
  },
];

const FAQ_ITEMS = [
  {
    question: 'What is included in the timed Administrator demo?',
    answer:
      'Entering your name and work email launches a timed Demo Administrator sandbox with full access to projects, GIS maps, field reports, line-item BOQs, RFIs, snags, plan pins, tenders, and QR-verified certificates. No real workspace records are touched.',
  },
  {
    question: 'Does field reporting work with poor site connectivity?',
    answer:
      'Yes. NG3GRIDX is built as an installable Progressive Web App with an offline queue and automatic client-side photo compression so engineers can save drafts and submit reports when back online.',
  },
  {
    question: 'How does NG3GRIDX protect competitor bids during tendering?',
    answer:
      'Subcontractors sign in through a dedicated Vendor Portal and only see their own bids. Internal evaluation scores, financial comparisons, and competitor bid amounts stay restricted to authorized procurement and executive roles.',
  },
  {
    question: 'What deductions are calculated on QR-verified IPC certificates?',
    answer:
      'Printable Interim Payment Certificates compute Retention (5%), Withholding Tax (5%), and VAT (7.5%) alongside a deterministic verification hash embedded inside a scannable QR code.',
  },
  {
    question: 'Can we send operational alerts via WhatsApp and email?',
    answer:
      'Yes. The Alerts Center aggregates overdue report reviews, expiring compliance records, open critical issues, overdue inspections, RFIs, snags, and approaching bid deadlines into a single digest ready to copy, share on WhatsApp, or email.',
  },
  {
    question: 'Does the platform support both public and private sector teams?',
    answer:
      'Each tenant workspace configures its own terminology and governance profile, switching cleanly between government IPC/tender wording and private-sector milestone drawdown terminology.',
  },
];

export function HomePageView({ prospectLabel, onStartDemo, onSignIn }: HomePageViewProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const [heroSlide, setHeroSlide] = useState(0);
  const [reelPlaying, setReelPlaying] = useState(true);

  useEffect(() => {
    if (!reelPlaying || typeof window === 'undefined') return;
    const id = window.setInterval(() => {
      setHeroSlide((prev) => (prev + 1) % HERO_REEL_SLIDES.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [reelPlaying]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const parsed = parseDemoUrlParams();
    demoTelemetry.start({
      visitorKind: 'site',
      trackId: parsed.trackId || 'executive',
      sector: parsed.sector || 'GOVERNMENT',
      route: 'home',
      refSlug: parsed.refSlug,
    });
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
      return;
    }
    const els = Array.from(document.querySelectorAll<HTMLElement>('.ng-reveal'));
    if (els.length === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );
    for (const el of els) {
      observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);

  const navLinks = [
    { label: 'Capabilities', href: '#capabilities' },
    { label: 'Modules', href: '#modules' },
    { label: 'Workflows', href: '#workflows' },
    { label: 'FAQ', href: '#faq' },
  ];

  return (
    <div className="min-h-screen bg-[var(--surface-page)] text-[var(--ink-primary)] font-sans">
      {/* Utility-first top navigation bar */}
      <header className="sticky top-0 z-40 h-16 bg-[var(--surface-page)] border-b border-[var(--border-subtle)]">
        <div className="max-w-[var(--space-container-max)] mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-6">
          <a
            href="#top"
            className="text-lg font-display font-bold tracking-tight text-[var(--ink-primary)] whitespace-nowrap shrink-0"
          >
            NG3GRIDX
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--ink-secondary)]"
          >
            {navLinks.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="hover:text-[var(--ink-primary)] transition-colors whitespace-nowrap shrink-0"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-5 shrink-0">
            <button
              type="button"
              onClick={() => onSignIn({ mode: 'login', portal: 'staff' })}
              className="text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={onStartDemo}
              className="h-9 px-4 bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold rounded-[var(--r-control)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Start Timed Demo
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="md:hidden w-10 h-10 flex items-center justify-center border border-[var(--border-subtle)] rounded-[var(--r-control)] text-[var(--ink-primary)] cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden bg-[var(--surface-page)] border-b border-[var(--border-subtle)] px-5 py-4 space-y-3">
            <div className="flex flex-col divide-y divide-[var(--border-subtle)]">
              {navLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2.5 text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                >
                  {link.label}
                </a>
              ))}
            </div>
            <div className="pt-2 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignIn({ mode: 'login', portal: 'staff' });
                }}
                className="h-10 w-full border border-[var(--border-subtle)] rounded-[var(--r-control)] text-sm font-semibold text-[var(--ink-primary)] cursor-pointer"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onStartDemo();
                }}
                className="h-10 w-full bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white rounded-[var(--r-control)] text-sm font-semibold cursor-pointer"
              >
                Start Timed Demo
              </button>
            </div>
          </div>
        )}
      </header>

      <main id="top">
        {/* Band 1: Hero (Soft neutral-gray alternating surface) */}
        <section className="bg-[var(--surface-alt)] border-b border-[var(--border-subtle)]">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 pt-12 pb-14 lg:pt-16 lg:pb-18 space-y-10">
            <div className="grid lg:grid-cols-12 gap-8 lg:gap-12 items-end">
              <div className="lg:col-span-7 space-y-3">
                <p className="text-xs font-semibold text-[var(--brand-accent)] tracking-wide">
                  {prospectLabel
                    ? `Prepared for ${prospectLabel} · Capital Projects Delivery`
                    : 'Capital projects · Field-to-finance delivery control'}
                </p>
                <h1
                  className="font-display font-bold text-[var(--ink-primary)] tracking-tight leading-[1.06]"
                  style={{ fontSize: 'clamp(2.25rem, 4.4vw, 3.65rem)', textWrap: 'balance' }}
                >
                  From active site reports to executive delivery control.
                </h1>
              </div>

              <div className="lg:col-span-5 space-y-5 lg:pb-1">
                <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed max-w-md">
                  Unify offline field inspections, GPS-tagged evidence, line-item BOQs, certified
                  payments, and sealed vendor bidding in one accountable workspace.
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="h-10 px-5 bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold rounded-[var(--r-control)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Start Timed Demo
                  </button>
                  <button
                    type="button"
                    onClick={() => onSignIn({ mode: 'signup', portal: 'staff' })}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink-primary)] hover:text-[var(--brand-accent)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Create account</span>
                    <ArrowRight className="w-4 h-4 text-[var(--brand-accent)]" />
                  </button>
                </div>
              </div>
            </div>

            {/* Framed live crossfading preview reel */}
            <div className="bg-[var(--surface-page)] border border-[var(--border-subtle)] rounded-[var(--r-frame)] overflow-hidden">
              <div className="relative aspect-[16/9] max-h-[480px] w-full bg-[var(--surface-dark)] overflow-hidden">
                {HERO_REEL_SLIDES.map((slide, idx) => {
                  const active = idx === heroSlide;
                  return (
                    <div
                      key={slide.src}
                      aria-hidden={!active}
                      className={`absolute inset-0 transition-opacity duration-1000 ease-out ${
                        active ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                      }`}
                    >
                      <SafeImage
                        src={slide.src}
                        alt={slide.alt}
                        className={`w-full h-full object-cover ${
                          idx % 2 === 0 ? 'ng-live-pan' : 'ng-live-pan-alt'
                        } ${!reelPlaying ? 'ng-live-paused' : ''}`}
                      />
                    </div>
                  );
                })}
                {/* Subtle bottom scrim strictly for readable reel controls */}
                <div className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-slate-950/75 via-slate-950/25 to-transparent px-4 sm:px-6 pt-10 pb-3.5 flex flex-wrap items-end justify-between gap-3">
                  <div className="text-white min-w-0">
                    <div className="text-xs sm:text-sm font-semibold truncate">
                      {HERO_REEL_SLIDES[heroSlide].caption}
                    </div>
                    <div className="text-[11px] text-slate-200 mt-0.5">
                      {HERO_REEL_SLIDES[heroSlide].metric}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-center gap-1.5 mr-1" role="tablist" aria-label="Hero showcase slides">
                      {HERO_REEL_SLIDES.map((s, idx) => (
                        <button
                          key={s.src}
                          type="button"
                          role="tab"
                          aria-selected={idx === heroSlide}
                          aria-label={`Show slide ${idx + 1}: ${s.caption}`}
                          onClick={() => setHeroSlide(idx)}
                          className={`h-1.5 transition-all cursor-pointer rounded-[2px] ${
                            idx === heroSlide
                              ? 'w-6 bg-[var(--brand-accent)]'
                              : 'w-2.5 bg-white/50 hover:bg-white/80'
                          }`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setReelPlaying((p) => !p)}
                      aria-label={reelPlaying ? 'Pause showcase animation' : 'Play showcase animation'}
                      className="w-8 h-8 flex items-center justify-center rounded-[var(--r-control)] bg-slate-950/70 border border-white/25 text-white hover:bg-slate-950 transition-colors cursor-pointer"
                    >
                      {reelPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                    </button>
                  </div>
                </div>
                {/* Thin hairline reel progress bar */}
                <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/20 z-30">
                  <div
                    key={`${heroSlide}-${reelPlaying ? 'play' : 'pause'}`}
                    className={`h-full bg-[var(--brand-accent)] ${reelPlaying ? 'ng-reel-bar' : 'w-1/3 opacity-70'}`}
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Band 2: 50/50 Split Feature Spotlight (Crisp white) */}
        <section id="capabilities" className="bg-[var(--surface-page)] border-b border-[var(--border-subtle)]">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-16 lg:py-22 grid lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-5 space-y-5">
              <p className="text-xs font-semibold text-[var(--ink-muted)] tracking-wide">
                Field verification
              </p>
              <h2
                className="text-3xl lg:text-[34px] font-display font-bold text-[var(--ink-primary)] tracking-tight leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Built for engineers on site and reviewers in the office
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed">
                Site teams log daily physical progress, workforce counts, and compressed photos even
                without signal. Consultants review and approve every submission with a traceable
                record before funds move.
              </p>
              <ul className="space-y-2.5 text-sm text-[var(--ink-secondary)] pt-1">
                <li className="flex items-start gap-2.5">
                  <span className="mt-2 w-1.5 h-1.5 bg-[var(--brand-accent)] shrink-0" aria-hidden="true" />
                  <span>Offline-ready daily reporting with automatic sync queue</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-2 w-1.5 h-1.5 bg-[var(--brand-accent)] shrink-0" aria-hidden="true" />
                  <span>Numbered RFI, submittal, and snagging registers with photo proof</span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-2 w-1.5 h-1.5 bg-[var(--brand-accent)] shrink-0" aria-hidden="true" />
                  <span>Structured approval flow from site submission to IPC certification</span>
                </li>
              </ul>
              <div className="pt-2">
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-accent)] hover:text-[var(--brand-accent-hover)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Explore field workflows</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 ng-reveal">
              <div className="relative border border-[var(--border-subtle)] rounded-[var(--r-frame)] overflow-hidden bg-[var(--surface-alt)] aspect-[4/3] ng-hover-frame">
                <SafeImage
                  src="/src/assets/images/evidence_road_paving_1798316704410.jpg"
                  alt="Road paving crew tracked inside NG3GRIDX field reporting"
                  className="w-full h-full object-cover ng-live-pan-alt"
                />
                {/* Crisp horizontal verification scan line */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-[var(--brand-accent)]/80 ng-scan-line"
                />
                {/* Live plan-pin focus markers */}
                <div aria-hidden="true" className="pointer-events-none absolute top-[34%] left-[28%]">
                  <span className="absolute -inset-1.5 rounded-full border border-[var(--brand-accent)] ng-pin-ring" />
                  <span className="block w-3 h-3 rounded-full bg-[var(--brand-accent)] border-2 border-white" />
                </div>
                <div aria-hidden="true" className="pointer-events-none absolute top-[58%] left-[64%]">
                  <span
                    className="absolute -inset-1.5 rounded-full border border-white ng-pin-ring"
                    style={{ animationDelay: '1.1s' }}
                  />
                  <span className="block w-3 h-3 rounded-full bg-slate-900 border-2 border-white" />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Band 3: 3-Column Core Pillar Grid (Soft neutral-gray) */}
        <section className="bg-[var(--surface-alt)] border-b border-[var(--border-subtle)]">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-16 lg:py-22 space-y-10">
            <div className="max-w-2xl mx-auto text-center space-y-2.5">
              <h2
                className="text-3xl lg:text-[34px] font-display font-bold text-[var(--ink-primary)] tracking-tight leading-[1.14]"
                style={{ textWrap: 'balance' }}
              >
                End-to-end capital project delivery in one place
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)]">
                Connect procurement, field verification, quality closeout, and payment governance
                without scattered spreadsheets.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6 items-stretch">
              {CORE_PILLARS.map((pillar, idx) => (
                <article
                  key={pillar.title}
                  className="ng-reveal ng-hover-frame bg-[var(--surface-page)] border border-[var(--border-subtle)] rounded-[var(--r-card)] overflow-hidden flex flex-col"
                  style={{ transitionDelay: `${idx * 70}ms` }}
                >
                  <div className="aspect-[16/10] bg-[var(--surface-alt)] border-b border-[var(--border-subtle)] overflow-hidden">
                    <div
                      className={`w-full h-full ${idx === 1 ? 'ng-live-pan-alt' : 'ng-live-pan'}`}
                      style={{ animationDelay: `${idx * -5}s` }}
                    >
                      <SafeImage
                        src={pillar.image}
                        alt={pillar.alt}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                  <div className="p-6 flex flex-col flex-1 gap-3">
                    <h3 className="text-lg font-display font-bold text-[var(--ink-primary)] tracking-tight">
                      {pillar.title}
                    </h3>
                    <p className="text-sm text-[var(--ink-secondary)] leading-relaxed flex-1">
                      {pillar.description}
                    </p>
                    <button
                      type="button"
                      onClick={onStartDemo}
                      className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-accent)] hover:text-[var(--brand-accent-hover)] transition-colors cursor-pointer self-start whitespace-nowrap"
                    >
                      <span>{pillar.actionLabel}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Band 4: 2-Column Platform Spotlight (Crisp white) */}
        <section id="modules" className="bg-[var(--surface-page)] border-b border-[var(--border-subtle)]">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-16 lg:py-22 grid md:grid-cols-2 gap-6 items-stretch">
            {PLATFORM_SPOTLIGHTS.map((item, idx) => (
              <article
                key={item.title}
                className="ng-reveal ng-hover-frame bg-[var(--surface-page)] border border-[var(--border-subtle)] rounded-[var(--r-card)] overflow-hidden flex flex-col"
                style={{ transitionDelay: `${idx * 90}ms` }}
              >
                <div className="aspect-[16/10] bg-[var(--surface-alt)] border-b border-[var(--border-subtle)] overflow-hidden">
                  <SafeImage
                    src={item.image}
                    alt={item.alt}
                    className={`w-full h-full object-cover ${
                      idx === 0 ? 'ng-live-pan' : 'ng-live-pan-alt'
                    }`}
                  />
                </div>
                <div className="p-6 sm:p-7 flex flex-col flex-1 gap-3">
                  <h3 className="text-xl font-display font-bold text-[var(--ink-primary)] tracking-tight">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[var(--ink-secondary)] leading-relaxed flex-1">
                    {item.description}
                  </p>
                  <button
                    type="button"
                    onClick={onStartDemo}
                    className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-accent)] hover:text-[var(--brand-accent-hover)] transition-colors cursor-pointer self-start whitespace-nowrap"
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Band 5: 50/50 Operational Pillars List (Soft neutral-gray) */}
        <section id="workflows" className="bg-[var(--surface-alt)] border-b border-[var(--border-subtle)]">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-16 lg:py-22 grid lg:grid-cols-12 gap-10 lg:gap-14 items-start">
            <div className="lg:col-span-5 space-y-4 lg:pt-4">
              <h2
                className="text-3xl lg:text-[34px] font-display font-bold text-[var(--ink-primary)] tracking-tight leading-[1.12]"
                style={{ textWrap: 'balance' }}
              >
                Control across office, field, and contractors
              </h2>
              <p className="text-[15px] text-[var(--ink-secondary)] leading-relaxed max-w-sm">
                Every team works from the same live project record with permissions tailored to
                their role.
              </p>
              <button
                type="button"
                onClick={onStartDemo}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-accent)] hover:text-[var(--brand-accent-hover)] transition-colors cursor-pointer pt-1 whitespace-nowrap"
              >
                <span>Open timed demo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="lg:col-span-7 divide-y divide-[var(--border-subtle)] border-t border-b border-[var(--border-subtle)]">
              {OPERATIONAL_PILLARS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="py-6 flex items-start gap-5">
                    <div className="w-11 h-11 rounded-[var(--r-control)] border border-[var(--border-subtle)] bg-[var(--surface-page)] flex items-center justify-center shrink-0">
                      <Icon className="w-5 h-5 text-[var(--brand-accent)]" strokeWidth={1.75} />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <h3 className="text-base font-display font-bold text-[var(--ink-primary)]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                        {item.description}
                      </p>
                      <button
                        type="button"
                        onClick={onStartDemo}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-accent)] hover:text-[var(--brand-accent-hover)] transition-colors cursor-pointer pt-0.5 whitespace-nowrap"
                      >
                        <span>{item.actionLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Band 6: 4-Column Responsive Module Grid (Crisp white) */}
        <section className="bg-[var(--surface-page)] border-b border-[var(--border-subtle)]">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-16 lg:py-22 space-y-10">
            <div className="text-center space-y-3">
              <h2
                className="text-3xl lg:text-[34px] font-display font-bold text-[var(--ink-primary)] tracking-tight leading-[1.14]"
                style={{ textWrap: 'balance' }}
              >
                Core modules ready from day one
              </h2>
              <button
                type="button"
                onClick={onStartDemo}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--brand-accent)] hover:text-[var(--brand-accent-hover)] transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Open all modules in demo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
              {WORKFLOW_MODULES.map((mod, idx) => (
                <article
                  key={mod.title}
                  className="ng-reveal ng-hover-frame bg-[var(--surface-page)] border border-[var(--border-subtle)] rounded-[var(--r-card)] overflow-hidden flex flex-col"
                  style={{ transitionDelay: `${idx * 60}ms` }}
                >
                  <div className="aspect-[16/10] bg-[var(--surface-alt)] border-b border-[var(--border-subtle)] overflow-hidden">
                    <div
                      className={`w-full h-full ${idx % 2 === 0 ? 'ng-live-pan-alt' : 'ng-live-pan'}`}
                      style={{ animationDelay: `${idx * -4}s` }}
                    >
                      <SafeImage
                        src={mod.image}
                        alt={mod.alt}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                  <div className="p-4 flex flex-col gap-1.5 flex-1">
                    <h3 className="text-sm font-display font-bold text-[var(--ink-primary)]">
                      {mod.title}
                    </h3>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      {mod.summary}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Band 7: Hairline-divided FAQ Accordion (Soft neutral-gray) */}
        <section id="faq" className="bg-[var(--surface-alt)] border-b border-[var(--border-subtle)]">
          <div className="max-w-3xl mx-auto px-5 sm:px-8 py-16 lg:py-22 space-y-8">
            <h2 className="text-3xl font-display font-bold text-[var(--ink-primary)] tracking-tight">
              FAQs
            </h2>

            <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIndex === idx;
                return (
                  <div key={item.question}>
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer group"
                    >
                      <span className="text-[15px] font-semibold text-[var(--ink-primary)] group-hover:text-[var(--brand-accent)] transition-colors">
                        {item.question}
                      </span>
                      <span className="text-[var(--ink-secondary)] shrink-0">
                        {isOpen ? (
                          <Minus className="w-4 h-4 text-[var(--brand-accent)]" />
                        ) : (
                          <Plus className="w-4 h-4" />
                        )}
                      </span>
                    </button>
                    {isOpen && (
                      <p className="pb-5 pr-8 text-sm text-[var(--ink-secondary)] leading-relaxed">
                        {item.answer}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Band 8: Single High-Contrast Dark Closing Banner */}
        <section className="bg-[var(--surface-dark)] text-white">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-4">
              <h2
                className="text-3xl lg:text-4xl font-display font-bold tracking-tight text-white leading-[1.1]"
                style={{ textWrap: 'balance' }}
              >
                Walk through the full workspace today
              </h2>
              <p className="text-sm sm:text-[15px] text-slate-300 max-w-md leading-relaxed">
                Start a timed Demo Administrator session with all modules unlocked, or sign in to
                your organization workspace.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="h-10 px-5 bg-[var(--brand-accent)] hover:bg-[var(--brand-accent-hover)] text-white text-sm font-semibold rounded-[var(--r-control)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Start Timed Demo
                </button>
                <button
                  type="button"
                  onClick={() => onSignIn({ mode: 'login', portal: 'vendor' })}
                  className="h-10 px-4 border border-slate-600 hover:border-slate-400 text-white text-sm font-medium rounded-[var(--r-control)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Vendor Portal
                </button>
              </div>
            </div>

            <div className="lg:col-span-6 grid grid-cols-2 gap-x-8 gap-y-6 border-t lg:border-t-0 lg:border-l border-slate-700 pt-8 lg:pt-0 lg:pl-12">
              <div>
                <div className="text-2xl font-display font-bold tabular-nums text-white">100%</div>
                <div className="text-xs text-slate-300 mt-1">Offline draft queue support</div>
              </div>
              <div>
                <div className="text-2xl font-display font-bold tabular-nums text-white">QR</div>
                <div className="text-xs text-slate-300 mt-1">Verified IPC &amp; award briefs</div>
              </div>
              <div>
                <div className="text-2xl font-display font-bold tabular-nums text-white">13</div>
                <div className="text-xs text-slate-300 mt-1">Role-based access profiles</div>
              </div>
              <div>
                <div className="text-2xl font-display font-bold tabular-nums text-white">5 / 5 / 7.5%</div>
                <div className="text-xs text-slate-300 mt-1">Retention, WHT &amp; VAT math</div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer (Crisp white) */}
      <footer className="bg-[var(--surface-page)] border-t border-[var(--border-subtle)]">
        <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-12 lg:py-14 grid md:grid-cols-12 gap-10">
          <div className="md:col-span-5 space-y-3">
            <div className="text-lg font-display font-bold tracking-tight text-[var(--ink-primary)]">
              NG3GRIDX
            </div>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed max-w-sm">
              Capital project delivery control connecting field verification, commercial valuation,
              compliance tracking, and sealed vendor bidding.
            </p>
          </div>

          <div className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8 text-sm">
            <div className="space-y-2.5">
              <div className="font-semibold text-[var(--ink-primary)]">Platform</div>
              <div className="flex flex-col gap-2 text-[var(--ink-secondary)]">
                <a href="#capabilities" className="hover:text-[var(--ink-primary)]">Capabilities</a>
                <a href="#modules" className="hover:text-[var(--ink-primary)]">Modules</a>
                <a href="#workflows" className="hover:text-[var(--ink-primary)]">Workflows</a>
                <a href="#faq" className="hover:text-[var(--ink-primary)]">FAQ</a>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="font-semibold text-[var(--ink-primary)]">Access</div>
              <div className="flex flex-col items-start gap-2 text-[var(--ink-secondary)]">
                <button
                  type="button"
                  onClick={() => onSignIn({ mode: 'login', portal: 'staff' })}
                  className="hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Staff Sign in
                </button>
                <button
                  type="button"
                  onClick={() => onSignIn({ mode: 'signup', portal: 'staff' })}
                  className="hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Create account
                </button>
                <button
                  type="button"
                  onClick={() => onSignIn({ mode: 'login', portal: 'vendor' })}
                  className="hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Vendor Portal
                </button>
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="hover:text-[var(--ink-primary)] cursor-pointer"
                >
                  Start Timed Demo
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="font-semibold text-[var(--ink-primary)]">Operations</div>
              <div className="flex flex-col gap-2 text-[var(--ink-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                  <span>BOQ &amp; IPC Ledger</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <WifiOff className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                  <span>Offline Field PWA</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-[var(--brand-accent)]" />
                  <span>Alerts Center</span>
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)]">
          <div className="max-w-[var(--space-container-max)] mx-auto px-5 sm:px-8 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>© {new Date().getFullYear()} NG3GRIDX</span>
            <span>Capital Projects · Delivery Control</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

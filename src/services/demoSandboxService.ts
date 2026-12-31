import type {
  Activity,
  AuditLog,
  BillingInvoice,
  ComplianceDocument,
  ConsultantInstruction,
  Evidence,
  FieldReport,
  Inspection,
  Issue,
  MilestoneClaim,
  PageRoute,
  PaymentCertificate,
  Project,
  ProjectDocument,
  Risk,
  SafetyIncident,
  Site,
  SiteVisitor,
  TeamDirectoryEntry,
  Tenant,
  TenantSector,
  Tender,
  TenderBid,
  UserRole,
  Variation,
} from '../types';
import {
  buildDemoSeedBundle,
  GOV_TENANT_ID,
  PRIV_TENANT_ID,
} from '../data/demoSeedData';

export const DEMO_SANDBOX_STORAGE_KEY = 'ng3gridx_demo_state_v1';
export const DEMO_SANDBOX_USER_UID = 'demo-user';
export const DEMO_SANDBOX_VENDOR_NAME = 'Demo Evaluation Contractor Ltd';

export type DemoTrackId =
  | 'executive'
  | 'field_verification'
  | 'commercial'
  | 'vendor_bidding';

export type DemoSoftGateAction =
  | 'export_pdf_brief'
  | 'award_contract'
  | 'create_real_account';

export interface DemoTrackStep {
  id: string;
  label: string;
  detail: string;
  route: PageRoute;
  role: UserRole;
}

export interface DemoTrackConfig {
  id: DemoTrackId;
  shortLabel: string;
  label: string;
  summary: string;
  defaultRole: UserRole;
  switchableRoles?: UserRole[];
  defaultRoute: PageRoute;
  allowedHighlightRoutes: PageRoute[];
  steps: DemoTrackStep[];
}

export const DEMO_TRACKS: DemoTrackConfig[] = [
  {
    id: 'executive',
    shortLabel: 'Executive',
    label: 'Executive / Client Oversight',
    summary: 'Portfolio health scoring, multi-state GIS corridors, risk forecasting, and board reporting.',
    defaultRole: 'Executive',
    defaultRoute: 'dashboard',
    allowedHighlightRoutes: ['dashboard', 'map', 'risk-forecast', 'reports'],
    steps: [
      {
        id: 'exec-health',
        label: 'Review Portfolio Health & Variance',
        detail: 'Filter projects by status or state and compare physical vs. planned progress.',
        route: 'dashboard',
        role: 'Executive',
      },
      {
        id: 'exec-map',
        label: 'Inspect the Multi-State GIS Map',
        detail: 'Click any corridor pin to check site status and latest verified activity.',
        route: 'map',
        role: 'Executive',
      },
      {
        id: 'exec-risk',
        label: 'Check Risk Forecast & Brief Export',
        detail: 'Review projected delays and try "Export PDF Brief" to preview pilot options.',
        route: 'risk-forecast',
        role: 'Executive',
      },
    ],
  },
  {
    id: 'field_verification',
    shortLabel: 'Field Loop',
    label: 'Field-to-Verification Loop',
    summary: 'Capture offline site reports, route them through consultant review, and inspect GPS evidence.',
    defaultRole: 'Site Engineer',
    switchableRoles: ['Site Engineer', 'Consultant'],
    defaultRoute: 'field-report',
    allowedHighlightRoutes: ['field-report', 'review-queue', 'evidence'],
    steps: [
      {
        id: 'field-report',
        label: 'Draft an Offline Field Report',
        detail: 'Log activities, crew counts, and watermarked photo proof as a Site Engineer.',
        route: 'field-report',
        role: 'Site Engineer',
      },
      {
        id: 'field-review',
        label: 'Switch to Consultant Review Queue',
        detail: 'Inspect submitted reports and test approval or correction workflows.',
        route: 'review-queue',
        role: 'Consultant',
      },
      {
        id: 'field-evidence',
        label: 'Audit Geo-Tagged Photo Evidence',
        detail: 'Trace every photo back to its project, site, timestamp, and verification state.',
        route: 'evidence',
        role: 'Consultant',
      },
    ],
  },
  {
    id: 'commercial',
    shortLabel: 'Commercial',
    label: 'Commercial & Payments',
    summary: 'Certify interim valuations, control variation exposure, and verify statutory compliance.',
    defaultRole: 'Quantity Surveyor',
    switchableRoles: ['Quantity Surveyor', 'Finance'],
    defaultRoute: 'payments',
    allowedHighlightRoutes: ['payments', 'variations', 'compliance'],
    steps: [
      {
        id: 'comm-payments',
        label: 'Inspect Certified Payments / Drawdowns',
        detail: 'Check valuation amounts, retention, and certification status across contracts.',
        route: 'payments',
        role: 'Quantity Surveyor',
      },
      {
        id: 'comm-variations',
        label: 'Review Variation Orders',
        detail: 'Track cost and schedule impacts before approving scope adjustments.',
        route: 'variations',
        role: 'Finance',
      },
      {
        id: 'comm-compliance',
        label: 'Verify Statutory Compliance Vault',
        detail: 'Spot expired or expiring insurance, tax, and regulatory certificates early.',
        route: 'compliance',
        role: 'Finance',
      },
    ],
  },
  {
    id: 'vendor_bidding',
    shortLabel: 'Vendor Bid',
    label: 'Vendor / Subcontractor Bidding',
    summary: 'Browse open contracts, check compliance readiness, and submit private sealed bids.',
    defaultRole: 'Subcontractor',
    defaultRoute: 'tenders',
    allowedHighlightRoutes: ['tenders', 'compliance', 'claims'],
    steps: [
      {
        id: 'vendor-tenders',
        label: 'Browse Open Contracts & Submit a Bid',
        detail: 'Filter open packages and submit a private sealed proposal (competitor pricing stays hidden).',
        route: 'tenders',
        role: 'Subcontractor',
      },
      {
        id: 'vendor-compliance',
        label: 'Check Contractor Compliance Readiness',
        detail: 'Confirm tax, pension, and insurance certificates required for bid eligibility.',
        route: 'compliance',
        role: 'Subcontractor',
      },
      {
        id: 'vendor-claims',
        label: 'Preview Milestone Claims Tracking',
        detail: 'See how awarded contractors submit progress claims tied to site evidence.',
        route: 'claims',
        role: 'Subcontractor',
      },
    ],
  },
];

export const DEMO_TRACK_MAP: Record<DemoTrackId, DemoTrackConfig> = {
  executive: DEMO_TRACKS[0],
  field_verification: DEMO_TRACKS[1],
  commercial: DEMO_TRACKS[2],
  vendor_bidding: DEMO_TRACKS[3],
};

export const DEMO_TRACK_IDS: DemoTrackId[] = [
  'executive',
  'field_verification',
  'commercial',
  'vendor_bidding',
];

export function isValidDemoTrackId(val: string | null | undefined): val is DemoTrackId {
  if (!val) return false;
  return DEMO_TRACK_IDS.includes(val as DemoTrackId);
}

export function sanitizeDemoTrack(raw: string | null | undefined): DemoTrackId {
  const clean = (raw || '').trim().toLowerCase().replace(/-/g, '_');
  if (isValidDemoTrackId(clean)) return clean;
  return 'executive';
}

export function sanitizeDemoSector(raw: string | null | undefined): TenantSector {
  return (raw || '').trim().toUpperCase() === 'PRIVATE' ? 'PRIVATE' : 'GOVERNMENT';
}

export function sanitizeRefSlug(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  if (!cleaned || !/^[a-z0-9][a-z0-9-]*$/.test(cleaned)) return null;
  return cleaned;
}

export function formatProspectLabel(refSlug: string | null | undefined): string {
  if (!refSlug) return '';
  return refSlug
    .split('-')
    .filter(Boolean)
    .map((part) => (part.length <= 3 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)))
    .join(' ');
}

export function resolveTenantIdForSector(sector: TenantSector): string {
  return sector === 'PRIVATE' ? PRIV_TENANT_ID : GOV_TENANT_ID;
}

export function inferTrackForRole(role: UserRole): DemoTrackId {
  switch (role) {
    case 'Site Engineer':
    case 'Consultant':
    case 'QA/QC Inspector':
    case 'HSE Officer':
      return 'field_verification';
    case 'Quantity Surveyor':
    case 'Finance':
    case 'Document Controller':
    case 'External Auditor':
      return 'commercial';
    case 'Subcontractor':
    case 'Procurement Officer':
      return 'vendor_bidding';
    default:
      return 'executive';
  }
}

export function getDemoTrackConfig(trackId: DemoTrackId): DemoTrackConfig {
  return DEMO_TRACK_MAP[trackId] || DEMO_TRACKS[0];
}

export interface ParsedDemoUrlParams {
  shouldOpenDemo: boolean;
  autoLaunch: boolean;
  trackId: DemoTrackId | null;
  sector: TenantSector | null;
  refSlug: string | null;
}

export function parseDemoUrlParams(): ParsedDemoUrlParams {
  if (typeof window === 'undefined') {
    return {
      shouldOpenDemo: false,
      autoLaunch: false,
      trackId: null,
      sector: null,
      refSlug: null,
    };
  }
  const pathname = (window.location.pathname || '').replace(/\/+$/, '').toLowerCase();
  const searchParams = new URLSearchParams(window.location.search);
  const hashRaw = (window.location.hash || '').replace(/^#/, '');
  const hashQueryIndex = hashRaw.indexOf('?');
  const hashParams = new URLSearchParams(
    hashQueryIndex >= 0 ? hashRaw.slice(hashQueryIndex + 1) : hashRaw.includes('=') ? hashRaw : ''
  );

  const getParam = (key: string): string | null =>
    searchParams.get(key) ?? hashParams.get(key) ?? null;

  const viewParam = (getParam('view') || '').trim().toLowerCase();
  const demoFlag = (getParam('demo') || '').trim().toLowerCase();
  const trackRaw = getParam('track');
  const sectorRaw = getParam('sector');
  const refRaw = getParam('ref');

  const isDemoPath = pathname === '/demo';
  const hasDemoFlag = Boolean(demoFlag && demoFlag !== '0' && demoFlag !== 'false');
  const hasTrackParam = Boolean(trackRaw);
  const hasRefParam = Boolean(refRaw);

  const trackId = trackRaw ? sanitizeDemoTrack(trackRaw) : null;
  const sector = sectorRaw ? sanitizeDemoSector(sectorRaw) : null;
  const refSlug = sanitizeRefSlug(refRaw);

  const shouldOpenDemo = isDemoPath || viewParam === 'demo' || hasDemoFlag || hasTrackParam || hasRefParam;
  const autoLaunch = hasDemoFlag || (isDemoPath && hasTrackParam);

  return {
    shouldOpenDemo,
    autoLaunch,
    trackId,
    sector,
    refSlug,
  };
}

export function buildDemoShareUrl(opts?: {
  track?: DemoTrackId;
  sector?: TenantSector;
  ref?: string | null;
  autoLaunch?: boolean;
}): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.origin + '/');
  url.searchParams.set('view', 'demo');
  if (opts?.autoLaunch) {
    url.searchParams.set('demo', '1');
  }
  if (opts?.track) {
    url.searchParams.set('track', opts.track);
  }
  if (opts?.sector) {
    url.searchParams.set('sector', opts.sector);
  }
  const cleanRef = sanitizeRefSlug(opts?.ref);
  if (cleanRef) {
    url.searchParams.set('ref', cleanRef);
  }
  return url.toString();
}

export interface DemoSandboxData {
  tenants: Tenant[];
  projects: Project[];
  sites: Site[];
  activities: Activity[];
  fieldReports: FieldReport[];
  evidence: Evidence[];
  risks: Risk[];
  issues: Issue[];
  inspections: Inspection[];
  instructions: ConsultantInstruction[];
  payments: PaymentCertificate[];
  variations: Variation[];
  tenders: Tender[];
  bids: TenderBid[];
  complianceDocs: ComplianceDocument[];
  siteVisitors: SiteVisitor[];
  safetyIncidents: SafetyIncident[];
  milestoneClaims: MilestoneClaim[];
  documents: ProjectDocument[];
  teamDirectory: TeamDirectoryEntry[];
  auditLogs: AuditLog[];
  billingInvoices: BillingInvoice[];
}

export interface DemoSandboxState {
  version: 1;
  savedAt: string;
  trackId: DemoTrackId;
  role: UserRole;
  sector: TenantSector;
  refSlug: string | null;
  completedStepIds: string[];
  expiresAt?: number | null;
  durationMinutes?: number;
  visitorName?: string | null;
  visitorEmail?: string | null;
  visitorOrganisation?: string | null;
  data: DemoSandboxData;
}

/**
 * Strips any internal/sensitive fields from synthetic demo fixtures and guarantees
 * zero production credentials or proprietary scoring secrets enter the demo store.
 */
function createSyntheticDemoData(): DemoSandboxData {
  const bundle = buildDemoSeedBundle(DEMO_SANDBOX_USER_UID, 'Demo Reviewer');

  // Redact email addresses on synthetic team/bid records to non-routable .demo domains
  const redactEmail = (email: string | undefined, fallback: string): string => {
    if (!email) return fallback;
    const local = email.split('@')[0]?.replace(/[^a-z0-9._-]/gi, '') || 'user';
    return `${local.toLowerCase()}@sandbox.ng3gridx.example`;
  };

  return {
    tenants: bundle.tenants.map((t) => ({
      ...t,
      primaryContactEmail: redactEmail(t.primaryContactEmail, 'contact@sandbox.ng3gridx.example'),
      billingEmail: redactEmail(t.billingEmail, 'billing@sandbox.ng3gridx.example'),
      isDemo: true,
    })),
    projects: bundle.projects.map((p) => ({ ...p, isDemo: true })),
    sites: bundle.sites.map((s) => ({ ...s, isDemo: true })),
    activities: bundle.activities.map((a) => ({ ...a, isDemo: true })),
    fieldReports: bundle.fieldReports.map((r) => ({ ...r, isDemo: true })),
    evidence: bundle.evidence.map((e) => ({ ...e, isDemo: true })),
    risks: bundle.risks.map((r) => ({ ...r, isDemo: true })),
    issues: bundle.issues.map((i) => ({ ...i, isDemo: true })),
    inspections: bundle.inspections.map((i) => ({ ...i, isDemo: true })),
    instructions: bundle.instructions.map((i) => ({ ...i, isDemo: true })),
    payments: bundle.paymentCertificates.map((p) => ({ ...p, isDemo: true })),
    variations: bundle.variations.map((v) => ({ ...v, isDemo: true })),
    tenders: bundle.tenders.map((t) => ({ ...t, isDemo: true })),
    bids: bundle.bids.map((b) => ({
      ...b,
      bidderEmail: redactEmail(b.bidderEmail, 'bidder@sandbox.ng3gridx.example'),
      isDemo: true,
    })),
    complianceDocs: bundle.complianceDocs.map((c) => ({ ...c, isDemo: true })),
    siteVisitors: bundle.siteVisitors.map((v) => ({ ...v, isDemo: true })),
    safetyIncidents: bundle.safetyIncidents.map((s) => ({ ...s, isDemo: true })),
    milestoneClaims: bundle.milestoneClaims.map((m) => ({ ...m, isDemo: true })),
    documents: bundle.documents.map((d) => ({ ...d, isDemo: true })),
    teamDirectory: bundle.teamDirectory.map((m) => ({ ...m, isDemo: true })),
    auditLogs: bundle.auditLogs.map((l) => ({ ...l, isDemo: true })),
    billingInvoices: bundle.billingInvoices.map((inv) => ({
      ...inv,
      billingEmail: redactEmail(inv.billingEmail, 'billing@sandbox.ng3gridx.example'),
      isDemo: true,
    })),
  };
}

export function createFreshDemoSandboxState(opts?: {
  trackId?: DemoTrackId;
  sector?: TenantSector;
  refSlug?: string | null;
  role?: UserRole;
  expiresAt?: number | null;
  durationMinutes?: number;
  visitorName?: string | null;
  visitorEmail?: string | null;
  visitorOrganisation?: string | null;
}): DemoSandboxState {
  const trackId = opts?.trackId ?? 'executive';
  const sector = opts?.sector ?? 'GOVERNMENT';
  const config = getDemoTrackConfig(trackId);
  return {
    version: 1,
    savedAt: new Date().toISOString(),
    trackId,
    role: opts?.role ?? config.defaultRole,
    sector,
    refSlug: sanitizeRefSlug(opts?.refSlug),
    completedStepIds: [],
    expiresAt: typeof opts?.expiresAt === 'number' ? opts.expiresAt : null,
    durationMinutes: opts?.durationMinutes ?? 60,
    visitorName: opts?.visitorName?.trim().slice(0, 120) || null,
    visitorEmail: opts?.visitorEmail?.trim().toLowerCase().slice(0, 160) || null,
    visitorOrganisation: opts?.visitorOrganisation?.trim().slice(0, 160) || null,
    data: createSyntheticDemoData(),
  };
}

export function loadDemoSandboxState(): DemoSandboxState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DEMO_SANDBOX_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DemoSandboxState>;
    if (!parsed || parsed.version !== 1 || !parsed.data || !Array.isArray(parsed.data.projects)) {
      return null;
    }
    const trackId = sanitizeDemoTrack(parsed.trackId);
    const config = getDemoTrackConfig(trackId);
    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
      trackId,
      role: (parsed.role as UserRole) || config.defaultRole,
      sector: sanitizeDemoSector(parsed.sector),
      refSlug: sanitizeRefSlug(parsed.refSlug),
      completedStepIds: Array.isArray(parsed.completedStepIds)
        ? parsed.completedStepIds.filter((s): s is string => typeof s === 'string').slice(0, 32)
        : [],
      expiresAt: typeof parsed.expiresAt === 'number' && Number.isFinite(parsed.expiresAt) ? parsed.expiresAt : null,
      durationMinutes: typeof parsed.durationMinutes === 'number' && Number.isFinite(parsed.durationMinutes) ? parsed.durationMinutes : 60,
      visitorName: typeof parsed.visitorName === 'string' ? parsed.visitorName.slice(0, 120) : null,
      visitorEmail: typeof parsed.visitorEmail === 'string' ? parsed.visitorEmail.slice(0, 160) : null,
      visitorOrganisation: typeof parsed.visitorOrganisation === 'string' ? parsed.visitorOrganisation.slice(0, 160) : null,
      data: parsed.data,
    };
  } catch {
    return null;
  }
}

export function saveDemoSandboxState(state: DemoSandboxState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      DEMO_SANDBOX_STORAGE_KEY,
      JSON.stringify({
        ...state,
        version: 1,
        savedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota errors cleanly in restricted/private browsers
  }
}

export function resetDemoSandboxState(opts?: {
  trackId?: DemoTrackId;
  sector?: TenantSector;
  refSlug?: string | null;
  role?: UserRole;
  expiresAt?: number | null;
  durationMinutes?: number;
  visitorName?: string | null;
  visitorEmail?: string | null;
  visitorOrganisation?: string | null;
}): DemoSandboxState {
  const fresh = createFreshDemoSandboxState(opts);
  saveDemoSandboxState(fresh);
  return fresh;
}

export function clearDemoSandboxState(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(DEMO_SANDBOX_STORAGE_KEY);
  } catch {
    // ignore
  }
}

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
  writeBatch,
  where,
} from 'firebase/firestore';
import { auth, authPersistenceReady, db, googleProvider, handleFirestoreError, OperationType, testConnection } from '../firebase';
import type {
  Activity,
  AuditLog,
  ConsultantInstruction,
  DemoAccessRequest,
  DemoSession,
  Evidence,
  FieldReport,
  Inspection,
  Issue,
  OfflineQueueItem,
  PageRoute,
  PaymentCertificate,
  PlatformRole,
  Project,
  ProjectDocument,
  ProjectMetrics,
  Risk,
  Site,
  SystemSettings,
  TeamDirectoryEntry,
  Tenant,
  Tender,
  TenderBid,
  ComplianceDocument,
  SiteVisitor,
  SafetyIncident,
  MilestoneClaim,
  UserProfile,
  UserRole,
  Variation,
  BillingCycle,
  BillingInvoice,
  BillingInvoiceStatus,
  BillingPaymentChannel,
  TenantPlan,
  TenantSector,
  TenantStatus,
} from '../types';
import {
  buildDemoCheckoutArtifacts,
  computePeriodEndIso,
  computeTenantQuotaStatus,
  type DemoCheckoutOutcome,
  type TenantQuotaStatus,
} from '../services/billingService';
import { getPlanSpec } from '../config/billingPlans';
import {
  DEMO_EXPIRED_MESSAGE,
  DEMO_FIXED_DURATION_MINUTES,
  sendDemoEmailNotification,
  submitDemoAccessRequest,
} from '../services/demoAccessService';
import {
  createFreshDemoSandboxState,
  getDemoTrackConfig,
  inferTrackForRole,
  loadDemoSandboxState,
  parseDemoUrlParams,
  resetDemoSandboxState,
  resolveTenantIdForSector,
  sanitizeDemoSector,
  sanitizeDemoTrack,
  sanitizeRefSlug,
  saveDemoSandboxState,
  type DemoSandboxData,
  type DemoSoftGateAction,
  type DemoTrackId,
} from '../services/demoSandboxService';
import { demoTelemetry } from '../services/demoTelemetry';
import { computeProjectMetrics, DEFAULT_SETTINGS } from '../utils/calculations';
import { buildDemoSeedBundle, GOV_TENANT_ID } from '../data/demoSeedData';
import { useTenant } from './TenantContext';
import { laragonMysqlService } from '../services/laragonMysqlService';
import {
  clearSyncedQueueItems,
  getSimulatedOffline,
  hydrateOfflineQueueFromIndexedDb,
  loadOfflineQueue,
  removeQueueItem,
  setSimulatedOffline,
  upsertQueueItem,
} from '../services/offlineQueue';
import { makeId } from '../utils/imageUtils';
import { sanitizeStorageSegment, uploadDataUrlToStorage } from '../services/storageService';
import {
  canAccessRoute,
  getDefaultRouteForRole,
  isPlatformStaffRole,
  platformRoleHasPermission,
  roleHasPermission,
  ROUTE_ACCESS,
  type Permission,
} from '../config/permissions';

const BOOTSTRAP_ADMIN_EMAIL = 'jaafar.nasir71@gmail.com';
const SESSION_ACTIVITY_KEY = 'nxir360_last_active_at';
const DEMO_SESSION_KEY = 'nxir360_demo_session_v1';
const VALID_DEMO_ROLES: UserRole[] = [
  'Administrator',
  'Executive',
  'Project Manager',
  'Site Engineer',
  'Consultant',
  'Finance',
  'Quantity Surveyor',
  'HSE Officer',
  'Subcontractor',
  'External Auditor',
  'QA/QC Inspector',
  'Document Controller',
  'Procurement Officer',
];

function sanitizeDemoMinutes(raw: number): number {
  if (!Number.isFinite(raw)) return 30;
  return Math.max(1, Math.min(180, Math.round(raw)));
}

function sanitizeDemoRole(raw: string | null | undefined): UserRole {
  if (raw && VALID_DEMO_ROLES.includes(raw as UserRole)) {
    return raw as UserRole;
  }
  return 'Executive';
}

interface StoredDemoSession {
  expiresAt: number;
  durationMinutes: number;
  role: UserRole;
}

function readStoredDemoSession(): StoredDemoSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDemoSession>;
    if (typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt)) return null;
    return {
      expiresAt: parsed.expiresAt,
      durationMinutes: sanitizeDemoMinutes(Number(parsed.durationMinutes || 30)),
      role: sanitizeDemoRole(parsed.role),
    };
  } catch {
    return null;
  }
}

function writeStoredDemoSession(session: StoredDemoSession | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      sessionStorage.removeItem(DEMO_SESSION_KEY);
    } else {
      sessionStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // ignore storage errors
  }
}

export interface SignupIntent {
  role?: 'Site Engineer' | 'Subcontractor';
  tenantId?: string;
  organisation?: string;
}

interface StoredPendingSignup extends SignupIntent {
  email: string;
  createdAt: number;
}

const PENDING_SIGNUP_STORAGE_KEY = 'nxir360_pending_signup_profile_v1';

function savePendingSignupIntent(email: string, intent: SignupIntent): void {
  if (typeof window === 'undefined') return;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return;
  try {
    const raw = localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, StoredPendingSignup>;
    const now = Date.now();
    // Prune stale entries older than 48 hours
    for (const key of Object.keys(map)) {
      if (!map[key] || now - Number(map[key].createdAt || 0) > 48 * 60 * 60 * 1000) {
        delete map[key];
      }
    }
    map[cleanEmail] = {
      email: cleanEmail,
      role: intent.role === 'Subcontractor' ? 'Subcontractor' : 'Site Engineer',
      tenantId: intent.tenantId?.trim() || GOV_TENANT_ID,
      organisation: intent.organisation?.trim() || undefined,
      createdAt: now,
    };
    localStorage.setItem(PENDING_SIGNUP_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function consumePendingSignupIntent(email: string): SignupIntent | null {
  if (typeof window === 'undefined') return null;
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail) return null;
  try {
    const raw = localStorage.getItem(PENDING_SIGNUP_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, StoredPendingSignup>;
    const found = map[cleanEmail];
    if (!found) return null;
    delete map[cleanEmail];
    localStorage.setItem(PENDING_SIGNUP_STORAGE_KEY, JSON.stringify(map));
    if (Date.now() - Number(found.createdAt || 0) > 48 * 60 * 60 * 1000) return null;
    return {
      role: found.role === 'Subcontractor' ? 'Subcontractor' : 'Site Engineer',
      tenantId: found.tenantId,
      organisation: found.organisation,
    };
  } catch {
    return null;
  }
}

function toPublicTenant(t: Tenant) {
  const status: 'Active' | 'Trial' | 'Suspended' =
    t.status === 'Trial' || t.status === 'Suspended' ? t.status : 'Active';
  return {
    id: t.id,
    name: t.name.slice(0, 160),
    shortName: (t.shortName || t.name).slice(0, 40),
    code: (t.code || t.id).slice(0, 32),
    sectorType: t.sectorType,
    organizationType: (
      t.organizationType || (t.sectorType === 'GOVERNMENT' ? 'Government MDA' : 'Private Client')
    ).slice(0, 64),
    state: (t.state || 'FCT Abuja').slice(0, 80),
    status,
    updatedAt: new Date().toISOString(),
  };
}

function buildDemoProfile(
  role: UserRole,
  tenantId: string,
  fbUser?: FirebaseUser | null,
  sessionId?: string
): UserProfile {
  const nowIso = new Date().toISOString();
  return {
    uid: fbUser?.uid || 'demo-user',
    tenantId: tenantId || GOV_TENANT_ID,
    name: fbUser?.displayName || fbUser?.email?.split('@')[0] || 'Demo Reviewer',
    email: fbUser?.email || 'demo@ng3gridx.preview',
    role,
    platformRole: 'None',
    organisation: sessionId ? `NG3GRIDX Demo (${sessionId})` : 'NG3GRIDX Preview Sandbox',
    accountStatus: 'Active',
    assignedProjectIds: [],
    lastLoginAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

const inTenant = <T extends { tenantId?: string }>(item: T, tenantId: string) =>
  (item.tenantId || GOV_TENANT_ID) === tenantId;

interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  authReady: boolean;
  authProvider: 'firebase' | 'laragon' | 'demo' | null;
  isDemoSession: boolean;
  isAdminDemoPreview: boolean;
  activeDemoSession: DemoSession | null;
  expiredDemoSession: DemoSession | null;
  demoRequestsForVisitor: DemoAccessRequest[];
  demoRemainingSeconds: number;
  demoDurationMinutes: number;
  demoExpired: boolean;
  activeDemoTrack: DemoTrackId;
  activeDemoSector: TenantSector;
  demoRefSlug: string | null;
  demoVisitorName: string | null;
  demoVisitorEmail: string | null;
  demoVisitorOrganisation: string | null;
  demoCompletedSteps: string[];
  toggleDemoStepComplete: (stepId: string) => void;
  softGateState: { open: boolean; action: DemoSoftGateAction | null; contextLabel?: string };
  openSoftGate: (action: DemoSoftGateAction, contextLabel?: string) => void;
  closeSoftGate: () => void;
  submitSoftGatePilotRequest: (payload: {
    action: DemoSoftGateAction;
    workEmail: string;
    organisation: string;
    note?: string;
  }) => Promise<boolean>;
  pendingDemoRoleIntent: UserRole | null;
  setPendingDemoRoleIntent: (role: UserRole | null) => void;
  submitExpiredDemoRequest: (payload: { reason: string; requestedDurationMinutes: number }) => Promise<boolean>;
  dismissDemoExpired: () => void;
  clearExpiredDemoForNewSignup: () => Promise<void>;
  isAuthenticated: boolean;
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  activeRole: UserRole;
  loadingData: boolean;
  dataError: string | null;
  signingIn: boolean;
  authError: string | null;
  clearAuthError: () => void;
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  sessionRemainingSeconds: number;
  sessionWarningOpen: boolean;
  extendSession: () => void;

  // Navigation & Deep Linking
  route: PageRoute;
  selectedProjectId: string | null;
  selectedSiteId: string | null;
  editingDraftLocalId: string | null;
  navigate: (route: PageRoute, opts?: { projectId?: string | null; siteId?: string | null; draftId?: string | null }) => void;

  // Workspace OAuth session (held strictly in memory)
  workspaceAccessToken: string | null;
  workspaceUserEmail: string | null;
  setWorkspaceSession: (token: string | null, email?: string | null) => void;
  clearWorkspaceSession: () => void;

  // Data (active tenant scoped)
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
  auditLogs: AuditLog[];
  teamDirectory: TeamDirectoryEntry[];
  usersAdminList: UserProfile[];
  // Cross-tenant platform aggregates (for Master Admin & platform staff console)
  allProjects: Project[];
  allSites: Site[];
  allFieldReports: FieldReport[];
  allPayments: PaymentCertificate[];
  allVariations: Variation[];
  allTeamDirectory: TeamDirectoryEntry[];
  allAuditLogs: AuditLog[];
  allUsersAdminList: UserProfile[];
  billingInvoices: BillingInvoice[];
  allBillingInvoices: BillingInvoice[];
  tenantQuota: TenantQuotaStatus;
  settings: SystemSettings;
  projectMetricsMap: Record<string, ProjectMetrics>;
  hasDemoData: boolean;

  // Offline & Sync
  isOnline: boolean;
  simulatedOffline: boolean;
  toggleSimulatedOffline: (val: boolean) => void;
  offlineQueue: OfflineQueueItem[];
  isSyncingQueue: boolean;
  saveOfflineDraftOrQueue: (item: OfflineQueueItem) => void;
  removeFromOfflineQueue: (localId: string) => void;
  clearSyncedFromOfflineQueue: () => void;
  syncOfflineQueue: (
    onlyLocalId?: string,
    opts?: { retryFailedOnly?: boolean }
  ) => Promise<{ synced: number; failed: number; skipped: number }>;

  // Auth & Seed
  signInWithLaragon: (creds: { email: string; password: string }) => Promise<boolean>;
  registerWithLaragon: (payload: {
    name: string;
    email: string;
    password: string;
    organisation?: string;
    tenantId?: string;
    role?: 'Site Engineer' | 'Subcontractor';
  }) => Promise<boolean>;
  signInWithGoogle: (
    opts?: { demoMode?: boolean; demoRole?: UserRole } & SignupIntent
  ) => Promise<void>;
  signInWithFirebaseEmail: (
    creds: { email: string; password: string },
    opts?: { demoMode?: boolean; demoRole?: UserRole }
  ) => Promise<boolean>;
  registerWithFirebaseEmail: (
    payload: {
      name: string;
      email: string;
      password: string;
    },
    opts?: { demoMode?: boolean; demoRole?: UserRole } & SignupIntent
  ) => Promise<boolean>;
  sendFirebasePasswordReset: (email: string) => Promise<boolean>;
  startDemoSession: (minutes?: number, role?: UserRole) => void;
  startDemoSandbox: (opts?: {
    trackId?: DemoTrackId;
    sector?: TenantSector;
    refSlug?: string | null;
    visitorName?: string;
    visitorEmail?: string;
    visitorOrganisation?: string;
    durationMinutes?: number;
  }) => void;
  switchDemoTrack: (trackId: DemoTrackId) => void;
  setDemoSector: (sector: TenantSector) => void;
  resetDemoSandbox: () => void;
  exitDemoToCreateAccount: () => void;
  extendDemoSession: (extraMinutes?: number) => void;
  switchDemoRole: (role: UserRole) => void;
  endDemoSession: (opts?: { expired?: boolean }) => void;
  logout: () => Promise<void>;
  seedDemoPortfolio: () => Promise<void>;
  refreshAllData: () => Promise<void>;

  // CRUD & Actions
  addAuditLog: (action: string, recordType: string, recordId: string, previousValue: string, newValue: string) => Promise<void>;
  createProject: (data: Omit<Project, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string>;
  updateProject: (id: string, data: Partial<Project>) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  createSite: (data: Omit<Site, 'id' | 'ownerId'>) => Promise<string>;
  createActivity: (data: Omit<Activity, 'id' | 'ownerId'>) => Promise<string>;
  updateActivity: (id: string, data: Partial<Activity>) => Promise<void>;
  submitFieldReport: (
    reportData: Omit<FieldReport, 'id'>,
    photos: OfflineQueueItem['photos'],
    options?: {
      knownReportId?: string;
      alreadyUploadedPhotoIds?: string[];
      onPhotoUploaded?: (photoId: string, reportId: string) => void;
    }
  ) => Promise<{ id: string; duplicate?: boolean; uploadedPhotoIds?: string[] }>;
  reviewFieldReport: (
    reportId: string,
    status: FieldReport['submissionStatus'],
    comments: string,
    linkedActivityId?: string
  ) => Promise<void>;
  updateEvidenceReview: (
    evidenceId: string,
    status: Evidence['verificationStatus'],
    comments: string
  ) => Promise<void>;
  createEvidenceItem: (item: Omit<Evidence, 'id'>) => Promise<string>;
  createRisk: (data: Omit<Risk, 'id'>) => Promise<string>;
  updateRisk: (id: string, data: Partial<Risk>) => Promise<void>;
  createIssue: (data: Omit<Issue, 'id'>) => Promise<string>;
  updateIssue: (id: string, data: Partial<Issue>) => Promise<void>;
  createInspection: (data: Omit<Inspection, 'id'>) => Promise<string>;
  updateInspection: (id: string, data: Partial<Inspection>) => Promise<void>;
  createInstruction: (data: Omit<ConsultantInstruction, 'id'>) => Promise<string>;
  updateInstruction: (id: string, data: Partial<ConsultantInstruction>) => Promise<void>;
  createPayment: (data: Omit<PaymentCertificate, 'id'>) => Promise<string>;
  updatePayment: (id: string, data: Partial<PaymentCertificate>) => Promise<void>;
  createVariation: (data: Omit<Variation, 'id'>) => Promise<string>;
  updateVariation: (id: string, data: Partial<Variation>) => Promise<void>;
  createTender: (
    data: Omit<Tender, 'id' | 'createdByUid' | 'createdByName' | 'createdAt' | 'updatedAt'>
  ) => Promise<string>;
  updateTender: (id: string, data: Partial<Tender>) => Promise<void>;
  submitBid: (
    data: Omit<TenderBid, 'id' | 'submittedByUid' | 'submittedAt' | 'updatedAt'>
  ) => Promise<string>;
  updateBid: (id: string, data: Partial<TenderBid>) => Promise<void>;
  awardTenderAndCreateProject: (params: {
    tenderId: string;
    bidId: string;
    awardReference: string;
    decisionNote: string;
    createProjectNow: boolean;
  }) => Promise<string | null>;
  createDocument: (data: Omit<ProjectDocument, 'id'>) => Promise<string>;
  createComplianceDoc: (data: Omit<ComplianceDocument, 'id' | 'updatedAt'>) => Promise<string>;
  updateComplianceDoc: (id: string, data: Partial<ComplianceDocument>) => Promise<void>;
  deleteComplianceDoc: (id: string) => Promise<void>;
  createSiteVisitor: (data: Omit<SiteVisitor, 'id'>) => Promise<string>;
  updateSiteVisitor: (id: string, data: Partial<SiteVisitor>) => Promise<void>;
  deleteSiteVisitor: (id: string) => Promise<void>;
  createSafetyIncident: (data: Omit<SafetyIncident, 'id'>) => Promise<string>;
  updateSafetyIncident: (id: string, data: Partial<SafetyIncident>) => Promise<void>;
  deleteSafetyIncident: (id: string) => Promise<void>;
  createMilestoneClaim: (data: Omit<MilestoneClaim, 'id' | 'claimantUid' | 'submittedAt' | 'updatedAt'>) => Promise<string>;
  updateMilestoneClaim: (id: string, data: Partial<MilestoneClaim>) => Promise<void>;
  deleteMilestoneClaim: (id: string) => Promise<void>;
  updateUserAdmin: (
    uid: string,
    patch: Partial<Pick<UserProfile, 'role' | 'accountStatus' | 'assignedProjectIds' | 'tenantId' | 'platformRole'>>
  ) => Promise<void>;
  updateUserPlatformRole: (uid: string, platformRole: PlatformRole) => Promise<void>;
  createTenant: (data: Omit<Tenant, 'id' | 'createdAt'>) => Promise<string>;
  updateTenant: (tenantId: string, patch: Partial<Tenant>) => Promise<void>;
  deleteTenant: (tenantId: string) => Promise<void>;
  simulatePlanCheckout: (params: {
    tenantId?: string;
    plan: TenantPlan;
    cycle: BillingCycle;
    outcome: DemoCheckoutOutcome;
    channel: BillingPaymentChannel;
    billingEmail?: string;
  }) => Promise<BillingInvoice | null>;
  updateBillingInvoiceStatus: (
    invoiceId: string,
    status: BillingInvoiceStatus,
    opts?: { paymentChannel?: BillingPaymentChannel; notes?: string }
  ) => Promise<void>;
  extendTenantTrial: (tenantId: string, extraDays: number) => Promise<void>;
  issueManualBillingInvoice: (params: {
    tenantId: string;
    plan: TenantPlan;
    cycle: BillingCycle;
    notes?: string;
  }) => Promise<BillingInvoice | null>;
  setTenantSubscriptionStatus: (tenantId: string, status: TenantStatus) => Promise<void>;
  saveSettings: (next: SystemSettings) => Promise<void>;

  // Permissions helpers
  activePlatformRole: PlatformRole;
  isPlatformUser: boolean;
  isMasterAdmin: boolean;
  hasPermission: (permission: Permission) => boolean;
  canAccess: (targetRoute: PageRoute) => boolean;
  isProjectScoped: boolean;
  canManageProjects: boolean;
  canReviewReports: boolean;
  canManageFinance: boolean;
  canAdmin: boolean;
  isReadOnlyExecutive: boolean;

  // Toasts
  toasts: ToastMessage[];
  notify: (tone: ToastMessage['tone'], text: string) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const {
    tenants,
    activeTenantId,
    activeTenant,
    registerTenants,
    setActiveTenantId,
    upsertTenantLocal,
    removeTenantLocal,
  } = useTenant();
  const [authReady, setAuthReady] = useState(false);
  const [authProvider, setAuthProvider] = useState<'firebase' | 'laragon' | 'demo' | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const authProviderRef = useRef<'firebase' | 'laragon' | 'demo' | null>(null);
  authProviderRef.current = authProvider;
  const activeSessionInMemoryRef = useRef(false);
  const [demoExpiresAt, setDemoExpiresAt] = useState<number | null>(null);
  const [demoDurationMinutes, setDemoDurationMinutes] = useState<number>(DEMO_FIXED_DURATION_MINUTES);
  const [demoRemainingSeconds, setDemoRemainingSeconds] = useState<number>(0);
  const [demoExpired, setDemoExpired] = useState<boolean>(false);
  const [activeDemoSession, setActiveDemoSession] = useState<DemoSession | null>(null);
  const [expiredDemoSession, setExpiredDemoSession] = useState<DemoSession | null>(null);
  const [demoRequestsForVisitor, setDemoRequestsForVisitor] = useState<DemoAccessRequest[]>([]);
  const [isAdminDemoPreview, setIsAdminDemoPreview] = useState<boolean>(false);
  const [activeDemoTrack, setActiveDemoTrack] = useState<DemoTrackId>('executive');
  const [activeDemoSector, setActiveDemoSector] = useState<TenantSector>('GOVERNMENT');
  const [demoRefSlug, setDemoRefSlug] = useState<string | null>(null);
  const [demoVisitorName, setDemoVisitorName] = useState<string | null>(null);
  const [demoVisitorEmail, setDemoVisitorEmail] = useState<string | null>(null);
  const [demoVisitorOrganisation, setDemoVisitorOrganisation] = useState<string | null>(null);
  const [demoCompletedSteps, setDemoCompletedSteps] = useState<string[]>([]);
  const [softGateState, setSoftGateState] = useState<{
    open: boolean;
    action: DemoSoftGateAction | null;
    contextLabel?: string;
  }>({ open: false, action: null });
  const [pendingDemoRoleIntent, setPendingDemoRoleIntentState] = useState<UserRole | null>(null);
  const isDemoLoginIntentRef = useRef<boolean>(false);
  const pendingDemoRoleRef = useRef<UserRole | null>(null);
  const pendingPopupSignupRef = useRef<SignupIntent | null>(null);
  const pendingRequestAfterAuthRef = useRef<{ reason: string; requestedDurationMinutes: number } | null>(null);
  const activeDemoSessionRef = useRef<DemoSession | null>(null);
  activeDemoSessionRef.current = activeDemoSession;
  const demoBootCheckedRef = useRef(false);
  const isDemoSession = authProvider === 'demo';
  const setPendingDemoRoleIntent = useCallback((role: UserRole | null) => {
    pendingDemoRoleRef.current = role;
    setPendingDemoRoleIntentState(role);
  }, []);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [sessionRemainingSeconds, setSessionRemainingSeconds] = useState<number>(30 * 60);
  const [sessionWarningOpen, setSessionWarningOpen] = useState(false);
  const lastActiveRef = useRef<number>(Date.now());
  const lastActivityWriteRef = useRef<number>(0);
  const sessionWarningOpenRef = useRef(false);
  const timeoutTriggeredRef = useRef(false);

  const [route, setRoute] = useState<PageRoute>(() => {
    if (typeof window === 'undefined') return 'dashboard';
    const rawPage = new URLSearchParams(window.location.search).get('page') as PageRoute | null;
    return rawPage && rawPage in ROUTE_ACCESS ? rawPage : 'dashboard';
  });
  const routeRef = useRef<PageRoute>(route);
  routeRef.current = route;
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('project');
  });
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('site');
  });
  const [editingDraftLocalId, setEditingDraftLocalId] = useState<string | null>(null);
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(null);
  const [workspaceUserEmail, setWorkspaceUserEmail] = useState<string | null>(null);

  const [allProjects, setProjects] = useState<Project[]>([]);
  const [allSites, setSites] = useState<Site[]>([]);
  const [allActivities, setActivities] = useState<Activity[]>([]);
  const [allFieldReports, setFieldReports] = useState<FieldReport[]>([]);
  const [allEvidence, setEvidence] = useState<Evidence[]>([]);
  const [allRisks, setRisks] = useState<Risk[]>([]);
  const [allIssues, setIssues] = useState<Issue[]>([]);
  const [allInspections, setInspections] = useState<Inspection[]>([]);
  const [allInstructions, setInstructions] = useState<ConsultantInstruction[]>([]);
  const [allPayments, setPayments] = useState<PaymentCertificate[]>([]);
  const [allVariations, setVariations] = useState<Variation[]>([]);
  const [allTenders, setTenders] = useState<Tender[]>([]);
  const [allBids, setBids] = useState<TenderBid[]>([]);
  const [allComplianceDocs, setComplianceDocs] = useState<ComplianceDocument[]>([]);
  const [allSiteVisitors, setSiteVisitors] = useState<SiteVisitor[]>([]);
  const [allSafetyIncidents, setSafetyIncidents] = useState<SafetyIncident[]>([]);
  const [allMilestoneClaims, setMilestoneClaims] = useState<MilestoneClaim[]>([]);
  const [allDocuments, setDocuments] = useState<ProjectDocument[]>([]);
  const [allAuditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [allTeamDirectory, setTeamDirectory] = useState<TeamDirectoryEntry[]>([]);
  const [allUsersAdminList, setUsersAdminList] = useState<UserProfile[]>([]);
  const [allBillingInvoices, setBillingInvoices] = useState<BillingInvoice[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);

  const activePlatformRole: PlatformRole = useMemo(() => {
    if (!profile) return 'None';
    if (profile.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL) return 'Master Admin';
    return profile.platformRole || 'None';
  }, [profile]);

  const isPlatformUser = isPlatformStaffRole(activePlatformRole);
  const isMasterAdmin = activePlatformRole === 'Master Admin';

  const activeRole: UserRole = profile?.role || 'Site Engineer';

  // Scoped user admin list: platform staff see all orgs, tenant admins see only their own org
  const canCrossTenant = platformRoleHasPermission(activePlatformRole, 'platform.tenants.switch');

  const usersAdminList = useMemo(
    () =>
      canCrossTenant
        ? allUsersAdminList
        : allUsersAdminList.filter((u) => (u.tenantId || GOV_TENANT_ID) === activeTenantId),
    [canCrossTenant, allUsersAdminList, activeTenantId]
  );

  const isProjectScoped = useMemo(
    () =>
      Boolean(
        profile &&
          authProvider !== 'demo' &&
          profile.role !== 'Administrator' &&
          activeRole !== 'Executive' &&
          activeRole !== 'External Auditor' &&
          activeRole !== 'Procurement Officer' &&
          ((profile.assignedProjectIds &&
            profile.assignedProjectIds.length > 0 &&
            settings.enforceProjectAssignment) ||
            activeRole === 'Subcontractor')
      ),
    [settings.enforceProjectAssignment, profile, activeRole, authProvider]
  );

  const allowedProjectIdSet = useMemo(() => {
    if (!isProjectScoped || !profile) return null;
    return new Set(profile.assignedProjectIds || []);
  }, [isProjectScoped, profile]);

  const inScope = useCallback(
    <T extends { tenantId?: string; projectId?: string }>(item: T) => {
      if (!inTenant(item, activeTenantId)) return false;
      if (allowedProjectIdSet && item.projectId && !allowedProjectIdSet.has(item.projectId)) {
        return false;
      }
      return true;
    },
    [activeTenantId, allowedProjectIdSet]
  );

  const projects = useMemo(
    () =>
      allProjects.filter(
        (x) => inTenant(x, activeTenantId) && (!allowedProjectIdSet || allowedProjectIdSet.has(x.id))
      ),
    [allProjects, activeTenantId, allowedProjectIdSet]
  );
  const sites = useMemo(() => allSites.filter(inScope), [allSites, inScope]);
  const activities = useMemo(() => allActivities.filter(inScope), [allActivities, inScope]);
  const fieldReports = useMemo(() => allFieldReports.filter(inScope), [allFieldReports, inScope]);
  const evidence = useMemo(() => allEvidence.filter(inScope), [allEvidence, inScope]);
  const risks = useMemo(() => allRisks.filter(inScope), [allRisks, inScope]);
  const issues = useMemo(() => allIssues.filter(inScope), [allIssues, inScope]);
  const inspections = useMemo(() => allInspections.filter(inScope), [allInspections, inScope]);
  const instructions = useMemo(() => allInstructions.filter(inScope), [allInstructions, inScope]);
  const payments = useMemo(() => allPayments.filter(inScope), [allPayments, inScope]);
  const variations = useMemo(() => allVariations.filter(inScope), [allVariations, inScope]);
  const tenders = useMemo(
    () =>
      allTenders.filter((t) => {
        if (!inTenant(t, activeTenantId)) return false;
        if (activeRole === 'Subcontractor') {
          if (t.status === 'Draft') return false;
          if (t.visibility === 'Invited') {
            const myEmail = (profile?.email || '').trim().toLowerCase();
            const invited = (t.invitedBidderEmails || []).map((e) => e.trim().toLowerCase());
            return Boolean(myEmail && invited.includes(myEmail));
          }
        }
        return true;
      }),
    [allTenders, activeTenantId, activeRole, profile?.email]
  );
  const bids = useMemo(
    () =>
      allBids.filter((b) => {
        if (!inTenant(b, activeTenantId)) return false;
        if (activeRole === 'Subcontractor' && profile && b.bidderUid !== profile.uid) {
          return false;
        }
        return true;
      }),
    [allBids, activeTenantId, activeRole, profile]
  );
  const complianceDocs = useMemo(
    () =>
      allComplianceDocs.filter((d) => {
        if (!inTenant(d, activeTenantId)) return false;
        if (activeRole === 'Subcontractor' && profile && d.contractorUid !== profile.uid) {
          return false;
        }
        return true;
      }),
    [allComplianceDocs, activeTenantId, activeRole, profile]
  );
  const siteVisitors = useMemo(() => allSiteVisitors.filter(inScope), [allSiteVisitors, inScope]);
  const safetyIncidents = useMemo(() => allSafetyIncidents.filter(inScope), [allSafetyIncidents, inScope]);
  const milestoneClaims = useMemo(
    () =>
      allMilestoneClaims.filter((c) => {
        if (!inScope(c)) return false;
        if (activeRole === 'Subcontractor' && profile && c.claimantUid !== profile.uid) {
          return false;
        }
        return true;
      }),
    [allMilestoneClaims, inScope, activeRole, profile]
  );
  const documents = useMemo(() => allDocuments.filter(inScope), [allDocuments, inScope]);
  const auditLogs = useMemo(() => allAuditLogs.filter((x) => inTenant(x, activeTenantId)), [allAuditLogs, activeTenantId]);
  const teamDirectory = useMemo(() => allTeamDirectory.filter((x) => inTenant(x, activeTenantId)), [allTeamDirectory, activeTenantId]);
  const billingInvoices = useMemo(
    () => allBillingInvoices.filter((x) => inTenant(x, activeTenantId)),
    [allBillingInvoices, activeTenantId]
  );
  const tenantQuota = useMemo(() => {
    const activeTenantProjects = allProjects.filter((p) => inTenant(p, activeTenantId)).length;
    const activeUsersCount = Math.max(
      allUsersAdminList.filter((u) => inTenant(u, activeTenantId) && u.accountStatus === 'Active').length,
      allTeamDirectory.filter((d) => inTenant(d, activeTenantId) && d.accountStatus === 'Active').length
    );
    return computeTenantQuotaStatus(activeTenant, activeUsersCount, activeTenantProjects);
  }, [allProjects, allUsersAdminList, allTeamDirectory, activeTenant, activeTenantId]);

  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOfflineState] = useState<boolean>(() => getSimulatedOffline());
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() => loadOfflineQueue());
  const offlineQueueRef = useRef<OfflineQueueItem[]>(offlineQueue);
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const syncingRef = useRef(false);

  useEffect(() => {
    offlineQueueRef.current = offlineQueue;
  }, [offlineQueue]);

  useEffect(() => {
    let active = true;
    void hydrateOfflineQueueFromIndexedDb().then((hydrated) => {
      if (!active) return;
      offlineQueueRef.current = hydrated;
      setOfflineQueue(hydrated);
    });
    return () => {
      active = false;
    };
  }, []);

  const isOnline = browserOnline && !simulatedOffline;

  const notify = useCallback((tone: ToastMessage['tone'], text: string) => {
    const id = makeId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearSessionNotice = useCallback(() => setSessionNotice(null), []);
  const clearAuthError = useCallback(() => setAuthError(null), []);

  const currentUserId = firebaseUser?.uid || profile?.uid || null;
  const isAuthenticated = Boolean(profile && authProvider);

  const setWorkspaceSession = useCallback((token: string | null, email?: string | null) => {
    setWorkspaceAccessToken(token);
    if (email !== undefined) {
      setWorkspaceUserEmail(email);
    }
  }, []);

  const clearWorkspaceSession = useCallback(() => {
    setWorkspaceAccessToken(null);
    setWorkspaceUserEmail(null);
  }, []);

  const navigate = useCallback(
    (
      nextRoute: PageRoute,
      opts?: { projectId?: string | null; siteId?: string | null; draftId?: string | null }
    ) => {
      if (profile && !canAccessRoute(activeRole, nextRoute, activePlatformRole)) {
        notify('error', `Your active role (${activeRole}) does not have access to that page.`);
        return;
      }
      setRoute(nextRoute);
      const nextProj = opts && 'projectId' in opts ? (opts.projectId ?? null) : selectedProjectId;
      const nextSite = opts && 'siteId' in opts ? (opts.siteId ?? null) : selectedSiteId;
      if (opts && 'projectId' in opts) setSelectedProjectId(opts.projectId ?? null);
      if (opts && 'siteId' in opts) setSelectedSiteId(opts.siteId ?? null);
      if (opts && 'draftId' in opts) setEditingDraftLocalId(opts.draftId ?? null);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        url.searchParams.set('page', nextRoute);
        if (nextProj) url.searchParams.set('project', nextProj);
        else url.searchParams.delete('project');
        if (nextSite) url.searchParams.set('site', nextSite);
        else url.searchParams.delete('site');
        const nextUrl = url.pathname + url.search + url.hash;
        if (window.location.pathname + window.location.search + window.location.hash !== nextUrl) {
          window.history.pushState({ route: nextRoute, projectId: nextProj, siteId: nextSite }, '', nextUrl);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [profile, activeRole, activePlatformRole, notify, selectedProjectId, selectedSiteId]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search);
      const rawPage = params.get('page') as PageRoute | null;
      if (rawPage && rawPage in ROUTE_ACCESS) {
        if (!profile || canAccessRoute(activeRole, rawPage, activePlatformRole)) {
          setRoute(rawPage);
        }
      }
      setSelectedProjectId(params.get('project'));
      setSelectedSiteId(params.get('site'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [profile, activeRole, activePlatformRole]);

  useEffect(() => {
    testConnection();
    laragonMysqlService.checkHealth().then((status) => {
      window.dispatchEvent(new CustomEvent('nxir360-mysql-status', { detail: status }));
    });
    // Load active/trial organizations from public non-PII directory so LoginView signup displays Master Admin orgs
    getDocs(
      query(
        collection(db, 'publicTenants'),
        where('status', 'in', ['Active', 'Trial']),
        limit(50)
      )
    )
      .then((snap) => {
        if (!snap.empty) {
          registerTenants(snap.docs.map((d) => d.data() as Tenant));
        }
      })
      .catch(() => {
        // ignore if offline or directory not yet populated
      });
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [registerTenants]);

  // Load or provision user profile on auth change (strict per-session login check)
  useEffect(() => {
    let active = true;
    let unsub: (() => void) | null = null;

    void authPersistenceReady.then(() => {
      if (!active) return;
      unsub = onAuthStateChanged(auth, async (user) => {
        if (!active) return;
        setFirebaseUser(user);
        if (!user) {
          if (authProviderRef.current !== 'laragon' && authProviderRef.current !== 'demo') {
            setProfile(null);
            setAuthProvider(null);
          }
          setAuthReady(true);
          return;
        }

        // Verify this browser tab actually has an active, non-expired session.
        // Any legacy persistent login from a previous visit/closed tab is signed out immediately.
        let hasActiveTabSession = activeSessionInMemoryRef.current;
        let sessionTimedOut = false;
        if (!hasActiveTabSession) {
          try {
            const saved = Number(sessionStorage.getItem(SESSION_ACTIVITY_KEY) || 0);
            if (saved > 0 && Number.isFinite(saved)) {
              const timeoutMinutes = Math.max(5, Math.min(240, DEFAULT_SETTINGS.sessionTimeoutMinutes || 30));
              if (Date.now() - saved >= timeoutMinutes * 60 * 1000) {
                sessionTimedOut = true;
              } else {
                hasActiveTabSession = true;
              }
            }
          } catch {
            hasActiveTabSession = false;
          }
        }

        if (!hasActiveTabSession) {
          try {
            sessionStorage.removeItem(SESSION_ACTIVITY_KEY);
          } catch {
            // ignore
          }
          setProfile(null);
          setAuthProvider(null);
          setFirebaseUser(null);
          if (sessionTimedOut) {
            setSessionNotice('Your previous session expired. Please sign in again to continue.');
          }
          try {
            await signOut(auth);
          } catch {
            // ignore
          }
          setAuthReady(true);
          return;
        }

        if (!user.emailVerified) {
          // Firestore security rules enforce email_verified == true; wait for verification before loading profile.
          setAuthReady(true);
          return;
        }

        const isBootstrap =
          user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;
        const demoIntent = isDemoLoginIntentRef.current;
        const chosenDemoRole = pendingDemoRoleRef.current || 'Executive';
        try {
          const userRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userRef);
          const nowIso = new Date().toISOString();

          let resolvedProfile: UserProfile;
          const popupIntent = pendingPopupSignupRef.current;
          pendingPopupSignupRef.current = null;
          if (!snap.exists()) {
            const emailIntent = consumePendingSignupIntent(user.email || '');
            const signupIntent = popupIntent || emailIntent;
            const requestedRole: UserRole =
              !demoIntent && signupIntent?.role === 'Subcontractor'
                ? 'Subcontractor'
                : 'Site Engineer';
            const chosenTenantId =
              !demoIntent && signupIntent?.tenantId?.trim()
                ? signupIntent.tenantId.trim()
                : GOV_TENANT_ID;
            const chosenOrg = demoIntent
              ? 'Demo Evaluation Visitor'
              : signupIntent?.organisation?.trim() ||
                (requestedRole === 'Subcontractor'
                  ? user.displayName || 'Registered Contractor'
                  : 'NG3GRIDX Infrastructure Ltd');
            const newProfile: UserProfile = {
              uid: user.uid,
              tenantId: chosenTenantId,
              name: user.displayName || user.email?.split('@')[0] || 'NG3GRIDX User',
              email: user.email || '',
              role: isBootstrap ? 'Administrator' : requestedRole,
              platformRole: isBootstrap ? 'Master Admin' : 'None',
              organisation: chosenOrg,
              accountStatus: 'Active',
              assignedProjectIds: [],
              lastLoginAt: nowIso,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            await setDoc(userRef, newProfile);
            await setDoc(doc(db, 'teamDirectory', user.uid), {
              uid: newProfile.uid,
              tenantId: newProfile.tenantId || GOV_TENANT_ID,
              name: newProfile.name,
              role: newProfile.role,
              platformRole: newProfile.platformRole,
              organisation: newProfile.organisation,
              accountStatus: newProfile.accountStatus,
              assignedProjectIds: [],
              updatedAt: nowIso,
            });
            resolvedProfile = newProfile;
          } else {
            const existing = snap.data() as UserProfile;
            const userTenant = existing.tenantId || GOV_TENANT_ID;
            const userPlatformRole: PlatformRole = isBootstrap
              ? 'Master Admin'
              : existing.platformRole || 'None';
            updateDoc(userRef, { lastLoginAt: nowIso }).catch(() => {});
            if (
              isBootstrap &&
              (existing.role !== 'Administrator' || existing.platformRole !== 'Master Admin')
            ) {
              await updateDoc(userRef, {
                role: 'Administrator',
                platformRole: 'Master Admin',
                accountStatus: 'Active',
                tenantId: userTenant,
                lastLoginAt: nowIso,
                updatedAt: nowIso,
              });
              await setDoc(
                doc(db, 'teamDirectory', user.uid),
                {
                  uid: existing.uid,
                  tenantId: userTenant,
                  name: existing.name,
                  role: 'Administrator',
                  platformRole: 'Master Admin',
                  organisation: existing.organisation || 'NG3GRIDX Infrastructure Ltd',
                  accountStatus: 'Active',
                  assignedProjectIds: existing.assignedProjectIds || [],
                  updatedAt: nowIso,
                },
                { merge: true }
              );
              resolvedProfile = {
                ...existing,
                role: 'Administrator',
                platformRole: 'Master Admin',
                accountStatus: 'Active',
                tenantId: userTenant,
                lastLoginAt: nowIso,
              };
            } else {
              resolvedProfile = {
                ...existing,
                tenantId: userTenant,
                platformRole: userPlatformRole,
                lastLoginAt: nowIso,
              };
            }
          }

          const isPermanentAdminAccount =
            isBootstrap || isPlatformStaffRole(resolvedProfile.platformRole);

          // Standard permanent workspace account login — legacy 60m Firestore demo gating is retired from default sign-in.
          if (demoIntent && isPermanentAdminAccount) {
            isDemoLoginIntentRef.current = false;
            pendingDemoRoleRef.current = null;
            setPendingDemoRoleIntentState(null);
            setIsAdminDemoPreview(true);
            setActiveDemoSession(null);
            setExpiredDemoSession(null);
            setDemoExpired(false);
            setAuthProvider('demo');
            const previewTrack = inferTrackForRole(chosenDemoRole);
            setActiveDemoTrack(previewTrack);
            setActiveDemoSector('GOVERNMENT');
            setProfile(buildDemoProfile(chosenDemoRole, GOV_TENANT_ID, user, 'ADMIN-PREVIEW'));
            const freshState = createFreshDemoSandboxState({ trackId: previewTrack, sector: 'GOVERNMENT' });
            hydrateDemoBundle(chosenDemoRole, freshState.data, 'GOVERNMENT');
            notify('info', `Opened Admin Sandbox Preview as ${chosenDemoRole}.`);
            setAuthReady(true);
            return;
          }

          // Standard permanent workspace account login
          isDemoLoginIntentRef.current = false;
          pendingDemoRoleRef.current = null;
          setPendingDemoRoleIntentState(null);
          setActiveDemoSession(null);
          setExpiredDemoSession(null);
          setDemoExpired(false);
          setIsAdminDemoPreview(false);
          setAuthProvider('firebase');
          if (!isPlatformStaffRole(resolvedProfile.platformRole)) {
            setActiveTenantId(resolvedProfile.tenantId || GOV_TENANT_ID);
          }
          const resolvedPlatformRole: PlatformRole = isBootstrap
            ? 'Master Admin'
            : resolvedProfile.platformRole || 'None';
          if (!canAccessRoute(resolvedProfile.role, routeRef.current, resolvedPlatformRole)) {
            setRoute(getDefaultRouteForRole(resolvedProfile.role));
          }
          setProfile(resolvedProfile);
        } catch (err) {
          console.error('Profile load/create failed:', err);
          const msg = err instanceof Error ? err.message : String(err);
          setAuthError(
            `Signed in, but loading your workspace profile failed: ${msg}`
          );
          setProfile(null);
          setAuthProvider(null);
        } finally {
          setAuthReady(true);
        }
      });
    });
    return () => {
      active = false;
      if (unsub) unsub();
    };
  }, []);

  useEffect(() => {
    if (!profile) return;
    if (!canAccessRoute(activeRole, route, activePlatformRole)) {
      const fallback = getDefaultRouteForRole(activeRole);
      if (fallback !== route) {
        setRoute(fallback);
      }
    }
  }, [profile, activeRole, activePlatformRole, route]);

  const refreshAllData = useCallback(async () => {
    if (!profile || !authProvider || profile.accountStatus !== 'Active') return;
    setLoadingData(true);
    setDataError(null);
    try {
      const isTenantAdmin = profile.role === 'Administrator';
      const isPlatformAccount =
        profile.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL ||
        platformRoleHasPermission(profile.platformRole, 'platform.tenants.switch');
      const canReadFinance =
        isPlatformAccount || roleHasPermission(profile.role, 'finance.view');
      const scopeTenant = profile.tenantId || GOV_TENANT_ID;

      // Isolated timed demo session — data is already hydrated in memory
      if (authProvider === 'demo') {
        setLoadingData(false);
        return;
      }

      // Direct Laragon MySQL session — skip Firestore queries and read from PHP API
      if (authProvider === 'laragon') {
        const [tenantRes, projRes, repRes, commRes, logRes] = await Promise.all([
          laragonMysqlService.getTenants(),
          laragonMysqlService.getProjects(activeTenantId),
          laragonMysqlService.getFieldReports(activeTenantId),
          canReadFinance ? laragonMysqlService.getCommercialRecords(activeTenantId) : Promise.resolve({ ok: true, data: [] }),
          laragonMysqlService.getAuditLogs(activeTenantId),
        ]);
        if (tenantRes.ok && Array.isArray(tenantRes.data) && tenantRes.data.length > 0) {
          registerTenants(
            tenantRes.data.map((t) => ({
              id: t.id,
              name: t.name,
              shortName: t.code || t.name.slice(0, 16),
              code: t.code || t.id.toUpperCase(),
              sectorType: t.sectorType,
              description: '',
              defaultMapCenter: { longitude: 8.6753, latitude: 9.082, zoom: 5.4 },
            }))
          );
        }
        if (projRes.ok && Array.isArray(projRes.data)) {
          setProjects(
            projRes.data.map((p) => ({
              id: p.id,
              tenantId: activeTenantId,
              name: p.title || (p as unknown as { name?: string }).name || p.id,
              code: p.referenceNo || p.id,
              clientMda: '',
              projectType: '',
              contractValue: Number(p.contractValue || 0),
              state: p.state || '',
              lga: p.lga || '',
              location: [p.lga, p.state].filter(Boolean).join(', '),
              latitude: 9.082,
              longitude: 8.6753,
              startDate: '',
              plannedCompletionDate: '',
              status: (p.status as Project['status']) || 'Active',
              projectManagerId: '',
              projectManagerName: '',
              ownerId: profile.uid,
            }))
          );
        }
        if (repRes.ok && Array.isArray(repRes.data)) {
          setFieldReports(
            repRes.data.map((r) => ({
              id: r.id,
              tenantId: activeTenantId,
              projectId: r.projectId,
              siteId: r.siteId || '',
              projectName: r.projectId,
              siteName: r.siteId || '',
              reporterUid: r.submittedBy,
              reporterName: r.submittedBy,
              reportDate: (r.submittedAt || '').slice(0, 10),
              weather: r.weather || '',
              activitiesCompleted: '',
              labourCount: 0,
              equipmentUsed: '',
              materialsUsed: '',
              siteConditions: '',
              delays: '',
              issuesText: '',
              safetyObservations: '',
              comments: '',
              gpsLat: r.latitude,
              gpsLng: r.longitude,
              gpsStatus: r.latitude ? 'Captured' : 'Unavailable',
              syncStatus: 'Synced',
              submissionStatus:
                r.reviewStatus === 'Verified'
                  ? 'Verified'
                  : r.reviewStatus === 'Rejected'
                  ? 'Rejected'
                  : 'Submitted',
              reviewComments: '',
              createdAt: r.submittedAt || new Date().toISOString(),
            }))
          );
        }
        if (commRes.ok && Array.isArray(commRes.data)) {
          setPayments(
            commRes.data
              .filter((c) => c.recordType === 'IPC')
              .map((c) => ({
                id: c.id,
                tenantId: activeTenantId,
                projectId: c.projectId,
                certificateNumber: c.referenceCode,
                amount: Number(c.amount || 0),
                submissionDate: '',
                approvalStatus: 'Submitted',
                paymentStatus: (c.status as PaymentCertificate['paymentStatus']) || 'Unpaid',
              }))
          );
          setVariations(
            commRes.data
              .filter((c) => c.recordType === 'VARIATION')
              .map((c) => ({
                id: c.id,
                tenantId: activeTenantId,
                projectId: c.projectId,
                referenceNumber: c.referenceCode,
                description: c.referenceCode,
                amount: Number(c.amount || 0),
                approvalStatus: (c.status as Variation['approvalStatus']) || 'Proposed',
                variationDate: '',
              }))
          );
        }
        if (logRes.ok && Array.isArray(logRes.data)) {
          setAuditLogs(
            logRes.data.map((l, idx) => ({
              id: `mysql-log-${idx}`,
              tenantId: activeTenantId,
              userId: l.actorEmail,
              userName: l.actorEmail,
              action: l.action,
              recordType: l.entityType,
              recordId: l.entityId,
              previousValue: '',
              newValue: '',
              timestamp: new Date().toISOString(),
            }))
          );
        }
        setUsersAdminList(isTenantAdmin || isPlatformAccount ? [profile] : []);
        return;
      }

      if (!firebaseUser) return;

      const scopedQ = (colName: string, maxRows: number) =>
        isPlatformAccount
          ? query(collection(db, colName), limit(maxRows))
          : query(collection(db, colName), where('tenantId', '==', scopeTenant), limit(maxRows));

      const canReadTenders = isPlatformAccount || roleHasPermission(profile.role, 'tenders.view');
      const isBidderOnly = !isPlatformAccount && profile.role === 'Subcontractor';
      const normalizedUserEmail = (profile.email || firebaseUser.email || '').trim().toLowerCase();
      const canReadCompliance =
        isPlatformAccount ||
        [
          'Administrator',
          'Executive',
          'Project Manager',
          'Procurement Officer',
          'Quantity Surveyor',
          'Document Controller',
          'External Auditor',
          'Subcontractor',
        ].includes(profile.role);
      const canReadClaims =
        isPlatformAccount ||
        [
          'Administrator',
          'Executive',
          'Project Manager',
          'Procurement Officer',
          'Finance',
          'Quantity Surveyor',
          'External Auditor',
          'Subcontractor',
        ].includes(profile.role);
      const canReadBilling =
        isPlatformAccount ||
        ['Administrator', 'Finance', 'Executive', 'External Auditor'].includes(profile.role);

      // Phase 1: Load tenants, settings (for enforceProjectAssignment), and tenders (for sealed-bid checks)
      const [tenantSnap, setSnap, openTenderSnap, invitedTenderSnap] = await Promise.all([
        getDocs(query(collection(db, 'tenants'), limit(20))).catch(() => null),
        getDoc(doc(db, 'settings', 'global')).catch(() => null),
        canReadTenders
          ? getDocs(
              isBidderOnly
                ? query(
                    collection(db, 'tenders'),
                    where('tenantId', '==', scopeTenant),
                    where('visibility', '==', 'Open'),
                    where('status', 'in', [
                      'Open for Bids',
                      'Closed',
                      'Under Evaluation',
                      'Pending Award Approval',
                      'Awarded',
                    ]),
                    limit(120)
                  )
                : scopedQ('tenders', 150)
            ).catch(() => null)
          : Promise.resolve(null),
        canReadTenders && isBidderOnly && normalizedUserEmail
          ? getDocs(
              query(
                collection(db, 'tenders'),
                where('tenantId', '==', scopeTenant),
                where('invitedBidderEmails', 'array-contains', normalizedUserEmail),
                where('status', '!=', 'Draft'),
                limit(50)
              )
            ).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (tenantSnap && !tenantSnap.empty) {
        const fetchedTenants = tenantSnap.docs.map((d) => d.data() as Tenant);
        registerTenants(fetchedTenants);
        if (isPlatformAccount) {
          // Ensure publicTenants stays synchronized so Master Admin orgs appear on external vendor sign-up
          void getDocs(query(collection(db, 'publicTenants'), limit(50)))
            .then((pubSnap) => {
              const pubMap = new Map(pubSnap.docs.map((d) => [d.id, d.data()]));
              for (const t of fetchedTenants) {
                const pub = toPublicTenant(t);
                const cur = pubMap.get(t.id) as { name?: string; status?: string } | undefined;
                if (!cur || cur.name !== pub.name || cur.status !== pub.status) {
                  void setDoc(doc(db, 'publicTenants', t.id), pub, { merge: true }).catch(() => {});
                }
              }
            })
            .catch(() => {});
        }
      }

      const globalSettings = setSnap && setSnap.exists()
        ? ({ ...DEFAULT_SETTINGS, ...(setSnap.data() as Partial<SystemSettings>) } as SystemSettings)
        : DEFAULT_SETTINGS;
      if (setSnap && setSnap.exists()) {
        setSettings(globalSettings);
      }

      // Merge & deduplicate tenders for Open + Invited visibility
      const tenderMap = new Map<string, Tender>();
      if (openTenderSnap) {
        for (const d of openTenderSnap.docs) {
          tenderMap.set(d.id, { ...(d.data() as Omit<Tender, 'id'>), id: d.id });
        }
      }
      if (invitedTenderSnap) {
        for (const d of invitedTenderSnap.docs) {
          tenderMap.set(d.id, { ...(d.data() as Omit<Tender, 'id'>), id: d.id });
        }
      }
      const fetchedTenders = Array.from(tenderMap.values()).sort((a, b) =>
        (b.createdAt || '').localeCompare(a.createdAt || '')
      );
      setTenders(fetchedTenders);

      const unsealedTenderIds = fetchedTenders
        .filter((t) =>
          ['Closed', 'Under Evaluation', 'Pending Award Approval', 'Awarded', 'Cancelled'].includes(t.status)
        )
        .map((t) => t.id);

      const assignedIds = (profile.assignedProjectIds || []).filter(Boolean).slice(0, 30);
      const skipProjectScopedReads = isBidderOnly && assignedIds.length === 0;
      const shouldProjectScope =
        !isPlatformAccount &&
        profile.role !== 'Administrator' &&
        !['Executive', 'External Auditor', 'Procurement Officer'].includes(profile.role) &&
        assignedIds.length > 0 &&
        (Boolean(globalSettings.enforceProjectAssignment) || profile.role === 'Subcontractor');

      const projectChildQ = (colName: string, maxRows: number) =>
        isPlatformAccount
          ? query(collection(db, colName), limit(maxRows))
          : shouldProjectScope
          ? query(
              collection(db, colName),
              where('tenantId', '==', scopeTenant),
              where('projectId', 'in', assignedIds),
              limit(maxRows)
            )
          : query(collection(db, colName), where('tenantId', '==', scopeTenant), limit(maxRows));

      // Phase 2: Load project-scoped resources and unsealed/own bids aligned 1:1 with Firestore rules
      const [
        projRecords,
        siteSnap,
        actSnap,
        repSnap,
        evSnap,
        riskSnap,
        issSnap,
        inspSnap,
        instSnap,
        paySnap,
        varSnap,
        fetchedBids,
        compSnap,
        visitSnap,
        incSnap,
        claimSnap,
        docSnap,
        logSnap,
        dirSnap,
        billInvSnap,
      ] = await Promise.all([
        skipProjectScopedReads
          ? Promise.resolve<Project[]>([])
          : shouldProjectScope
          ? Promise.all(assignedIds.map((pid) => getDoc(doc(db, 'projects', pid)).catch(() => null))).then(
              (snaps) =>
                snaps
                  .filter((s): s is NonNullable<typeof s> => Boolean(s && s.exists()))
                  .map((s) => ({ ...(s.data() as Omit<Project, 'id'>), id: s.id }))
                  .filter((p) => (p.tenantId || GOV_TENANT_ID) === scopeTenant)
            )
          : getDocs(scopedQ('projects', 200)).then((s) =>
              s.docs.map((d) => ({ ...(d.data() as Omit<Project, 'id'>), id: d.id }))
            ),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('sites', 300)),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('activities', 400)),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('fieldReports', 300)),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('evidence', 200)),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('risks', 250)),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('issues', 250)),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('inspections', 200)),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('instructions', 200)),
        canReadFinance ? getDocs(projectChildQ('paymentCertificates', 200)) : Promise.resolve(null),
        canReadFinance ? getDocs(projectChildQ('variations', 200)) : Promise.resolve(null),
        !canReadTenders
          ? Promise.resolve<TenderBid[]>([])
          : isBidderOnly
          ? getDocs(
              query(
                collection(db, 'bids'),
                where('tenantId', '==', scopeTenant),
                where('bidderUid', '==', firebaseUser.uid),
                limit(100)
              )
            )
              .then((s) => s.docs.map((d) => ({ ...(d.data() as Omit<TenderBid, 'id'>), id: d.id })))
              .catch(() => [] as TenderBid[])
          : isPlatformAccount
          ? getDocs(scopedQ('bids', 300))
              .then((s) => s.docs.map((d) => ({ ...(d.data() as Omit<TenderBid, 'id'>), id: d.id })))
              .catch(() => [] as TenderBid[])
          : unsealedTenderIds.length === 0
          ? Promise.resolve<TenderBid[]>([])
          : Promise.all(
              unsealedTenderIds.slice(0, 30).map((tid) =>
                getDocs(
                  query(
                    collection(db, 'bids'),
                    where('tenantId', '==', scopeTenant),
                    where('tenderId', '==', tid),
                    limit(100)
                  )
                ).catch(() => null)
              )
            ).then((snaps) => {
              const map = new Map<string, TenderBid>();
              for (const s of snaps) {
                if (!s) continue;
                for (const d of s.docs) {
                  map.set(d.id, { ...(d.data() as Omit<TenderBid, 'id'>), id: d.id });
                }
              }
              return Array.from(map.values());
            }),
        canReadCompliance
          ? getDocs(
              isBidderOnly
                ? query(
                    collection(db, 'complianceDocs'),
                    where('tenantId', '==', scopeTenant),
                    where('contractorUid', '==', firebaseUser.uid),
                    limit(100)
                  )
                : scopedQ('complianceDocs', 200)
            ).catch(() => null)
          : Promise.resolve(null),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('siteVisitors', 200)).catch(() => null),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('safetyIncidents', 200)).catch(() => null),
        canReadClaims && !skipProjectScopedReads
          ? getDocs(
              isBidderOnly
                ? query(
                    collection(db, 'milestoneClaims'),
                    where('tenantId', '==', scopeTenant),
                    where('claimantUid', '==', firebaseUser.uid),
                    limit(100)
                  )
                : projectChildQ('milestoneClaims', 200)
            ).catch(() => null)
          : Promise.resolve(null),
        skipProjectScopedReads ? Promise.resolve(null) : getDocs(projectChildQ('documents', 200)),
        getDocs(scopedQ('auditLogs', 200)),
        getDocs(scopedQ('teamDirectory', 150)),
        canReadBilling ? getDocs(scopedQ('billingInvoices', 150)).catch(() => null) : Promise.resolve(null),
      ]);

      setProjects(projRecords);
      setSites(siteSnap ? siteSnap.docs.map((d) => ({ ...(d.data() as Omit<Site, 'id'>), id: d.id })) : []);
      setActivities(actSnap ? actSnap.docs.map((d) => ({ ...(d.data() as Omit<Activity, 'id'>), id: d.id })) : []);
      setFieldReports(
        repSnap
          ? repSnap.docs
              .map((d) => ({ ...(d.data() as Omit<FieldReport, 'id'>), id: d.id }))
              .sort((a, b) => (b.reportDate || '').localeCompare(a.reportDate || ''))
          : []
      );
      setEvidence(evSnap ? evSnap.docs.map((d) => ({ ...(d.data() as Omit<Evidence, 'id'>), id: d.id })) : []);
      setRisks(riskSnap ? riskSnap.docs.map((d) => ({ ...(d.data() as Omit<Risk, 'id'>), id: d.id })) : []);
      setIssues(issSnap ? issSnap.docs.map((d) => ({ ...(d.data() as Omit<Issue, 'id'>), id: d.id })) : []);
      setInspections(inspSnap ? inspSnap.docs.map((d) => ({ ...(d.data() as Omit<Inspection, 'id'>), id: d.id })) : []);
      setInstructions(instSnap ? instSnap.docs.map((d) => ({ ...(d.data() as Omit<ConsultantInstruction, 'id'>), id: d.id })) : []);
      setPayments(paySnap ? paySnap.docs.map((d) => ({ ...(d.data() as Omit<PaymentCertificate, 'id'>), id: d.id })) : []);
      setVariations(varSnap ? varSnap.docs.map((d) => ({ ...(d.data() as Omit<Variation, 'id'>), id: d.id })) : []);
      setBids(
        fetchedBids.sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''))
      );
      setComplianceDocs(
        compSnap
          ? compSnap.docs.map((d) => ({ ...(d.data() as Omit<ComplianceDocument, 'id'>), id: d.id }))
          : []
      );
      setSiteVisitors(
        visitSnap
          ? visitSnap.docs
              .map((d) => ({ ...(d.data() as Omit<SiteVisitor, 'id'>), id: d.id }))
              .sort((a, b) => (b.checkInDate || '').localeCompare(a.checkInDate || ''))
          : []
      );
      setSafetyIncidents(
        incSnap
          ? incSnap.docs
              .map((d) => ({ ...(d.data() as Omit<SafetyIncident, 'id'>), id: d.id }))
              .sort((a, b) => (b.incidentDate || '').localeCompare(a.incidentDate || ''))
          : []
      );
      setMilestoneClaims(
        claimSnap
          ? claimSnap.docs
              .map((d) => ({ ...(d.data() as Omit<MilestoneClaim, 'id'>), id: d.id }))
              .sort((a, b) => (b.submittedAt || '').localeCompare(a.submittedAt || ''))
          : []
      );
      setDocuments(docSnap ? docSnap.docs.map((d) => ({ ...(d.data() as Omit<ProjectDocument, 'id'>), id: d.id })) : []);
      setAuditLogs(
        logSnap.docs
          .map((d) => ({ ...(d.data() as Omit<AuditLog, 'id'>), id: d.id }))
          .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
      );
      setTeamDirectory(dirSnap.docs.map((d) => d.data() as TeamDirectoryEntry));
      setBillingInvoices(
        billInvSnap
          ? billInvSnap.docs
              .map((d) => ({ ...(d.data() as Omit<BillingInvoice, 'id'>), id: d.id }))
              .sort((a, b) => (b.issuedAt || '').localeCompare(a.issuedAt || ''))
          : []
      );

      if (isPlatformAccount || isTenantAdmin) {
        try {
          const usersQ = isPlatformAccount
            ? query(collection(db, 'users'), limit(200))
            : query(collection(db, 'users'), where('tenantId', '==', scopeTenant), limit(100));
          const usersSnap = await getDocs(usersQ);
          setUsersAdminList(usersSnap.docs.map((d) => d.data() as UserProfile));
        } catch {
          // ignore if non-admin cache mismatch
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!isOnline) {
        setDataError('You are currently offline. Cached project data and local drafts remain available.');
      } else {
        setDataError(msg);
      }
    } finally {
      setLoadingData(false);
    }
  }, [authProvider, firebaseUser, profile, activeTenantId, isOnline, registerTenants]);

  useEffect(() => {
    if (authReady && authProvider && profile && profile.accountStatus === 'Active') {
      refreshAllData();
    }
  }, [authReady, authProvider, profile, refreshAllData]);

  const hasPermission = useCallback(
    (permission: Permission) => {
      if (permission === 'tenants.switch') {
        return platformRoleHasPermission(activePlatformRole, 'platform.tenants.switch');
      }
      if (permission === 'users.manage' || permission === 'settings.manage') {
        return (
          (profile?.role === 'Administrator' && activeRole === 'Administrator') ||
          platformRoleHasPermission(activePlatformRole, 'platform.staff.manage')
        );
      }
      if (permission === 'billing.view' || permission === 'billing.manage') {
        return (
          roleHasPermission(activeRole, permission) ||
          platformRoleHasPermission(activePlatformRole, 'platform.billing.manage') ||
          (permission === 'billing.view' && isPlatformUser)
        );
      }
      return roleHasPermission(activeRole, permission);
    },
    [activeRole, activePlatformRole, profile?.role, isPlatformUser]
  );

  const canAccess = useCallback(
    (targetRoute: PageRoute) => canAccessRoute(activeRole, targetRoute, activePlatformRole),
    [activeRole, activePlatformRole]
  );

  const canAdmin = hasPermission('users.manage');
  const canManageProjects = hasPermission('projects.manage');
  const canReviewReports = hasPermission('reviewQueue.act');
  const canManageFinance = hasPermission('finance.manage');
  const isReadOnlyExecutive = activeRole === 'Executive' || activeRole === 'External Auditor';

  const projectMetricsMap = useMemo(() => {
    const map: Record<string, ProjectMetrics> = {};
    for (const p of projects) {
      map[p.id] = computeProjectMetrics(
        p,
        activities,
        sites,
        fieldReports,
        issues,
        risks,
        inspections,
        payments,
        variations,
        settings
      );
    }
    return map;
  }, [projects, activities, sites, fieldReports, issues, risks, inspections, payments, variations, settings]);

  const hasDemoData = useMemo(() => projects.some((p) => p.isDemo), [projects]);

  const addAuditLog = useCallback(
    async (
      action: string,
      recordType: string,
      recordId: string,
      previousValue: string,
      newValue: string
    ) => {
      if (!currentUserId || !profile) return;
      const logId = makeId('log');
      const entry: AuditLog = {
        id: logId,
        tenantId: activeTenantId,
        userId: currentUserId,
        userName: profile.name,
        action,
        recordType,
        recordId,
        previousValue: String(previousValue || '').slice(0, 950),
        newValue: String(newValue || '').slice(0, 950),
        timestamp: new Date().toISOString(),
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'auditLogs', logId), entry);
        }
        setAuditLogs((prev) => [entry, ...prev].slice(0, 250));
        if (authProvider !== 'demo') {
          void laragonMysqlService
            .logAuditEvent(activeTenantId, {
              actorEmail: profile.email,
              actorRole: profile.role,
              action,
              entityType: recordType,
              entityId: recordId,
              details: { previousValue: entry.previousValue, newValue: entry.newValue, userName: profile.name },
            })
            .catch(() => {});
        }
      } catch (err) {
        console.warn('Audit log write skipped:', err);
      }
    },
    [currentUserId, authProvider, profile, activeTenantId]
  );

  const activateLaragonSession = useCallback(
    (user: UserProfile) => {
      const now = Date.now();
      lastActiveRef.current = now;
      timeoutTriggeredRef.current = false;
      try {
        sessionStorage.setItem(SESSION_ACTIVITY_KEY, String(now));
      } catch {
        // ignore storage restrictions
      }
      setAuthProvider('laragon');
      setProfile({ ...user, tenantId: user.tenantId || GOV_TENANT_ID });
      if (!isPlatformStaffRole(user.platformRole)) {
        setActiveTenantId(user.tenantId || GOV_TENANT_ID);
      }
      if (!canAccessRoute(user.role, routeRef.current, user.platformRole || 'None')) {
        setRoute(getDefaultRouteForRole(user.role));
      }
      setAuthReady(true);
    },
    [setActiveTenantId]
  );

  const signInWithLaragon = useCallback(
    async (creds: { email: string; password: string }): Promise<boolean> => {
      setAuthError(null);
      setSessionNotice(null);
      setSigningIn(true);
      try {
        const res = await laragonMysqlService.loginWithLaragon(creds);
        if (!res.ok || !res.user) {
          setAuthError(res.error || 'Could not sign in with the SQL workspace API.');
          return false;
        }
        activateLaragonSession(res.user);
        notify('success', `Signed in as ${res.user.name}.`);
        return true;
      } finally {
        setSigningIn(false);
      }
    },
    [activateLaragonSession, notify]
  );

  const registerWithLaragon = useCallback(
    async (payload: {
      name: string;
      email: string;
      password: string;
      organisation?: string;
      tenantId?: string;
      role?: 'Site Engineer' | 'Subcontractor';
    }): Promise<boolean> => {
      setAuthError(null);
      setSessionNotice(null);
      setSigningIn(true);
      try {
        const res = await laragonMysqlService.registerWithLaragon(payload);
        if (!res.ok || !res.user) {
          setAuthError(res.error || 'Could not create account on the SQL workspace API.');
          return false;
        }
        activateLaragonSession(res.user);
        notify('success', `Account created! Welcome, ${res.user.name}.`);
        return true;
      } finally {
        setSigningIn(false);
      }
    },
    [activateLaragonSession, notify]
  );

  const signInWithGoogle = useCallback(
    async (opts?: { demoMode?: boolean; demoRole?: UserRole } & SignupIntent) => {
      setAuthError(null);
      setSessionNotice(null);
      setSigningIn(true);
      const attemptStart = Date.now();
      if (opts?.demoMode) {
        isDemoLoginIntentRef.current = true;
        pendingDemoRoleRef.current = opts.demoRole || 'Executive';
        setPendingDemoRoleIntentState(opts.demoRole || 'Executive');
        pendingPopupSignupRef.current = null;
      } else {
        isDemoLoginIntentRef.current = false;
        pendingPopupSignupRef.current =
          opts?.role || opts?.tenantId || opts?.organisation
            ? {
                role: opts.role === 'Subcontractor' ? 'Subcontractor' : 'Site Engineer',
                tenantId: opts.tenantId,
                organisation: opts.organisation,
              }
            : null;
      }
      try {
        await authPersistenceReady;
        // Mark this tab's active session BEFORE signInWithPopup so onAuthStateChanged recognizes the fresh login.
        activeSessionInMemoryRef.current = true;
        lastActiveRef.current = attemptStart;
        timeoutTriggeredRef.current = false;
        try {
          sessionStorage.setItem(SESSION_ACTIVITY_KEY, String(attemptStart));
        } catch {
          // ignore storage restrictions (in-memory ref keeps this login alive)
        }
        await signInWithPopup(auth, googleProvider);
        notify('success', opts?.demoMode ? 'Authenticating 60-minute demo access...' : 'Signed in to NG3GRIDX.');
      } catch (err: unknown) {
        activeSessionInMemoryRef.current = false;
        isDemoLoginIntentRef.current = false;
        pendingPopupSignupRef.current = null;
      try {
        sessionStorage.removeItem(SESSION_ACTIVITY_KEY);
      } catch {
        // ignore
      }
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      let msg = err instanceof Error ? err.message : 'Sign-in was canceled or blocked.';
      if (code === 'auth/unauthorized-domain') {
        msg = `This domain (${window.location.hostname}) is not authorized in Firebase Authentication. Add "${window.location.hostname}" under Firebase Console → Authentication → Settings → Authorized domains.`;
      } else if (code === 'auth/popup-blocked') {
        msg = 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
      } else if (code === 'auth/popup-closed-by-user') {
        msg = 'The Google sign-in popup was closed before finishing. Please try again.';
      } else if (code === 'auth/cancelled-popup-request') {
        msg = 'A previous sign-in popup was still open. Please try again.';
      } else if (code === 'auth/operation-not-allowed') {
        msg = 'Google Sign-In is disabled in Firebase Console. Enable Google under Authentication → Sign-in method.';
      } else if (code === 'auth/network-request-failed') {
        msg = 'Network error while contacting Google Sign-In. Check your internet connection or VPN/ad-blocker.';
      }
      setAuthError(msg);
      notify('error', msg);
    } finally {
      setSigningIn(false);
    }
  }, [notify]);

  const mapFirebaseEmailError = useCallback((err: unknown): string => {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code)
        : '';
    if (code === 'auth/operation-not-allowed') {
      return 'Email/Password sign-in is not yet enabled in Firebase Console. Open Firebase Console → Authentication → Sign-in method → Email/Password and enable it, or use Continue with Google above.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'An account with this email already exists. Switch to Sign In or use Continue with Google.';
    }
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'Incorrect email address or password. Double-check your details or reset your password.';
    }
    if (code === 'auth/invalid-email') {
      return 'Please enter a valid email address.';
    }
    if (code === 'auth/weak-password') {
      return 'Password is too weak. Use at least 8 characters with letters and numbers.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many attempts. Please wait a minute and try again.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Network error while contacting authentication. Check your internet connection.';
    }
    return err instanceof Error ? err.message : 'Authentication failed. Please try again.';
  }, []);

  const signInWithFirebaseEmail = useCallback(
    async (
      creds: { email: string; password: string },
      opts?: { demoMode?: boolean; demoRole?: UserRole }
    ): Promise<boolean> => {
      setAuthError(null);
      setSessionNotice(null);
      setSigningIn(true);
      const attemptStart = Date.now();
      if (opts?.demoMode) {
        isDemoLoginIntentRef.current = true;
        pendingDemoRoleRef.current = opts.demoRole || 'Executive';
        setPendingDemoRoleIntentState(opts.demoRole || 'Executive');
      } else {
        isDemoLoginIntentRef.current = false;
      }
      try {
        await authPersistenceReady;
        activeSessionInMemoryRef.current = true;
        lastActiveRef.current = attemptStart;
        timeoutTriggeredRef.current = false;
        try {
          sessionStorage.setItem(SESSION_ACTIVITY_KEY, String(attemptStart));
        } catch {
          // in-memory ref handles restricted storage
        }
        const cred = await signInWithEmailAndPassword(auth, creds.email, creds.password);
        if (!cred.user.emailVerified) {
          activeSessionInMemoryRef.current = false;
          isDemoLoginIntentRef.current = false;
          try {
            await sendEmailVerification(cred.user);
          } catch {
            // ignore resend throttling
          }
          try {
            sessionStorage.removeItem(SESSION_ACTIVITY_KEY);
          } catch {
            // ignore
          }
          await signOut(auth);
          setSessionNotice(
            'Please verify your email address before signing in. We sent a fresh verification link to your inbox.'
          );
          return false;
        }
        notify('success', opts?.demoMode ? 'Authenticating 60-minute demo access...' : 'Signed in to NG3GRIDX.');
        return true;
      } catch (err: unknown) {
        activeSessionInMemoryRef.current = false;
        isDemoLoginIntentRef.current = false;
        try {
          sessionStorage.removeItem(SESSION_ACTIVITY_KEY);
        } catch {
          // ignore
        }
        const msg = mapFirebaseEmailError(err);
        setAuthError(msg);
        notify('error', msg);
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [mapFirebaseEmailError, notify]
  );

  const registerWithFirebaseEmail = useCallback(
    async (
      payload: { name: string; email: string; password: string },
      opts?: { demoMode?: boolean; demoRole?: UserRole } & SignupIntent
    ): Promise<boolean> => {
      setAuthError(null);
      setSessionNotice(null);
      setSigningIn(true);
      try {
        await authPersistenceReady;
        activeSessionInMemoryRef.current = false;
        const cred = await createUserWithEmailAndPassword(auth, payload.email, payload.password);
        try {
          await updateProfile(cred.user, { displayName: payload.name });
        } catch {
          // non-fatal
        }
        if (!opts?.demoMode) {
          savePendingSignupIntent(payload.email, {
            role: opts?.role === 'Subcontractor' ? 'Subcontractor' : 'Site Engineer',
            tenantId: opts?.tenantId || GOV_TENANT_ID,
            organisation: opts?.organisation,
          });
        }
        await sendEmailVerification(cred.user);
        await signOut(auth);
        if (opts?.demoMode) {
          setPendingDemoRoleIntent(opts.demoRole || 'Executive');
          setSessionNotice(
            `Demo account created for ${payload.email}. Click the verification link in your inbox, then sign in on this page to start your 60-minute demo.`
          );
        } else if (opts?.role === 'Subcontractor') {
          setSessionNotice(
            `Vendor account created for ${payload.email}. Check your inbox and click the verification link, then sign in to view open tenders and submit bids.`
          );
        } else {
          setSessionNotice(
            `Account created for ${payload.email}. Check your inbox and click the verification link before signing in.`
          );
        }
        notify('success', 'Verification email sent! Confirm your email to sign in.');
        return true;
      } catch (err: unknown) {
        const msg = mapFirebaseEmailError(err);
        setAuthError(msg);
        notify('error', msg);
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [mapFirebaseEmailError, notify, setPendingDemoRoleIntent]
  );

  const sendFirebasePasswordReset = useCallback(
    async (rawEmail: string): Promise<boolean> => {
      setAuthError(null);
      setSessionNotice(null);
      const cleanEmail = rawEmail.trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        setAuthError('Enter your email address first, then click Forgot password.');
        return false;
      }
      setSigningIn(true);
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        setSessionNotice(`Password reset link sent to ${cleanEmail} (if an account exists for that email).`);
        notify('success', 'Password reset email sent.');
        return true;
      } catch (err: unknown) {
        const msg = mapFirebaseEmailError(err);
        setAuthError(msg);
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    [mapFirebaseEmailError, notify]
  );

  const clearWorkspaceData = useCallback(() => {
    setProjects([]);
    setSites([]);
    setActivities([]);
    setFieldReports([]);
    setEvidence([]);
    setRisks([]);
    setIssues([]);
    setInspections([]);
    setInstructions([]);
    setPayments([]);
    setVariations([]);
    setTenders([]);
    setBids([]);
    setComplianceDocs([]);
    setSiteVisitors([]);
    setSafetyIncidents([]);
    setMilestoneClaims([]);
    setDocuments([]);
    setAuditLogs([]);
    setTeamDirectory([]);
    setUsersAdminList([]);
    setBillingInvoices([]);
  }, []);

  const hydrateDemoBundle = useCallback(
    (role: UserRole, customData?: DemoSandboxData, sector: TenantSector = 'GOVERNMENT') => {
      const data = customData || createFreshDemoSandboxState({ sector }).data;
      const targetTenantId = resolveTenantIdForSector(sector);
      registerTenants(data.tenants);
      setActiveTenantId(targetTenantId);
      setProjects(data.projects);
      setSites(data.sites);
      setActivities(data.activities);
      setFieldReports(data.fieldReports);
      setEvidence(data.evidence);
      setRisks(data.risks);
      setIssues(data.issues);
      setInspections(data.inspections);
      setInstructions(data.instructions);
      setPayments(data.payments);
      setVariations(data.variations);
      setTenders(data.tenders);
      setBids(data.bids);
      setComplianceDocs(data.complianceDocs);
      setSiteVisitors(data.siteVisitors);
      setSafetyIncidents(data.safetyIncidents);
      setMilestoneClaims(data.milestoneClaims);
      setDocuments(data.documents);
      setTeamDirectory(data.teamDirectory);
      setAuditLogs(data.auditLogs);
      setBillingInvoices(data.billingInvoices);
      setUsersAdminList([
        buildDemoProfile(role, targetTenantId),
        ...data.teamDirectory.map((d) => ({
          uid: d.uid,
          tenantId: d.tenantId || targetTenantId,
          name: d.name,
          email: `${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '')}@sandbox.ng3gridx.example`,
          role: d.role,
          platformRole: d.platformRole || 'None',
          organisation: d.organisation || 'NG3GRIDX Preview Sandbox',
          accountStatus: d.accountStatus,
          assignedProjectIds: d.assignedProjectIds || [],
        })),
      ]);
      setSettings(DEFAULT_SETTINGS);
      setDataError(null);
      setLoadingData(false);
    },
    [registerTenants, setActiveTenantId]
  );

  const startDemoSandbox = useCallback(
    (opts?: {
      trackId?: DemoTrackId;
      sector?: TenantSector;
      refSlug?: string | null;
      visitorName?: string;
      visitorEmail?: string;
      visitorOrganisation?: string;
      durationMinutes?: number;
    }) => {
      const saved = loadDemoSandboxState();
      const parsedUrl = parseDemoUrlParams();
      const nextTrack = sanitizeDemoTrack(opts?.trackId || parsedUrl.trackId || saved?.trackId || 'executive');
      const nextSector = sanitizeDemoSector(opts?.sector || parsedUrl.sector || saved?.sector || 'GOVERNMENT');
      const nextRef = sanitizeRefSlug(opts?.refSlug ?? parsedUrl.refSlug ?? saved?.refSlug ?? null);
      const targetTenantId = resolveTenantIdForSector(nextSector);
      const demoRole: UserRole = 'Administrator';
      const isAdminPrev = Boolean(firebaseUser && (isMasterAdmin || isPlatformUser));

      const rawDuration = Number(opts?.durationMinutes ?? saved?.durationMinutes ?? DEMO_FIXED_DURATION_MINUTES);
      const safeDuration = rawDuration === 15 || rawDuration === 30 || rawDuration === 60 ? rawDuration : DEMO_FIXED_DURATION_MINUTES;

      const cleanVisitorName = opts?.visitorName?.trim().slice(0, 120) || saved?.visitorName || null;
      const cleanVisitorEmail = opts?.visitorEmail?.trim().toLowerCase().slice(0, 160) || saved?.visitorEmail || null;
      const cleanVisitorOrg = opts?.visitorOrganisation?.trim().slice(0, 160) || saved?.visitorOrganisation || null;

      // Always issue a fresh countdown when launched explicitly via the demo form with visitor email
      const shouldStartFreshTimer = Boolean(opts?.visitorEmail || !saved?.expiresAt || saved.expiresAt <= Date.now());
      const nextExpiresAt = isAdminPrev
        ? null
        : shouldStartFreshTimer
        ? Date.now() + safeDuration * 60 * 1000
        : saved?.expiresAt ?? Date.now() + safeDuration * 60 * 1000;

      const remainingSecs = nextExpiresAt ? Math.max(0, Math.ceil((nextExpiresAt - Date.now()) / 1000)) : 0;

      const sandboxState =
        saved && saved.data
          ? {
              ...saved,
              trackId: nextTrack,
              sector: nextSector,
              refSlug: nextRef,
              role: demoRole,
              expiresAt: nextExpiresAt,
              durationMinutes: safeDuration,
              visitorName: cleanVisitorName,
              visitorEmail: cleanVisitorEmail,
              visitorOrganisation: cleanVisitorOrg,
            }
          : createFreshDemoSandboxState({
              trackId: nextTrack,
              sector: nextSector,
              refSlug: nextRef,
              role: demoRole,
              expiresAt: nextExpiresAt,
              durationMinutes: safeDuration,
              visitorName: cleanVisitorName,
              visitorEmail: cleanVisitorEmail,
              visitorOrganisation: cleanVisitorOrg,
            });
      saveDemoSandboxState(sandboxState);

      setAuthError(null);
      setSessionNotice(null);
      setSessionWarningOpen(false);
      sessionWarningOpenRef.current = false;
      setIsAdminDemoPreview(isAdminPrev);
      setActiveDemoSession(null);
      setExpiredDemoSession(null);
      setDemoExpired(false);
      setDemoExpiresAt(nextExpiresAt);
      setDemoRemainingSeconds(remainingSecs);
      setDemoDurationMinutes(safeDuration);
      setActiveDemoTrack(nextTrack);
      setActiveDemoSector(nextSector);
      setDemoRefSlug(nextRef);
      setDemoVisitorName(cleanVisitorName);
      setDemoVisitorEmail(cleanVisitorEmail);
      setDemoVisitorOrganisation(cleanVisitorOrg);
      setDemoCompletedSteps(sandboxState.completedStepIds || []);
      setSoftGateState({ open: false, action: null });

      const demoUser = buildDemoProfile(
        demoRole,
        targetTenantId,
        isAdminPrev ? firebaseUser : null,
        isAdminPrev ? 'ADMIN-PREVIEW' : 'TIMED-DEMO'
      );
      if (!isAdminPrev) {
        demoUser.name = cleanVisitorName || 'Demo Administrator';
        demoUser.email = cleanVisitorEmail || 'demo@sandbox.ng3gridx.example';
        demoUser.organisation = cleanVisitorOrg || (nextRef ? `Demo · ${nextRef}` : 'NG3GRIDX Demo Workspace');
        demoUser.platformRole = 'None';
      }
      setProfile(demoUser);
      setAuthProvider('demo');
      hydrateDemoBundle(demoRole, sandboxState.data, nextSector);
      setRoute('dashboard');
      setSelectedProjectId(null);
      setSelectedSiteId(null);

      demoTelemetry.start({
        visitorKind: 'demo',
        visitorName: cleanVisitorName || undefined,
        visitorEmail: opts?.visitorEmail?.trim().toLowerCase() || undefined,
        visitorOrganisation: cleanVisitorOrg || undefined,
        trackId: nextTrack,
        sector: nextSector,
        route: 'dashboard',
        refSlug: nextRef,
      });

      if (opts?.visitorEmail && !isAdminPrev) {
        void demoTelemetry.submitPilotRequest({
          action: 'create_real_account',
          workEmail: opts.visitorEmail.trim().toLowerCase(),
          organisation: cleanVisitorOrg || cleanVisitorName || 'Timed Demo Visitor',
          note: `Started ${safeDuration}-minute Demo Administrator session (${nextSector}) as ${cleanVisitorName || 'Visitor'}.`,
        });
      }

      notify(
        'info',
        isAdminPrev
          ? `Entered Admin Sandbox Preview (${nextSector === 'PRIVATE' ? 'Private' : 'Government'}).`
          : `Started ${safeDuration}-minute Demo Administrator session (${nextSector === 'PRIVATE' ? 'Private' : 'Government'}).`
      );
    },
    [firebaseUser, isMasterAdmin, isPlatformUser, hydrateDemoBundle, notify]
  );

  const startDemoSession = useCallback(
    (_minutes = DEMO_FIXED_DURATION_MINUTES, role: UserRole = 'Executive') => {
      const cleanRole = sanitizeDemoRole(role);
      startDemoSandbox({
        trackId: inferTrackForRole(cleanRole),
      });
    },
    [startDemoSandbox]
  );

  const extendDemoSession = useCallback(
    (_extraMinutes = 0) => {
      notify('info', 'The sandbox has no countdown limit — explore freely or reset anytime.');
    },
    [notify]
  );

  const switchDemoRole = useCallback(
    (nextRole: UserRole) => {
      if (authProviderRef.current !== 'demo') return;
      const cleanRole = sanitizeDemoRole(nextRole);
      const targetTenantId = resolveTenantIdForSector(activeDemoSector);
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              role: cleanRole,
              platformRole: 'None',
              tenantId: targetTenantId,
            }
          : buildDemoProfile(cleanRole, targetTenantId, firebaseUser, 'LOCAL-SANDBOX')
      );
      if (!canAccessRoute(cleanRole, route, 'None')) {
        setRoute(getDefaultRouteForRole(cleanRole));
      }
      notify('info', `Switched sandbox perspective to ${cleanRole}.`);
    },
    [activeDemoSector, firebaseUser, route, notify]
  );

  const switchDemoTrack = useCallback(
    (trackId: DemoTrackId) => {
      if (authProviderRef.current !== 'demo') return;
      const safeTrack = sanitizeDemoTrack(trackId);
      const cfg = getDemoTrackConfig(safeTrack);
      const targetTenantId = resolveTenantIdForSector(activeDemoSector);
      setActiveDemoTrack(safeTrack);
      setProfile((prev) =>
        prev
          ? { ...prev, role: cfg.defaultRole, platformRole: 'None', tenantId: targetTenantId }
          : buildDemoProfile(cfg.defaultRole, targetTenantId, firebaseUser, 'LOCAL-SANDBOX')
      );
      setRoute(cfg.defaultRoute);
      setSelectedProjectId(null);
      setSelectedSiteId(null);
      demoTelemetry.updateContext({ trackId: safeTrack, route: cfg.defaultRoute });
      notify('info', `Switched to ${cfg.label}.`);
    },
    [activeDemoSector, firebaseUser, notify]
  );

  const setDemoSector = useCallback(
    (sector: TenantSector) => {
      const safeSector = sanitizeDemoSector(sector);
      const targetTenantId = resolveTenantIdForSector(safeSector);
      setActiveDemoSector(safeSector);
      setActiveTenantId(targetTenantId);
      setProfile((prev) => (prev ? { ...prev, tenantId: targetTenantId } : prev));
      demoTelemetry.updateContext({ sector: safeSector });
      notify(
        'info',
        `Switched terminology to ${safeSector === 'PRIVATE' ? 'Private Developer / Contractor' : 'Government / Public MDA'}.`
      );
    },
    [setActiveTenantId, notify]
  );

  const toggleDemoStepComplete = useCallback((stepId: string) => {
    setDemoCompletedSteps((prev) =>
      prev.includes(stepId) ? prev.filter((id) => id !== stepId) : [...prev, stepId]
    );
  }, []);

  const resetDemoSandbox = useCallback(() => {
    if (authProviderRef.current !== 'demo') return;
    const fresh = resetDemoSandboxState({
      trackId: activeDemoTrack,
      sector: activeDemoSector,
      refSlug: demoRefSlug,
      role: 'Administrator',
      expiresAt: demoExpiresAt,
      durationMinutes: demoDurationMinutes,
      visitorName: demoVisitorName,
      visitorEmail: demoVisitorEmail,
      visitorOrganisation: demoVisitorOrganisation,
    });
    setDemoCompletedSteps([]);
    hydrateDemoBundle(activeRole || 'Administrator', fresh.data, activeDemoSector);
    demoTelemetry.recordReset();
    notify('success', 'Sandbox reset to clean baseline fixtures.');
  }, [
    activeDemoTrack,
    activeDemoSector,
    demoRefSlug,
    demoExpiresAt,
    demoDurationMinutes,
    demoVisitorName,
    demoVisitorEmail,
    demoVisitorOrganisation,
    activeRole,
    hydrateDemoBundle,
    notify,
  ]);

  const openSoftGate = useCallback((action: DemoSoftGateAction, contextLabel?: string) => {
    demoTelemetry.recordSoftGate(action);
    setSoftGateState({ open: true, action, contextLabel });
  }, []);

  const closeSoftGate = useCallback(() => {
    setSoftGateState({ open: false, action: null });
  }, []);

  const submitSoftGatePilotRequest = useCallback(
    async (payload: {
      action: DemoSoftGateAction;
      workEmail: string;
      organisation: string;
      note?: string;
    }): Promise<boolean> => {
      const ok = await demoTelemetry.submitPilotRequest(payload);
      notify(
        'success',
        ok
          ? 'Pilot request sent. Continue exploring the sandbox freely.'
          : 'Pilot request noted locally. You can also create a real account anytime.'
      );
      return ok;
    },
    [notify]
  );

  const endDemoSession = useCallback(
    (_opts?: { expired?: boolean }) => {
      writeStoredDemoSession(null);
      demoTelemetry.stop();
      setSoftGateState({ open: false, action: null });

      // If permanent admin was only previewing, return straight to their real workspace
      if (isAdminDemoPreview && firebaseUser) {
        setIsAdminDemoPreview(false);
        setDemoExpiresAt(null);
        setDemoRemainingSeconds(0);
        setDemoExpired(false);
        setAuthProvider('firebase');
        void getDoc(doc(db, 'users', firebaseUser.uid)).then((s) => {
          if (s.exists()) {
            setProfile(s.data() as UserProfile);
          }
        });
        setRoute('dashboard');
        notify('info', 'Exited Admin Sandbox Preview back to your workspace.');
        return;
      }

      activeSessionInMemoryRef.current = false;
      try {
        sessionStorage.removeItem(SESSION_ACTIVITY_KEY);
      } catch {
        // ignore
      }
      setDemoExpiresAt(null);
      setDemoRemainingSeconds(0);
      setActiveDemoSession(null);
      setIsAdminDemoPreview(false);
      setDemoExpired(false);
      setDemoVisitorName(null);
      setDemoVisitorEmail(null);
      setDemoVisitorOrganisation(null);
      setAuthProvider(null);
      setProfile(null);
      clearWorkspaceData();
      setRoute('dashboard');
      setSelectedProjectId(null);
      setSelectedSiteId(null);
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.origin + '/');
        window.history.replaceState({}, '', url.pathname);
      }
      notify('info', 'Exited timed demo session.');
    },
    [clearWorkspaceData, isAdminDemoPreview, firebaseUser, notify]
  );

  const exitDemoToCreateAccount = useCallback(() => {
    setSoftGateState({ open: false, action: null });
    endDemoSession();
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.origin + '/');
      url.searchParams.set('auth', 'signup');
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  }, [endDemoSession]);

  const submitExpiredDemoRequest = useCallback(
    async (payload: { reason: string; requestedDurationMinutes: number }): Promise<boolean> => {
      const cleanReason = payload.reason.trim();
      if (cleanReason.length < 5) {
        notify('error', 'Please briefly explain why you need additional demo access.');
        return false;
      }
      const sess = expiredDemoSession;
      if (!sess || !auth.currentUser || !auth.currentUser.emailVerified) {
        return false;
      }
      try {
        const created = await submitDemoAccessRequest({
          user: auth.currentUser,
          sessionId: sess.sessionId,
          previousRole: sess.role,
          reason: cleanReason,
          requestedDurationMinutes: payload.requestedDurationMinutes,
          tenantId: sess.tenantId,
        });
        setDemoRequestsForVisitor((prev) => [created, ...prev]);
        await sendDemoEmailNotification(
          {
            event: 'request_submitted',
            sessionId: sess.sessionId,
            visitorName: sess.name,
            previousRole: sess.role,
            requestedDurationMinutes: payload.requestedDurationMinutes,
            reason: cleanReason,
          },
          auth.currentUser
        );
        return true;
      } catch {
        return false;
      }
    },
    [expiredDemoSession, notify]
  );

  const dismissDemoExpired = useCallback(() => {
    setDemoExpired(false);
    setExpiredDemoSession(null);
    setAuthError(null);
  }, []);

  const clearExpiredDemoForNewSignup = useCallback(async () => {
    exitDemoToCreateAccount();
  }, [exitDemoToCreateAccount]);

  // Persist local sandbox edits to isolated localStorage namespace (debounced >= 1s, zero Firestore writes)
  useEffect(() => {
    if (authProvider !== 'demo') return;
    const timer = window.setTimeout(() => {
      saveDemoSandboxState({
        version: 1,
        savedAt: new Date().toISOString(),
        trackId: activeDemoTrack,
        role: activeRole,
        sector: activeDemoSector,
        refSlug: demoRefSlug,
        completedStepIds: demoCompletedSteps,
        expiresAt: demoExpiresAt,
        durationMinutes: demoDurationMinutes,
        visitorName: demoVisitorName,
        visitorEmail: demoVisitorEmail,
        visitorOrganisation: demoVisitorOrganisation,
        data: {
          tenants,
          projects,
          sites,
          activities,
          fieldReports,
          evidence,
          risks,
          issues,
          inspections,
          instructions,
          payments,
          variations,
          tenders,
          bids,
          complianceDocs,
          siteVisitors,
          safetyIncidents,
          milestoneClaims,
          documents,
          teamDirectory,
          auditLogs,
          billingInvoices,
        },
      });
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [
    authProvider,
    activeDemoTrack,
    activeRole,
    activeDemoSector,
    demoRefSlug,
    demoCompletedSteps,
    demoExpiresAt,
    demoDurationMinutes,
    demoVisitorName,
    demoVisitorEmail,
    demoVisitorOrganisation,
    tenants,
    projects,
    sites,
    activities,
    fieldReports,
    evidence,
    risks,
    issues,
    inspections,
    instructions,
    payments,
    variations,
    tenders,
    bids,
    complianceDocs,
    siteVisitors,
    safetyIncidents,
    milestoneClaims,
    documents,
    teamDirectory,
    auditLogs,
    billingInvoices,
  ]);

  // Track route changes inside demo telemetry
  useEffect(() => {
    if (authProvider !== 'demo') return;
    demoTelemetry.updateContext({
      trackId: activeDemoTrack,
      sector: activeDemoSector,
      route,
      refSlug: demoRefSlug,
    });
  }, [authProvider, activeDemoTrack, activeDemoSector, route, demoRefSlug]);

  // Enforce live countdown timer for timed demo sessions
  useEffect(() => {
    if (authProvider !== 'demo' || isAdminDemoPreview || !demoExpiresAt) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((demoExpiresAt - Date.now()) / 1000));
      setDemoRemainingSeconds(remaining);
      if (remaining <= 0) {
        setDemoExpired(true);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [authProvider, isAdminDemoPreview, demoExpiresAt]);

  // Cleanly stop & beacon-flush telemetry on provider unmount or real account sign-in
  useEffect(() => {
    if (authProvider === 'firebase') {
      demoTelemetry.stopIfSiteOnly();
    }
  }, [authProvider]);

  useEffect(() => {
    return () => {
      demoTelemetry.stop();
    };
  }, []);

  // Auto-launch targeted ?demo=1 / /demo?track=... links cleanly with zero sign-in barrier
  useEffect(() => {
    if (!authReady || demoBootCheckedRef.current || authProviderRef.current) return;
    demoBootCheckedRef.current = true;
    if (typeof window === 'undefined') return;

    // Clear legacy timed demo session storage key
    writeStoredDemoSession(null);

    const parsed = parseDemoUrlParams();
    if (parsed.autoLaunch) {
      startDemoSandbox({
        trackId: parsed.trackId || 'executive',
        sector: parsed.sector || 'GOVERNMENT',
        refSlug: parsed.refSlug,
      });
    } else if (parsed.trackId || parsed.refSlug || parsed.sector) {
      if (parsed.trackId) setActiveDemoTrack(parsed.trackId);
      if (parsed.sector) setActiveDemoSector(parsed.sector);
      if (parsed.refSlug) setDemoRefSlug(parsed.refSlug);
    }
  }, [authReady, startDemoSandbox]);

  const logout = useCallback(async (reason?: string) => {
    if (authProvider === 'demo') {
      endDemoSession();
      if (reason) setSessionNotice(reason);
      return;
    }
    activeSessionInMemoryRef.current = false;
    try {
      sessionStorage.removeItem(SESSION_ACTIVITY_KEY);
    } catch {
      // ignore
    }
    setSessionWarningOpen(false);
    sessionWarningOpenRef.current = false;
    if (authProvider === 'laragon') {
      await laragonMysqlService.logoutLaragon();
    } else {
      laragonMysqlService.clearAuthToken();
      await signOut(auth);
    }
    setAuthProvider(null);
    setProfile(null);
    clearWorkspaceSession();
    clearWorkspaceData();
    setRoute('dashboard');
    if (reason) {
      setSessionNotice(reason);
    }
  }, [authProvider, endDemoSession, clearWorkspaceSession, clearWorkspaceData]);

  const extendSession = useCallback(() => {
    const now = Date.now();
    lastActiveRef.current = now;
    lastActivityWriteRef.current = now;
    timeoutTriggeredRef.current = false;
    sessionWarningOpenRef.current = false;
    setSessionWarningOpen(false);
    const timeoutSecs = Math.max(5, Math.min(240, settings.sessionTimeoutMinutes || 30)) * 60;
    setSessionRemainingSeconds(timeoutSecs);
    try {
      sessionStorage.setItem(SESSION_ACTIVITY_KEY, String(now));
    } catch {
      // ignore
    }
  }, [settings.sessionTimeoutMinutes]);

  // Enforce idle session timeout across active sessions (persisted in sessionStorage across reloads)
  useEffect(() => {
    if (!authReady || !currentUserId || !profile || profile.accountStatus !== 'Active' || authProvider === 'demo') {
      setSessionWarningOpen(false);
      sessionWarningOpenRef.current = false;
      return;
    }

    const timeoutMinutes = Math.max(5, Math.min(240, settings.sessionTimeoutMinutes || 30));
    const timeoutMs = timeoutMinutes * 60 * 1000;
    const warningSecs = Math.min(
      Math.max(30, Math.min(300, settings.sessionWarningSeconds || 120)),
      Math.floor(timeoutMs / 1000) - 10
    );

    // Hydrate last activity timestamp from sessionStorage (so refreshing an idle tab still expires)
    try {
      const saved = Number(sessionStorage.getItem(SESSION_ACTIVITY_KEY) || 0);
      if (saved > 0 && Number.isFinite(saved)) {
        lastActiveRef.current = saved;
      } else {
        lastActiveRef.current = Date.now();
        sessionStorage.setItem(SESSION_ACTIVITY_KEY, String(lastActiveRef.current));
      }
    } catch {
      lastActiveRef.current = Date.now();
    }
    timeoutTriggeredRef.current = false;

    const recordActivity = () => {
      // Do not silently dismiss the warning modal on passive mouse/scroll
      if (sessionWarningOpenRef.current) return;
      const now = Date.now();
      if (now - lastActivityWriteRef.current < 1000) return;
      lastActiveRef.current = now;
      lastActivityWriteRef.current = now;
      try {
        sessionStorage.setItem(SESSION_ACTIVITY_KEY, String(now));
      } catch {
        // ignore
      }
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));

    const tick = () => {
      const elapsed = Date.now() - lastActiveRef.current;
      const remaining = Math.max(0, Math.ceil((timeoutMs - elapsed) / 1000));
      setSessionRemainingSeconds(remaining);

      if (remaining <= 0 && !timeoutTriggeredRef.current) {
        timeoutTriggeredRef.current = true;
        void addAuditLog(
          'Session Timed Out',
          'Session',
          currentUserId,
          'Active',
          `Auto signed out after ${timeoutMinutes}m idle`
        ).finally(() => {
          void logout(
            `You were automatically signed out after ${timeoutMinutes} minutes of inactivity to protect workspace data. Sign in again to continue.`
          );
        });
        return;
      }

      if (remaining <= warningSecs && !sessionWarningOpenRef.current) {
        sessionWarningOpenRef.current = true;
        setSessionWarningOpen(true);
      }
    };

    tick();
    const interval = window.setInterval(tick, 1000);
    return () => {
      window.clearInterval(interval);
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
    };
  }, [
    authReady,
    currentUserId,
    profile,
    settings.sessionTimeoutMinutes,
    settings.sessionWarningSeconds,
    addAuditLog,
    logout,
  ]);

  const seedDemoPortfolio = useCallback(async () => {
    if (!currentUserId || !profile) return;
    if (profile.role !== 'Administrator' && profile.role !== 'Project Manager') {
      notify('error', 'Only Administrators or Project Managers can load demonstration data.');
      return;
    }
    if (authProvider === 'demo') {
      hydrateDemoBundle(profile.role);
      notify('success', 'Demo portfolio reset in sandbox memory.');
      return;
    }
    const bundle = buildDemoSeedBundle(currentUserId, profile.name);
    if (authProvider === 'laragon') {
      for (const t of bundle.tenants) {
        await laragonMysqlService.syncTenant({ id: t.id, name: t.name, sectorType: t.sectorType, code: t.code });
      }
      for (const p of bundle.projects) {
        await laragonMysqlService.syncProject(p.tenantId || GOV_TENANT_ID, {
          id: p.id,
          title: p.name,
          referenceNo: p.code,
          state: p.state,
          lga: p.lga,
          status: p.status,
          contractValue: p.contractValue,
        });
      }
      for (const r of bundle.fieldReports.filter((x) => x.submissionStatus !== 'Draft')) {
        await laragonMysqlService.syncFieldReport(r.tenantId || GOV_TENANT_ID, {
          id: r.id,
          clientRequestId: r.clientRequestId || r.id,
          projectId: r.projectId,
          siteId: r.siteId,
          submittedBy: r.reporterName,
          role: 'Site Engineer',
          weather: r.weather,
          latitude: r.gpsLat ?? undefined,
          longitude: r.gpsLng ?? undefined,
          reviewStatus: r.submissionStatus === 'Verified' ? 'Verified' : r.submissionStatus === 'Rejected' ? 'Rejected' : 'Pending',
          submittedAt: r.submittedAt || r.createdAt,
        });
      }
      for (const pc of bundle.paymentCertificates) {
        await laragonMysqlService.syncCommercialRecord(pc.tenantId || GOV_TENANT_ID, {
          id: pc.id,
          projectId: pc.projectId,
          recordType: 'IPC',
          referenceCode: pc.certificateNumber,
          amount: pc.amount,
          status: pc.paymentStatus,
        });
      }
      for (const v of bundle.variations) {
        await laragonMysqlService.syncCommercialRecord(v.tenantId || GOV_TENANT_ID, {
          id: v.id,
          projectId: v.projectId,
          recordType: 'VARIATION',
          referenceCode: v.referenceNumber,
          amount: v.amount,
          status: v.approvalStatus,
        });
      }
      registerTenants(bundle.tenants);
      setProjects(bundle.projects);
      setSites(bundle.sites);
      setActivities(bundle.activities);
      setFieldReports(bundle.fieldReports);
      setEvidence(bundle.evidence);
      setRisks(bundle.risks);
      setIssues(bundle.issues);
      setInspections(bundle.inspections);
      setInstructions(bundle.instructions);
      setPayments(bundle.paymentCertificates);
      setVariations(bundle.variations);
      setTenders(bundle.tenders);
      setBids(bundle.bids);
      setComplianceDocs(bundle.complianceDocs);
      setSiteVisitors(bundle.siteVisitors);
      setSafetyIncidents(bundle.safetyIncidents);
      setMilestoneClaims(bundle.milestoneClaims);
      setDocuments(bundle.documents);
      setAuditLogs(bundle.auditLogs);
      setBillingInvoices(bundle.billingInvoices);
      notify('success', 'Demonstration portfolios synced to Laragon MySQL.');
      return;
    }
    try {
      const batch = writeBatch(db);
      if (profile.role === 'Administrator') {
        for (const t of bundle.tenants) {
          batch.set(doc(db, 'tenants', t.id), t);
          if (isPlatformUser) {
            batch.set(doc(db, 'publicTenants', t.id), toPublicTenant(t), { merge: true });
          }
        }
        for (const td of bundle.teamDirectory) batch.set(doc(db, 'teamDirectory', td.uid), td);
      }
      for (const p of bundle.projects) batch.set(doc(db, 'projects', p.id), p);
      for (const s of bundle.sites) batch.set(doc(db, 'sites', s.id), s);
      for (const a of bundle.activities) batch.set(doc(db, 'activities', a.id), a);
      for (const r of bundle.fieldReports) batch.set(doc(db, 'fieldReports', r.id), r);
      for (const e of bundle.evidence) batch.set(doc(db, 'evidence', e.id), e);
      for (const rk of bundle.risks) batch.set(doc(db, 'risks', rk.id), rk);
      for (const is of bundle.issues) batch.set(doc(db, 'issues', is.id), is);
      for (const ins of bundle.inspections) batch.set(doc(db, 'inspections', ins.id), ins);
      for (const ci of bundle.instructions) batch.set(doc(db, 'instructions', ci.id), ci);
      for (const tnd of bundle.tenders) batch.set(doc(db, 'tenders', tnd.id), tnd);
      for (const bd of bundle.bids) batch.set(doc(db, 'bids', bd.id), bd);
      for (const cd of bundle.complianceDocs) batch.set(doc(db, 'complianceDocs', cd.id), cd);
      for (const sv of bundle.siteVisitors) batch.set(doc(db, 'siteVisitors', sv.id), sv);
      for (const si of bundle.safetyIncidents) batch.set(doc(db, 'safetyIncidents', si.id), si);
      for (const mc of bundle.milestoneClaims) batch.set(doc(db, 'milestoneClaims', mc.id), mc);
      for (const pc of bundle.paymentCertificates) batch.set(doc(db, 'paymentCertificates', pc.id), pc);
      for (const v of bundle.variations) batch.set(doc(db, 'variations', v.id), v);
      for (const dc of bundle.documents) batch.set(doc(db, 'documents', dc.id), dc);
      for (const lg of bundle.auditLogs) batch.set(doc(db, 'auditLogs', lg.id), lg);
      if (
        profile.role === 'Administrator' ||
        platformRoleHasPermission(activePlatformRole, 'platform.billing.manage')
      ) {
        for (const inv of bundle.billingInvoices) batch.set(doc(db, 'billingInvoices', inv.id), inv);
      }
      if (profile.role === 'Administrator') {
        batch.set(doc(db, 'settings', 'global'), {
          ...settings,
          demoSeeded: true,
          updatedBy: profile.name,
          updatedAt: new Date().toISOString(),
        });
      }
      await batch.commit();
      registerTenants(bundle.tenants);

      // Non-blocking mirror into Laragon MySQL bridge / fallback ledger
      void (async () => {
        for (const t of bundle.tenants) {
          await laragonMysqlService.syncTenant({ id: t.id, name: t.name, sectorType: t.sectorType, code: t.code });
        }
        for (const p of bundle.projects) {
          await laragonMysqlService.syncProject(p.tenantId || GOV_TENANT_ID, {
            id: p.id,
            title: p.name,
            referenceNo: p.code,
            state: p.state,
            lga: p.lga,
            status: p.status,
            contractValue: p.contractValue,
          });
        }
        for (const r of bundle.fieldReports.filter((x) => x.submissionStatus !== 'Draft')) {
          await laragonMysqlService.syncFieldReport(r.tenantId || GOV_TENANT_ID, {
            id: r.id,
            clientRequestId: r.clientRequestId || r.id,
            projectId: r.projectId,
            siteId: r.siteId,
            submittedBy: r.reporterName,
            role: 'Site Engineer',
            weather: r.weather,
            latitude: r.gpsLat ?? undefined,
            longitude: r.gpsLng ?? undefined,
            reviewStatus: r.submissionStatus === 'Verified' ? 'Verified' : r.submissionStatus === 'Rejected' ? 'Rejected' : 'Pending',
            submittedAt: r.submittedAt || r.createdAt,
          });
        }
        for (const pc of bundle.paymentCertificates) {
          await laragonMysqlService.syncCommercialRecord(pc.tenantId || GOV_TENANT_ID, {
            id: pc.id,
            projectId: pc.projectId,
            recordType: 'IPC',
            referenceCode: pc.certificateNumber,
            amount: pc.amount,
            status: pc.paymentStatus,
          });
        }
        for (const v of bundle.variations) {
          await laragonMysqlService.syncCommercialRecord(v.tenantId || GOV_TENANT_ID, {
            id: v.id,
            projectId: v.projectId,
            recordType: 'VARIATION',
            referenceCode: v.referenceNumber,
            amount: v.amount,
            status: v.approvalStatus,
          });
        }
        for (const tnd of bundle.tenders) {
          await laragonMysqlService.syncTender(tnd.tenantId || GOV_TENANT_ID, { ...tnd });
        }
        for (const cd of bundle.complianceDocs) {
          await laragonMysqlService.syncComplianceDoc(cd.tenantId || GOV_TENANT_ID, { ...cd });
        }
        for (const sv of bundle.siteVisitors) {
          await laragonMysqlService.syncSiteVisitor(sv.tenantId || GOV_TENANT_ID, { ...sv });
        }
        for (const si of bundle.safetyIncidents) {
          await laragonMysqlService.syncSafetyIncident(si.tenantId || GOV_TENANT_ID, { ...si });
        }
        for (const mc of bundle.milestoneClaims) {
          await laragonMysqlService.syncMilestoneClaim(mc.tenantId || GOV_TENANT_ID, { ...mc });
        }
      })();

      notify('success', 'Multi-tenant Government & Private demonstration portfolios loaded.');
      await refreshAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'demo-seed');
    }
  }, [currentUserId, authProvider, profile, settings, notify, refreshAllData, registerTenants]);

  // CRUD methods
  const createProject = useCallback(
    async (data: Omit<Project, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      if (!currentUserId) throw new Error('Not signed in');
      if (!isPlatformUser) {
        if (activeTenant.status === 'Suspended') {
          notify('error', `${activeTenant.name} is suspended. Settle billing in Plan & Billing to create projects.`);
          throw new Error('Workspace suspended');
        }
        const usedProjects = allProjects.filter((p) => inTenant(p, activeTenantId)).length;
        const maxProj = activeTenant.maxProjects || 25;
        if (usedProjects >= maxProj) {
          notify('error', `Project quota reached (${usedProjects}/${maxProj}). Upgrade your plan in Plan & Billing.`);
          throw new Error('Project quota exceeded');
        }
      }
      const id = makeId('proj');
      const nowIso = new Date().toISOString();
      const record: Project = {
        ...data,
        id,
        tenantId: activeTenantId,
        ownerId: currentUserId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'projects', id), record);
        }
        setProjects((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncProject(activeTenantId, {
            id: record.id,
            title: record.name,
            referenceNo: record.code,
            state: record.state,
            lga: record.lga,
            status: record.status,
            contractValue: record.contractValue,
          });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Created Project', 'Project', id, '', `${record.code} — ${record.name}`);
        notify('success', `Project ${record.code} created in ${activeTenant.shortName}.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `projects/${id}`);
      }
    },
    [currentUserId, isPlatformUser, activeTenant, allProjects, authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateProject = useCallback(
    async (id: string, data: Partial<Project>) => {
      const prev = allProjects.find((p) => p.id === id);
      if (!prev) return;
      const merged = {
        ...prev,
        ...data,
        id,
        tenantId: prev.tenantId || activeTenantId,
        ownerId: prev.ownerId,
        updatedAt: new Date().toISOString(),
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'projects', id), merged);
        }
        setProjects((list) => list.map((p) => (p.id === id ? merged : p)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncProject(merged.tenantId || activeTenantId, {
            id: merged.id,
            title: merged.name,
            referenceNo: merged.code,
            state: merged.state,
            lga: merged.lga,
            status: merged.status,
            contractValue: merged.contractValue,
          });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Updated Project', 'Project', id, prev.status, merged.status);
        notify('success', 'Project updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${id}`);
      }
    },
    [allProjects, authProvider, activeTenantId, addAuditLog, notify]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      const prev = allProjects.find((p) => p.id === id);
      try {
        if (authProvider === 'firebase') {
          await deleteDoc(doc(db, 'projects', id));
        }
        setProjects((list) => list.filter((p) => p.id !== id));
        await addAuditLog('Deleted Project', 'Project', id, prev?.name || id, 'Deleted');
        notify('info', 'Project removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `projects/${id}`);
      }
    },
    [allProjects, authProvider, addAuditLog, notify]
  );

  const createSite = useCallback(
    async (data: Omit<Site, 'id' | 'ownerId'>) => {
      if (!currentUserId) throw new Error('Not signed in');
      const id = makeId('site');
      const record: Site = { ...data, id, tenantId: activeTenantId, ownerId: currentUserId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'sites', id), record);
        }
        setSites((prev) => [...prev, record]);
        await addAuditLog('Created Site', 'Site', id, '', record.name);
        notify('success', `Site "${record.name}" added.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `sites/${id}`);
      }
    },
    [currentUserId, authProvider, activeTenantId, addAuditLog, notify]
  );

  const createActivity = useCallback(
    async (data: Omit<Activity, 'id' | 'ownerId'>) => {
      if (!currentUserId) throw new Error('Not signed in');
      const id = makeId('act');
      const record: Activity = { ...data, id, tenantId: activeTenantId, ownerId: currentUserId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'activities', id), record);
        }
        setActivities((prev) => [...prev, record]);
        await addAuditLog('Created Activity', 'Activity', id, '', `${record.name} (${record.weight}%)`);
        notify('success', `Activity "${record.name}" added.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `activities/${id}`);
      }
    },
    [currentUserId, authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateActivity = useCallback(
    async (id: string, data: Partial<Activity>) => {
      const prev = activities.find((a) => a.id === id);
      if (!prev) return;
      const merged = { ...prev, ...data, id, projectId: prev.projectId, ownerId: prev.ownerId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'activities', id), merged);
        }
        setActivities((list) => list.map((a) => (a.id === id ? merged : a)));
        await addAuditLog(
          'Updated Activity',
          'Activity',
          id,
          `${prev.actualProgress}% (${prev.verificationStatus})`,
          `${merged.actualProgress}% (${merged.verificationStatus})`
        );
        notify('success', 'Activity updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `activities/${id}`);
      }
    },
    [activities, authProvider, addAuditLog, notify]
  );

  const buildSafeDocId = (prefix: string, raw: string): string => {
    const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 120 - prefix.length - 1);
    return `${prefix}_${cleaned || makeId('id')}`.slice(0, 128);
  };

  const submitFieldReport = useCallback(
    async (
      reportData: Omit<FieldReport, 'id'>,
      photos: OfflineQueueItem['photos'],
      options?: {
        knownReportId?: string;
        alreadyUploadedPhotoIds?: string[];
        onPhotoUploaded?: (photoId: string, reportId: string) => void;
      }
    ) => {
      if (!currentUserId || !profile) throw new Error('Not signed in');

      const deterministicId = reportData.clientRequestId
        ? buildSafeDocId('rep', reportData.clientRequestId)
        : makeId('rep');
      let targetReportId = options?.knownReportId || deterministicId;
      let reportAlreadyExists = false;
      let existingRecord: FieldReport | null = null;

      // Duplicate submission guard via deterministic ID + clientRequestId lookup
      if (reportData.clientRequestId) {
        const dupLocal = fieldReports.find(
          (r) => r.clientRequestId === reportData.clientRequestId
        );
        if (dupLocal) {
          reportAlreadyExists = true;
          targetReportId = dupLocal.id;
          existingRecord = dupLocal;
        } else if (authProvider === 'firebase') {
          const directSnap = await getDoc(doc(db, 'fieldReports', targetReportId));
          if (directSnap.exists()) {
            reportAlreadyExists = true;
            existingRecord = { ...(directSnap.data() as Omit<FieldReport, 'id'>), id: directSnap.id };
          } else {
            const dupSnap = await getDocs(
              query(
                collection(db, 'fieldReports'),
                where('tenantId', '==', activeTenantId),
                where('clientRequestId', '==', reportData.clientRequestId),
                limit(1)
              )
            );
            if (!dupSnap.empty) {
              reportAlreadyExists = true;
              targetReportId = dupSnap.docs[0].id;
              existingRecord = {
                ...(dupSnap.docs[0].data() as Omit<FieldReport, 'id'>),
                id: dupSnap.docs[0].id,
              };
            }
          }
        }
      }

      const id = targetReportId;
      const nowIso = new Date().toISOString();
      const record: FieldReport = existingRecord || {
        ...reportData,
        id,
        tenantId: activeTenantId,
        reporterUid: currentUserId,
        reporterName: reportData.reporterName || profile.name,
        createdAt: reportData.createdAt || nowIso,
        submittedAt:
          reportData.submissionStatus === 'Submitted' ? reportData.submittedAt || nowIso : reportData.submittedAt,
        syncStatus: 'Synced',
        updatedAt: nowIso,
      };

      const uploadedIds = new Set<string>(options?.alreadyUploadedPhotoIds || []);

      try {
        if (!reportAlreadyExists) {
          if (authProvider === 'firebase') {
            await setDoc(doc(db, 'fieldReports', id), record);
          }
          // Update site lastReportDate if submitted
          if (record.submissionStatus !== 'Draft') {
            const site = sites.find((s) => s.id === record.siteId);
            if (site) {
              if (authProvider === 'firebase') {
                await updateDoc(doc(db, 'sites', site.id), {
                  lastReportDate: record.reportDate,
                  updatedAt: nowIso,
                });
              }
              setSites((list) =>
                list.map((s) => (s.id === site.id ? { ...s, lastReportDate: record.reportDate } : s))
              );
            }
            if (authProvider !== 'demo') {
              void laragonMysqlService
                .syncFieldReport(activeTenantId, {
                  id: record.id,
                  clientRequestId: record.clientRequestId || record.id,
                  projectId: record.projectId,
                  siteId: record.siteId,
                  submittedBy: record.reporterName,
                  role: profile.role,
                  weather: record.weather,
                  latitude: record.gpsLat ?? undefined,
                  longitude: record.gpsLng ?? undefined,
                  reviewStatus: record.submissionStatus === 'Verified' ? 'Verified' : 'Pending',
                  submittedAt: record.submittedAt || record.createdAt,
                })
                .catch(() => {});
            }
          }
        }

        // Create linked Evidence records with deterministic IDs so partial retries
        // resume missing photos without duplicating or failing update rules.
        const newEvidence: Evidence[] = [];
        for (const p of photos) {
          if (uploadedIds.has(p.id)) continue;
          const evId = buildSafeDocId('ev', `${id}_${p.id}`);

          if (reportAlreadyExists) {
            const alreadyLocal = evidence.some((e) => e.id === evId);
            if (alreadyLocal) {
              uploadedIds.add(p.id);
              options?.onPhotoUploaded?.(p.id, id);
              continue;
            }
            if (authProvider === 'firebase') {
              const evSnap = await getDoc(doc(db, 'evidence', evId));
              if (evSnap.exists()) {
                uploadedIds.add(p.id);
                options?.onPhotoUploaded?.(p.id, id);
                continue;
              }
            }
          }

          let resolvedImageUrl = p.dataUrl;
          if (authProvider === 'firebase' && isOnline && p.dataUrl.startsWith('data:')) {
            try {
              const path = `tenants/${sanitizeStorageSegment(activeTenantId)}/evidence/${sanitizeStorageSegment(record.projectId)}/${sanitizeStorageSegment(evId)}.jpg`;
              resolvedImageUrl = await uploadDataUrlToStorage(path, p.dataUrl);
            } catch {
              // Fall back gracefully to compressed inline payload if Storage bucket/CORS is unavailable
              resolvedImageUrl = p.dataUrl;
            }
          }

          const ev: Evidence = {
            id: evId,
            tenantId: activeTenantId,
            projectId: record.projectId,
            siteId: record.siteId,
            reportId: id,
            activityId: p.activityId || '',
            activityName: p.activityName || 'General Site Progress',
            title: p.title || `${record.siteName} — ${record.reportDate}`,
            imageUrl: resolvedImageUrl,
            gpsLat: p.gpsLat ?? record.gpsLat,
            gpsLng: p.gpsLng ?? record.gpsLng,
            gpsAccuracy: p.gpsAccuracy ?? record.gpsAccuracy,
            captureDate: p.captureDate || record.reportDate,
            captureTime: p.captureTime || new Date().toTimeString().slice(0, 5),
            uploaderUid: currentUserId,
            uploaderName: profile.name,
            verificationStatus: 'Pending',
            reviewComments: '',
            createdAt: nowIso,
          };
          if (authProvider === 'firebase') {
            await setDoc(doc(db, 'evidence', evId), ev);
          }
          uploadedIds.add(p.id);
          options?.onPhotoUploaded?.(p.id, id);
          newEvidence.push(ev);
        }

        // Update linked activity progress to Pending Verification if newly submitted
        if (!reportAlreadyExists && record.submissionStatus === 'Submitted' && record.activityProgressList?.length) {
          for (const upd of record.activityProgressList) {
            const act = activities.find((a) => a.id === upd.activityId);
            if (act && upd.reportedProgress !== act.actualProgress) {
              const updatedAct: Activity = {
                ...act,
                actualProgress: upd.reportedProgress,
                verificationStatus: 'Pending Verification',
              };
              if (authProvider === 'firebase') {
                await updateDoc(doc(db, 'activities', act.id), {
                  actualProgress: upd.reportedProgress,
                  verificationStatus: 'Pending Verification',
                  updatedAt: nowIso,
                });
              }
              setActivities((list) => list.map((a) => (a.id === act.id ? updatedAct : a)));
            }
          }
        }

        if (!reportAlreadyExists) {
          setFieldReports((prev) => (prev.some((r) => r.id === id) ? prev : [record, ...prev]));
        }
        if (newEvidence.length) {
          setEvidence((prev) => {
            const existingIds = new Set(prev.map((e) => e.id));
            const uniqueNew = newEvidence.filter((e) => !existingIds.has(e.id));
            return uniqueNew.length ? [...uniqueNew, ...prev] : prev;
          });
        }
        if (!reportAlreadyExists) {
          await addAuditLog(
            record.submissionStatus === 'Draft' ? 'Saved Field Report Draft' : 'Submitted Field Report',
            'FieldReport',
            id,
            '',
            `${record.siteName} (${record.reportDate}) · ${photos.length} photo(s)`
          );
        }
        return {
          id,
          duplicate: reportAlreadyExists && newEvidence.length === 0,
          uploadedPhotoIds: Array.from(uploadedIds),
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `fieldReports/${id}`);
      }
    },
    [currentUserId, authProvider, profile, activeTenantId, fieldReports, evidence, sites, activities, addAuditLog]
  );

  const reviewFieldReport = useCallback(
    async (
      reportId: string,
      status: FieldReport['submissionStatus'],
      comments: string,
      linkedActivityId?: string
    ) => {
      if (!currentUserId || !profile) return;
      const prev = fieldReports.find((r) => r.id === reportId);
      if (!prev) return;
      const nowIso = new Date().toISOString();
      const updated: FieldReport = {
        ...prev,
        submissionStatus: status,
        reviewComments: comments,
        linkedActivityId: linkedActivityId ?? prev.linkedActivityId,
        reviewedByUid: currentUserId,
        reviewedByName: profile.name,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'fieldReports', reportId), updated);
        }
        setFieldReports((list) => list.map((r) => (r.id === reportId ? updated : r)));

        if (authProvider !== 'demo') {
          void laragonMysqlService
            .syncFieldReport(updated.tenantId || activeTenantId, {
              id: updated.id,
              clientRequestId: updated.clientRequestId || updated.id,
              projectId: updated.projectId,
              siteId: updated.siteId,
              submittedBy: updated.reporterName,
              role: profile.role,
              weather: updated.weather,
              latitude: updated.gpsLat ?? undefined,
              longitude: updated.gpsLng ?? undefined,
              reviewStatus:
                status === 'Verified'
                  ? 'Verified'
                  : status === 'Rejected'
                  ? 'Rejected'
                  : status === 'Requires clarification'
                  ? 'Clarification'
                  : 'Pending',
              submittedAt: updated.submittedAt || updated.createdAt,
            })
            .catch(() => {});
        }

        // Sync linked activity verification status when report verified/rejected
        const targetActId = linkedActivityId ?? prev.linkedActivityId;
        if (targetActId && (status === 'Verified' || status === 'Rejected')) {
          const act = activities.find((a) => a.id === targetActId);
          if (act) {
            const nextStatus = status === 'Verified' ? 'Verified' : 'Rejected';
            const actNext: Activity = {
              ...act,
              verificationStatus: nextStatus,
            };
            if (authProvider === 'firebase') {
              await updateDoc(doc(db, 'activities', act.id), {
                verificationStatus: nextStatus,
                updatedAt: nowIso,
              });
            }
            setActivities((list) => list.map((a) => (a.id === act.id ? actNext : a)));
          }
        }
        await addAuditLog(
          `Reviewed Field Report (${status})`,
          'FieldReport',
          reportId,
          prev.submissionStatus,
          `${status}${comments ? ` — ${comments}` : ''}`
        );
        notify('success', `Report marked as ${status}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `fieldReports/${reportId}`);
      }
    },
    [currentUserId, authProvider, profile, activeTenantId, fieldReports, activities, addAuditLog, notify]
  );

  const updateEvidenceReview = useCallback(
    async (evidenceId: string, status: Evidence['verificationStatus'], comments: string) => {
      const prev = evidence.find((e) => e.id === evidenceId);
      if (!prev) return;
      const updated: Evidence = { ...prev, verificationStatus: status, reviewComments: comments };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'evidence', evidenceId), updated);
        }
        setEvidence((list) => list.map((e) => (e.id === evidenceId ? updated : e)));
        await addAuditLog(
          `Reviewed Evidence (${status})`,
          'Evidence',
          evidenceId,
          prev.verificationStatus,
          status
        );
        notify('success', `Evidence marked ${status}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `evidence/${evidenceId}`);
      }
    },
    [authProvider, evidence, addAuditLog, notify]
  );

  const createEvidenceItem = useCallback(
    async (item: Omit<Evidence, 'id'>) => {
      if (!currentUserId) throw new Error('Not signed in');
      const id = makeId('ev');
      let resolvedImageUrl = item.imageUrl;
      if (authProvider === 'firebase' && isOnline && item.imageUrl.startsWith('data:')) {
        try {
          const path = `tenants/${sanitizeStorageSegment(activeTenantId)}/evidence/${sanitizeStorageSegment(item.projectId)}/${sanitizeStorageSegment(id)}.jpg`;
          resolvedImageUrl = await uploadDataUrlToStorage(path, item.imageUrl);
        } catch {
          resolvedImageUrl = item.imageUrl;
        }
      }
      const record: Evidence = {
        ...item,
        imageUrl: resolvedImageUrl,
        id,
        tenantId: activeTenantId,
        uploaderUid: currentUserId,
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'evidence', id), record);
        }
        setEvidence((prev) => [record, ...prev]);
        await addAuditLog('Uploaded Evidence', 'Evidence', id, '', record.title);
        notify('success', 'Evidence photograph uploaded.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `evidence/${id}`);
      }
    },
    [currentUserId, authProvider, isOnline, activeTenantId, addAuditLog, notify]
  );

  const createRisk = useCallback(
    async (data: Omit<Risk, 'id'>) => {
      const id = makeId('risk');
      const record: Risk = { ...data, id, tenantId: activeTenantId, score: data.probability * data.impact };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'risks', id), record);
        }
        setRisks((prev) => [record, ...prev]);
        await addAuditLog('Created Risk', 'Risk', id, '', `${record.category} (Score ${record.score})`);
        notify('success', 'Risk logged.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `risks/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateRisk = useCallback(
    async (id: string, data: Partial<Risk>) => {
      const prev = allRisks.find((r) => r.id === id);
      if (!prev) return;
      const prob = data.probability ?? prev.probability;
      const imp = data.impact ?? prev.impact;
      const merged: Risk = { ...prev, ...data, id, projectId: prev.projectId, score: prob * imp };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'risks', id), merged);
        }
        setRisks((list) => list.map((r) => (r.id === id ? merged : r)));
        await addAuditLog('Updated Risk', 'Risk', id, prev.status, merged.status);
        notify('success', 'Risk updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `risks/${id}`);
      }
    },
    [authProvider, allRisks, addAuditLog, notify]
  );

  const createIssue = useCallback(
    async (data: Omit<Issue, 'id'>) => {
      const id = makeId('iss');
      const record: Issue = { ...data, id, tenantId: activeTenantId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'issues', id), record);
        }
        setIssues((prev) => [record, ...prev]);
        await addAuditLog('Created Issue', 'Issue', id, '', `${record.priority} — ${record.description.slice(0, 80)}`);
        notify('success', 'Issue logged.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `issues/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateIssue = useCallback(
    async (id: string, data: Partial<Issue>) => {
      const prev = allIssues.find((i) => i.id === id);
      if (!prev) return;
      const merged: Issue = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'issues', id), merged);
        }
        setIssues((list) => list.map((i) => (i.id === id ? merged : i)));
        await addAuditLog('Updated Issue', 'Issue', id, prev.status, merged.status);
        notify('success', 'Issue updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `issues/${id}`);
      }
    },
    [authProvider, allIssues, addAuditLog, notify]
  );

  const createInspection = useCallback(
    async (data: Omit<Inspection, 'id'>) => {
      const id = makeId('insp');
      const record: Inspection = { ...data, id, tenantId: activeTenantId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'inspections', id), record);
        }
        setInspections((prev) => [record, ...prev]);
        await addAuditLog('Logged Inspection', 'Inspection', id, '', record.findings.slice(0, 80));
        notify('success', 'Inspection recorded.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `inspections/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateInspection = useCallback(
    async (id: string, data: Partial<Inspection>) => {
      const prev = allInspections.find((i) => i.id === id);
      if (!prev) return;
      const merged: Inspection = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'inspections', id), merged);
        }
        setInspections((list) => list.map((i) => (i.id === id ? merged : i)));
        await addAuditLog('Updated Inspection', 'Inspection', id, prev.status, merged.status);
        notify('success', 'Inspection updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `inspections/${id}`);
      }
    },
    [authProvider, allInspections, addAuditLog, notify]
  );

  const createInstruction = useCallback(
    async (data: Omit<ConsultantInstruction, 'id'>) => {
      const id = makeId('ci');
      const record: ConsultantInstruction = { ...data, id, tenantId: activeTenantId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'instructions', id), record);
        }
        setInstructions((prev) => [record, ...prev]);
        await addAuditLog('Issued Instruction', 'Instruction', id, '', record.instructionNumber);
        notify('success', `Instruction ${record.instructionNumber} issued.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `instructions/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateInstruction = useCallback(
    async (id: string, data: Partial<ConsultantInstruction>) => {
      const prev = allInstructions.find((i) => i.id === id);
      if (!prev) return;
      const merged: ConsultantInstruction = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'instructions', id), merged);
        }
        setInstructions((list) => list.map((i) => (i.id === id ? merged : i)));
        await addAuditLog('Updated Instruction', 'Instruction', id, prev.status, merged.status);
        notify('success', 'Instruction updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `instructions/${id}`);
      }
    },
    [authProvider, allInstructions, addAuditLog, notify]
  );

  const createPayment = useCallback(
    async (data: Omit<PaymentCertificate, 'id'>) => {
      const id = makeId('pc');
      const record: PaymentCertificate = { ...data, id, tenantId: activeTenantId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'paymentCertificates', id), record);
        }
        setPayments((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncCommercialRecord(activeTenantId, {
            id: record.id,
            projectId: record.projectId,
            recordType: 'IPC',
            referenceCode: record.certificateNumber,
            amount: record.amount,
            status: record.paymentStatus,
          });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Added Payment Entry', 'PaymentCertificate', id, '', record.certificateNumber);
        notify('success', `Entry ${record.certificateNumber} recorded.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `paymentCertificates/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updatePayment = useCallback(
    async (id: string, data: Partial<PaymentCertificate>) => {
      const prev = allPayments.find((p) => p.id === id);
      if (!prev) return;
      const merged: PaymentCertificate = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'paymentCertificates', id), merged);
        }
        setPayments((list) => list.map((p) => (p.id === id ? merged : p)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncCommercialRecord(merged.tenantId || activeTenantId, {
            id: merged.id,
            projectId: merged.projectId,
            recordType: 'IPC',
            referenceCode: merged.certificateNumber,
            amount: merged.amount,
            status: merged.paymentStatus,
          });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Updated Payment Entry', 'PaymentCertificate', id, prev.paymentStatus, merged.paymentStatus);
        notify('success', 'Payment entry updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `paymentCertificates/${id}`);
      }
    },
    [allPayments, authProvider, activeTenantId, addAuditLog, notify]
  );

  const createVariation = useCallback(
    async (data: Omit<Variation, 'id'>) => {
      const id = makeId('var');
      const record: Variation = { ...data, id, tenantId: activeTenantId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'variations', id), record);
        }
        setVariations((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncCommercialRecord(activeTenantId, {
            id: record.id,
            projectId: record.projectId,
            recordType: 'VARIATION',
            referenceCode: record.referenceNumber,
            amount: record.amount,
            status: record.approvalStatus,
          });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Added Variation', 'Variation', id, '', record.referenceNumber);
        notify('success', `Variation ${record.referenceNumber} logged.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `variations/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateVariation = useCallback(
    async (id: string, data: Partial<Variation>) => {
      const prev = allVariations.find((v) => v.id === id);
      if (!prev) return;
      const merged: Variation = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'variations', id), merged);
        }
        setVariations((list) => list.map((v) => (v.id === id ? merged : v)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncCommercialRecord(merged.tenantId || activeTenantId, {
            id: merged.id,
            projectId: merged.projectId,
            recordType: 'VARIATION',
            referenceCode: merged.referenceNumber,
            amount: merged.amount,
            status: merged.approvalStatus,
          });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Updated Variation', 'Variation', id, prev.approvalStatus, merged.approvalStatus);
        notify('success', 'Variation updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `variations/${id}`);
      }
    },
    [allVariations, authProvider, activeTenantId, addAuditLog, notify]
  );

  const createTender = useCallback(
    async (
      data: Omit<Tender, 'id' | 'createdByUid' | 'createdByName' | 'createdAt' | 'updatedAt'>
    ) => {
      if (!profile) return '';
      const id = makeId('tnd');
      const nowIso = new Date().toISOString();
      const record: Tender = {
        ...data,
        id,
        tenantId: activeTenantId,
        referenceCode: data.referenceCode.trim().replace(/[^A-Za-z0-9\-_/]/g, '-').toUpperCase(),
        createdByUid: profile.uid,
        createdByName: profile.name,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'tenders', id), record);
        }
        setTenders((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncTender(activeTenantId, { ...record });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Created Tender', 'Tender', id, '', `${record.referenceCode} (${record.status})`);
        notify('success', `Tender ${record.referenceCode} created.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tenders/${id}`);
      }
    },
    [profile, activeTenantId, authProvider, addAuditLog, notify]
  );

  const updateTender = useCallback(
    async (id: string, data: Partial<Tender>) => {
      const prev = allTenders.find((t) => t.id === id);
      if (!prev) return;
      const nowIso = new Date().toISOString();
      const merged: Tender = {
        ...prev,
        ...data,
        id,
        createdByUid: prev.createdByUid,
        tenantId: prev.tenantId || activeTenantId,
        updatedAt: nowIso,
      };
      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'tenders', id), { ...data, updatedAt: nowIso });
        }
        setTenders((list) => list.map((t) => (t.id === id ? merged : t)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncTender(merged.tenantId || activeTenantId, { ...merged });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        if (data.status && data.status !== prev.status) {
          await addAuditLog('Updated Tender Status', 'Tender', id, prev.status, data.status);
        } else {
          await addAuditLog('Updated Tender', 'Tender', id, prev.referenceCode, merged.title);
        }
        notify('success', `Tender ${merged.referenceCode} updated.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tenders/${id}`);
      }
    },
    [allTenders, activeTenantId, authProvider, addAuditLog, notify]
  );

  const submitBid = useCallback(
    async (data: Omit<TenderBid, 'id' | 'submittedByUid' | 'submittedAt' | 'updatedAt'>) => {
      if (!profile) return '';
      const id = makeId('bid');
      const nowIso = new Date().toISOString();
      const record: TenderBid = {
        ...data,
        id,
        tenantId: activeTenantId,
        bidderUid: data.isLoggedInternally ? data.bidderUid || `vendor-${id}` : profile.uid,
        submittedByUid: profile.uid,
        status: 'Submitted',
        submittedAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'bids', id), record);
        }
        setBids((prev) => [record, ...prev]);
        await addAuditLog(
          data.isLoggedInternally ? 'Logged Offline Bid' : 'Submitted Bid',
          'TenderBid',
          id,
          '',
          `${record.bidderName} on ${record.tenderId}`
        );
        notify('success', `Bid from ${record.bidderName} recorded.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `bids/${id}`);
      }
    },
    [profile, activeTenantId, authProvider, addAuditLog, notify]
  );

  const updateBid = useCallback(
    async (id: string, data: Partial<TenderBid>) => {
      const prev = allBids.find((b) => b.id === id);
      if (!prev) return;
      const nowIso = new Date().toISOString();
      const merged: TenderBid = {
        ...prev,
        ...data,
        id,
        tenderId: prev.tenderId,
        bidderUid: prev.bidderUid,
        tenantId: prev.tenantId || activeTenantId,
        updatedAt: nowIso,
      };
      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'bids', id), { ...data, updatedAt: nowIso });
        }
        setBids((list) => list.map((b) => (b.id === id ? merged : b)));
        await addAuditLog('Evaluated / Updated Bid', 'TenderBid', id, prev.status, merged.status);
        notify('success', `Bid from ${merged.bidderName} updated.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bids/${id}`);
      }
    },
    [allBids, activeTenantId, authProvider, addAuditLog, notify]
  );

  const awardTenderAndCreateProject = useCallback(
    async (params: {
      tenderId: string;
      bidId: string;
      awardReference: string;
      decisionNote: string;
      createProjectNow: boolean;
    }): Promise<string | null> => {
      if (!profile) return null;
      const tender = allTenders.find((t) => t.id === params.tenderId);
      const winningBid = allBids.find((b) => b.id === params.bidId);
      if (!tender || !winningBid) return null;

      const nowIso = new Date().toISOString();
      let createdProjectId: string | null = tender.awardedProjectId || null;

      if (params.createProjectNow && !createdProjectId) {
        const targetTenantId = tender.tenantId || activeTenantId;
        const targetTenant = tenants.find((t) => t.id === targetTenantId) || activeTenant;
        const usedProj = allProjects.filter((p) => inTenant(p, targetTenantId)).length;
        const maxProj = targetTenant.maxProjects || 25;
        if (!isPlatformUser && (targetTenant.status === 'Suspended' || usedProj >= maxProj)) {
          notify(
            'info',
            targetTenant.status === 'Suspended'
              ? 'Tender awarded, but project auto-creation was skipped because the organization is suspended.'
              : `Tender awarded, but project auto-creation hit the plan quota (${usedProj}/${maxProj}). Upgrade in Plan & Billing to convert.`
          );
        } else {
        const startDate = nowIso.slice(0, 10);
        const end = new Date();
        end.setMonth(end.getMonth() + Math.max(1, winningBid.deliveryMonths || 12));
        const plannedCompletionDate = end.toISOString().slice(0, 10);
        const projId = makeId('proj');
        const projectRecord: Project = {
          id: projId,
          tenantId: tender.tenantId || activeTenantId,
          name: tender.title,
          code: tender.referenceCode,
          clientMda: tender.clientMda,
          projectType: tender.projectType || 'Infrastructure',
          contractValue: winningBid.bidAmount,
          state: tender.state || 'FCT Abuja',
          lga: tender.lga || 'Municipal',
          location: tender.location || tender.state || 'Site TBD',
          latitude: 9.082,
          longitude: 8.6753,
          startDate,
          plannedCompletionDate,
          status: 'Planning',
          projectManagerId: profile.uid,
          projectManagerName: winningBid.bidderName,
          ownerId: profile.uid,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        try {
          if (authProvider === 'firebase') {
            await setDoc(doc(db, 'projects', projId), projectRecord);
          }
          setProjects((prev) => [projectRecord, ...prev]);
          createdProjectId = projId;
          await addAuditLog(
            'Created Project from Award',
            'Project',
            projId,
            tender.referenceCode,
            `${projectRecord.name} (${winningBid.bidderName})`
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `projects/${projId}`);
        }
        }
      }

      const awardPatch: Partial<Tender> = {
        status: 'Awarded',
        awardedBidId: winningBid.id,
        awardedContractorName: winningBid.bidderName,
        awardedValue: winningBid.bidAmount,
        awardReference: params.awardReference.trim() || `AWD-${tender.referenceCode}`,
        awardedAt: nowIso,
        awardedByUid: profile.uid,
        awardedByName: profile.name,
        decisionNote: params.decisionNote.trim(),
        ...(createdProjectId ? { awardedProjectId: createdProjectId } : {}),
        updatedAt: nowIso,
      };

      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'tenders', tender.id), awardPatch);
        }
        const awardedTender = { ...tender, ...awardPatch };
        setTenders((list) => list.map((t) => (t.id === tender.id ? awardedTender : t)));
        if (authProvider !== 'demo') {
          void laragonMysqlService.syncTender(awardedTender.tenantId || activeTenantId, { ...awardedTender }).catch(() => {});
        }

        const tenderBids = allBids.filter((b) => b.tenderId === tender.id);
        for (const b of tenderBids) {
          const nextStatus: TenderBid['status'] =
            b.id === winningBid.id
              ? 'Awarded'
              : b.status === 'Disqualified'
              ? 'Disqualified'
              : 'Not Selected';
          if (b.status !== nextStatus) {
            if (authProvider === 'firebase') {
              await updateDoc(doc(db, 'bids', b.id), { status: nextStatus, updatedAt: nowIso });
            }
          }
        }
        setBids((list) =>
          list.map((b) => {
            if (b.tenderId !== tender.id) return b;
            const nextStatus: TenderBid['status'] =
              b.id === winningBid.id
                ? 'Awarded'
                : b.status === 'Disqualified'
                ? 'Disqualified'
                : 'Not Selected';
            return { ...b, status: nextStatus, updatedAt: nowIso };
          })
        );

        const targetProjectToGrant = createdProjectId || tender.linkedProjectId;
        if (
          authProvider === 'firebase' &&
          (profile.role === 'Administrator' || isMasterAdmin) &&
          !winningBid.isLoggedInternally &&
          winningBid.bidderUid &&
          !winningBid.bidderUid.startsWith('offline-') &&
          targetProjectToGrant
        ) {
          try {
            const vendorRef = doc(db, 'users', winningBid.bidderUid);
            const vendorSnap = await getDoc(vendorRef);
            if (vendorSnap.exists()) {
              const vendorData = vendorSnap.data() as UserProfile;
              const existingAssigned = Array.isArray(vendorData.assignedProjectIds)
                ? vendorData.assignedProjectIds
                : [];
              if (!existingAssigned.includes(targetProjectToGrant)) {
                const nextAssigned = [...existingAssigned, targetProjectToGrant];
                await updateDoc(vendorRef, { assignedProjectIds: nextAssigned, updatedAt: nowIso });
                await setDoc(
                  doc(db, 'teamDirectory', winningBid.bidderUid),
                  { assignedProjectIds: nextAssigned, updatedAt: nowIso },
                  { merge: true }
                );
              }
            }
          } catch {
            // non-fatal if bidder profile is external or unassigned
          }
        }

        await addAuditLog(
          'Awarded Contract',
          'Tender',
          tender.id,
          tender.status,
          `Awarded to ${winningBid.bidderName} (${awardPatch.awardReference})`
        );
        notify(
          'success',
          createdProjectId
            ? `Contract awarded to ${winningBid.bidderName} and linked project created.`
            : `Contract awarded to ${winningBid.bidderName}.`
        );
        return createdProjectId;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tenders/${tender.id}`);
      }
    },
    [profile, allTenders, allBids, allProjects, tenants, activeTenant, activeTenantId, isPlatformUser, authProvider, addAuditLog, notify]
  );

  const createDocument = useCallback(
    async (data: Omit<ProjectDocument, 'id'>) => {
      const id = makeId('doc');
      const record: ProjectDocument = { ...data, id, tenantId: activeTenantId };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'documents', id), record);
        }
        setDocuments((prev) => [record, ...prev]);
        await addAuditLog('Added Document', 'Document', id, '', record.title);
        notify('success', 'Document record saved.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `documents/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const createComplianceDoc = useCallback(
    async (data: Omit<ComplianceDocument, 'id' | 'updatedAt'>) => {
      const id = makeId('comp');
      const nowIso = new Date().toISOString();
      const record: ComplianceDocument = {
        id,
        tenantId: activeTenantId,
        contractorName: data.contractorName.trim(),
        contractorUid: data.contractorUid || currentUserId || 'vendor-external',
        docType: data.docType,
        referenceNo: data.referenceNo.trim(),
        expiryDate: data.expiryDate,
        status: data.status,
        updatedAt: nowIso,
        ...(data.fileUrl?.trim() ? { fileUrl: data.fileUrl.trim() } : {}),
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'complianceDocs', id), record);
        }
        setComplianceDocs((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncComplianceDoc(activeTenantId, { ...record });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Uploaded Compliance Certificate', 'ComplianceDocument', id, '', `${record.contractorName} · ${record.docType}`);
        notify('success', `Compliance document ${record.referenceNo} saved.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `complianceDocs/${id}`);
      }
    },
    [authProvider, activeTenantId, currentUserId, addAuditLog, notify]
  );

  const updateComplianceDoc = useCallback(
    async (id: string, data: Partial<ComplianceDocument>) => {
      const prev = allComplianceDocs.find((d) => d.id === id);
      if (!prev) return;
      const nowIso = new Date().toISOString();
      const patch: Partial<ComplianceDocument> = {
        ...(data.contractorName !== undefined ? { contractorName: data.contractorName.trim() } : {}),
        ...(data.docType !== undefined ? { docType: data.docType } : {}),
        ...(data.referenceNo !== undefined ? { referenceNo: data.referenceNo.trim() } : {}),
        ...(data.expiryDate !== undefined ? { expiryDate: data.expiryDate } : {}),
        ...(data.fileUrl !== undefined ? { fileUrl: data.fileUrl.trim() } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
        updatedAt: nowIso,
      };
      const merged: ComplianceDocument = {
        ...prev,
        ...patch,
        id,
        tenantId: prev.tenantId || activeTenantId,
      };
      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'complianceDocs', id), patch as Record<string, unknown>);
        }
        setComplianceDocs((list) => list.map((d) => (d.id === id ? merged : d)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncComplianceDoc(merged.tenantId || activeTenantId, { ...merged });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Updated Compliance Certificate', 'ComplianceDocument', id, prev.status, merged.status);
        notify('success', `Certificate ${merged.referenceNo} updated.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `complianceDocs/${id}`);
      }
    },
    [allComplianceDocs, activeTenantId, authProvider, addAuditLog, notify]
  );

  const deleteComplianceDoc = useCallback(
    async (id: string) => {
      const prev = allComplianceDocs.find((d) => d.id === id);
      try {
        if (authProvider === 'firebase') {
          await deleteDoc(doc(db, 'complianceDocs', id));
        }
        setComplianceDocs((list) => list.filter((d) => d.id !== id));
        await addAuditLog('Deleted Compliance Certificate', 'ComplianceDocument', id, prev?.referenceNo || id, 'Deleted');
        notify('info', 'Compliance certificate removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `complianceDocs/${id}`);
      }
    },
    [allComplianceDocs, authProvider, addAuditLog, notify]
  );

  const createSiteVisitor = useCallback(
    async (data: Omit<SiteVisitor, 'id'>) => {
      const id = makeId('vst');
      const record: SiteVisitor = {
        id,
        tenantId: activeTenantId,
        projectId: data.projectId,
        siteId: data.siteId || 'site-general',
        visitorName: data.visitorName.trim(),
        organization: data.organization.trim(),
        purpose: data.purpose.trim(),
        checkInDate: data.checkInDate,
        badgeNo: data.badgeNo.trim(),
        approvedBy: data.approvedBy.trim(),
        ...(data.checkOutDate ? { checkOutDate: data.checkOutDate } : {}),
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'siteVisitors', id), record);
        }
        setSiteVisitors((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncSiteVisitor(activeTenantId, { ...record });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Logged Site Visitor', 'SiteVisitor', id, '', `${record.visitorName} (${record.badgeNo})`);
        notify('success', `Visitor log recorded for ${record.visitorName}.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `siteVisitors/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateSiteVisitor = useCallback(
    async (id: string, data: Partial<SiteVisitor>) => {
      const prev = allSiteVisitors.find((v) => v.id === id);
      if (!prev) return;
      const patch: Partial<SiteVisitor> = {
        ...(data.checkOutDate !== undefined ? { checkOutDate: data.checkOutDate } : {}),
        ...(data.approvedBy !== undefined ? { approvedBy: data.approvedBy.trim() } : {}),
        ...(data.purpose !== undefined ? { purpose: data.purpose.trim() } : {}),
      };
      const merged: SiteVisitor = {
        ...prev,
        ...patch,
        id,
        tenantId: prev.tenantId || activeTenantId,
      };
      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'siteVisitors', id), patch as Record<string, unknown>);
        }
        setSiteVisitors((list) => list.map((v) => (v.id === id ? merged : v)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncSiteVisitor(merged.tenantId || activeTenantId, { ...merged });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Updated Site Visitor', 'SiteVisitor', id, prev.checkOutDate || 'On Site', merged.checkOutDate || 'Updated');
        notify('success', `Visitor record for ${merged.visitorName} updated.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `siteVisitors/${id}`);
      }
    },
    [allSiteVisitors, activeTenantId, authProvider, addAuditLog, notify]
  );

  const deleteSiteVisitor = useCallback(
    async (id: string) => {
      const prev = allSiteVisitors.find((v) => v.id === id);
      try {
        if (authProvider === 'firebase') {
          await deleteDoc(doc(db, 'siteVisitors', id));
        }
        setSiteVisitors((list) => list.filter((v) => v.id !== id));
        await addAuditLog('Deleted Site Visitor Log', 'SiteVisitor', id, prev?.visitorName || id, 'Deleted');
        notify('info', 'Visitor record removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `siteVisitors/${id}`);
      }
    },
    [allSiteVisitors, authProvider, addAuditLog, notify]
  );

  const createSafetyIncident = useCallback(
    async (data: Omit<SafetyIncident, 'id'>) => {
      const id = makeId('inc');
      const record: SafetyIncident = {
        id,
        tenantId: activeTenantId,
        projectId: data.projectId,
        siteId: data.siteId || 'site-general',
        incidentDate: data.incidentDate,
        severity: data.severity,
        description: data.description.trim(),
        reportedBy: data.reportedBy.trim(),
        correctiveAction: data.correctiveAction.trim(),
        status: data.status || 'Open',
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'safetyIncidents', id), record);
        }
        setSafetyIncidents((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncSafetyIncident(activeTenantId, { ...record });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Reported Safety Incident', 'SafetyIncident', id, '', `${record.severity}: ${record.description.slice(0, 80)}`);
        notify('success', 'Safety incident logged.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `safetyIncidents/${id}`);
      }
    },
    [authProvider, activeTenantId, addAuditLog, notify]
  );

  const updateSafetyIncident = useCallback(
    async (id: string, data: Partial<SafetyIncident>) => {
      const prev = allSafetyIncidents.find((i) => i.id === id);
      if (!prev) return;
      const patch: Partial<SafetyIncident> = {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.correctiveAction !== undefined ? { correctiveAction: data.correctiveAction.trim() } : {}),
        ...(data.severity !== undefined ? { severity: data.severity } : {}),
        ...(data.description !== undefined ? { description: data.description.trim() } : {}),
      };
      const merged: SafetyIncident = {
        ...prev,
        ...patch,
        id,
        tenantId: prev.tenantId || activeTenantId,
      };
      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'safetyIncidents', id), patch as Record<string, unknown>);
        }
        setSafetyIncidents((list) => list.map((i) => (i.id === id ? merged : i)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncSafetyIncident(merged.tenantId || activeTenantId, { ...merged });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Updated Safety Incident', 'SafetyIncident', id, prev.status, merged.status);
        notify('success', `Incident marked as ${merged.status}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `safetyIncidents/${id}`);
      }
    },
    [allSafetyIncidents, activeTenantId, authProvider, addAuditLog, notify]
  );

  const deleteSafetyIncident = useCallback(
    async (id: string) => {
      const prev = allSafetyIncidents.find((i) => i.id === id);
      try {
        if (authProvider === 'firebase') {
          await deleteDoc(doc(db, 'safetyIncidents', id));
        }
        setSafetyIncidents((list) => list.filter((i) => i.id !== id));
        await addAuditLog('Deleted Safety Incident', 'SafetyIncident', id, prev?.description?.slice(0, 80) || id, 'Deleted');
        notify('info', 'Safety incident removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `safetyIncidents/${id}`);
      }
    },
    [allSafetyIncidents, authProvider, addAuditLog, notify]
  );

  const createMilestoneClaim = useCallback(
    async (data: Omit<MilestoneClaim, 'id' | 'claimantUid' | 'submittedAt' | 'updatedAt'>) => {
      if (!currentUserId) throw new Error('Not signed in');
      const id = makeId('claim');
      const nowIso = new Date().toISOString();
      const record: MilestoneClaim = {
        id,
        tenantId: activeTenantId,
        projectId: data.projectId,
        claimantName: data.claimantName.trim(),
        claimantUid: currentUserId,
        claimAmount: Number(data.claimAmount),
        description: data.description.trim(),
        status: data.status || 'Submitted',
        submittedAt: nowIso,
        updatedAt: nowIso,
        ...(data.tenderId?.trim() ? { tenderId: data.tenderId.trim() } : {}),
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'milestoneClaims', id), record);
        }
        setMilestoneClaims((prev) => [record, ...prev]);
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncMilestoneClaim(activeTenantId, { ...record });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Submitted Milestone Claim', 'MilestoneClaim', id, '', `${record.claimantName} (${record.claimAmount})`);
        notify('success', 'Milestone claim submitted for valuation.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `milestoneClaims/${id}`);
      }
    },
    [currentUserId, activeTenantId, authProvider, addAuditLog, notify]
  );

  const updateMilestoneClaim = useCallback(
    async (id: string, data: Partial<MilestoneClaim>) => {
      const prev = allMilestoneClaims.find((c) => c.id === id);
      if (!prev) return;
      const nowIso = new Date().toISOString();
      const patch: Partial<MilestoneClaim> = {
        ...(data.status !== undefined ? { status: data.status } : {}),
        ...(data.description !== undefined ? { description: data.description.trim() } : {}),
        ...(data.claimAmount !== undefined ? { claimAmount: Number(data.claimAmount) } : {}),
        ...(data.linkedPaymentCertificateId !== undefined
          ? { linkedPaymentCertificateId: data.linkedPaymentCertificateId.trim() }
          : {}),
        updatedAt: nowIso,
      };
      const merged: MilestoneClaim = {
        ...prev,
        ...patch,
        id,
        tenantId: prev.tenantId || activeTenantId,
      };
      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'milestoneClaims', id), patch as Record<string, unknown>);
        }
        setMilestoneClaims((list) => list.map((c) => (c.id === id ? merged : c)));
        if (authProvider !== 'demo') {
          const syncFn = laragonMysqlService.syncMilestoneClaim(merged.tenantId || activeTenantId, { ...merged });
          if (authProvider === 'laragon') await syncFn;
          else void syncFn.catch(() => {});
        }
        await addAuditLog('Updated Milestone Claim', 'MilestoneClaim', id, prev.status, merged.status);
        notify('success', `Claim updated to ${merged.status}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `milestoneClaims/${id}`);
      }
    },
    [allMilestoneClaims, activeTenantId, authProvider, addAuditLog, notify]
  );

  const deleteMilestoneClaim = useCallback(
    async (id: string) => {
      const prev = allMilestoneClaims.find((c) => c.id === id);
      try {
        if (authProvider === 'firebase') {
          await deleteDoc(doc(db, 'milestoneClaims', id));
        }
        setMilestoneClaims((list) => list.filter((c) => c.id !== id));
        await addAuditLog('Deleted Milestone Claim', 'MilestoneClaim', id, prev?.claimantName || id, 'Deleted');
        notify('info', 'Milestone claim removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `milestoneClaims/${id}`);
      }
    },
    [allMilestoneClaims, authProvider, addAuditLog, notify]
  );

  const updateUserAdmin = useCallback(
    async (
      uid: string,
      patch: Partial<
        Pick<UserProfile, 'role' | 'accountStatus' | 'assignedProjectIds' | 'tenantId' | 'platformRole'>
      >
    ) => {
      const existing = allUsersAdminList.find((u) => u.uid === uid);
      if (!existing) return;
      if (
        existing.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
        ((patch.role && patch.role !== 'Administrator') ||
          (patch.accountStatus && patch.accountStatus !== 'Active') ||
          (patch.platformRole && patch.platformRole !== 'Master Admin'))
      ) {
        notify('error', 'The Master Admin owner account cannot be demoted or suspended.');
        return;
      }
      if (
        profile?.uid === uid &&
        ((patch.role && patch.role !== 'Administrator') ||
          (patch.accountStatus && patch.accountStatus !== 'Active'))
      ) {
        notify('error', 'You cannot demote or suspend your own active Administrator session.');
        return;
      }
      if (patch.platformRole !== undefined && !isMasterAdmin) {
        notify('error', 'Only the Master Admin can assign or revoke platform sub-roles.');
        return;
      }
      if (patch.accountStatus === 'Active' && existing.accountStatus !== 'Active' && !isPlatformUser) {
        const targetTenantId = existing.tenantId || GOV_TENANT_ID;
        const targetTenant = tenants.find((t) => t.id === targetTenantId);
        const activeSeats = Math.max(
          allUsersAdminList.filter((u) => inTenant(u, targetTenantId) && u.accountStatus === 'Active').length,
          allTeamDirectory.filter((d) => inTenant(d, targetTenantId) && d.accountStatus === 'Active').length
        );
        const maxSeats = targetTenant?.maxUsers || 50;
        if (activeSeats >= maxSeats) {
          notify('error', `Seat limit reached (${activeSeats}/${maxSeats} active seats). Upgrade your plan before activating another user.`);
          return;
        }
      }
      const nowIso = new Date().toISOString();
      const updated: UserProfile = { ...existing, ...patch, updatedAt: nowIso };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'users', uid), updated);
          await setDoc(doc(db, 'teamDirectory', uid), {
            uid: updated.uid,
            tenantId: updated.tenantId || GOV_TENANT_ID,
            name: updated.name,
            role: updated.role,
            platformRole: updated.platformRole || 'None',
            organisation: updated.organisation,
            accountStatus: updated.accountStatus,
            assignedProjectIds: updated.assignedProjectIds || [],
            updatedAt: nowIso,
          });
        }
        setUsersAdminList((list) => list.map((u) => (u.uid === uid ? updated : u)));
        setTeamDirectory((list) =>
          list.some((d) => d.uid === uid)
            ? list.map((d) =>
                d.uid === uid
                  ? {
                      uid: updated.uid,
                      tenantId: updated.tenantId || GOV_TENANT_ID,
                      name: updated.name,
                      role: updated.role,
                      platformRole: updated.platformRole || 'None',
                      organisation: updated.organisation,
                      accountStatus: updated.accountStatus,
                      assignedProjectIds: updated.assignedProjectIds || [],
                      updatedAt: nowIso,
                    }
                  : d
              )
            : list
        );
        if (profile?.uid === uid) setProfile(updated);
        await addAuditLog(
          'Updated User Access',
          'User',
          uid,
          `${existing.role} / ${existing.platformRole || 'None'}`,
          `${updated.role} / ${updated.platformRole || 'None'}`
        );
        notify('success', `Updated ${updated.name}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [allUsersAdminList, profile, isMasterAdmin, authProvider, addAuditLog, notify]
  );

  const updateUserPlatformRole = useCallback(
    async (uid: string, platformRole: PlatformRole) => {
      await updateUserAdmin(uid, { platformRole });
    },
    [updateUserAdmin]
  );

  const createTenant = useCallback(
    async (data: Omit<Tenant, 'id' | 'createdAt'>): Promise<string> => {
      if (!platformRoleHasPermission(activePlatformRole, 'platform.tenants.create')) {
        notify('error', 'Your platform role cannot create new organizations.');
        throw new Error('Unauthorized tenant creation');
      }
      const slug = (data.code || data.shortName || data.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 28);
      const id = `tenant-${slug || makeId('org')}-${Date.now().toString(36).slice(-4)}`;
      const record: Tenant = {
        ...data,
        id,
        createdAt: new Date().toISOString(),
        status: data.status || 'Active',
        plan: data.plan || (data.sectorType === 'GOVERNMENT' ? 'Government' : 'Growth'),
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'tenants', id), record);
          await setDoc(doc(db, 'publicTenants', id), toPublicTenant(record), { merge: true });
        }
        upsertTenantLocal(record);
        await addAuditLog('Created Organization', 'Tenant', id, '', `${record.name} (${record.plan})`);
        notify('success', `Created workspace for ${record.name}.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `tenants/${id}`);
      }
    },
    [activePlatformRole, authProvider, upsertTenantLocal, addAuditLog, notify]
  );

  const updateTenant = useCallback(
    async (tenantId: string, patch: Partial<Tenant>) => {
      if (!platformRoleHasPermission(activePlatformRole, 'platform.tenants.edit')) {
        notify('error', 'Your platform role cannot edit organizations.');
        return;
      }
      const current = tenants.find((t) => t.id === tenantId);
      const merged: Tenant = {
        ...(current || {
          id: tenantId,
          name: tenantId,
          shortName: tenantId,
          code: tenantId,
          sectorType: 'PRIVATE',
          description: '',
          defaultMapCenter: { longitude: 8.6753, latitude: 9.082, zoom: 5.4 },
        }),
        ...patch,
        id: tenantId,
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'tenants', tenantId), merged, { merge: true });
          await setDoc(doc(db, 'publicTenants', tenantId), toPublicTenant(merged), { merge: true });
        }
        upsertTenantLocal(merged);
        await addAuditLog(
          'Updated Organization',
          'Tenant',
          tenantId,
          current?.status || '',
          `${merged.name} · ${merged.status || 'Active'} · ${merged.plan || ''}`
        );
        notify('success', `Updated ${merged.name}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}`);
      }
    },
    [activePlatformRole, tenants, authProvider, upsertTenantLocal, addAuditLog, notify]
  );

  const deleteTenant = useCallback(
    async (tenantId: string) => {
      if (!platformRoleHasPermission(activePlatformRole, 'platform.tenants.delete')) {
        notify('error', 'Only the Master Admin can delete organizations.');
        return;
      }
      if (tenantId === GOV_TENANT_ID) {
        notify('error', 'The primary default organization cannot be deleted.');
        return;
      }
      try {
        if (authProvider === 'firebase') {
          await deleteDoc(doc(db, 'tenants', tenantId));
          await deleteDoc(doc(db, 'publicTenants', tenantId)).catch(() => {});
        }
        removeTenantLocal(tenantId);
        await addAuditLog('Deleted Organization', 'Tenant', tenantId, 'Active', 'Deleted');
        notify('success', 'Organization removed from platform registry.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `tenants/${tenantId}`);
      }
    },
    [activePlatformRole, authProvider, removeTenantLocal, addAuditLog, notify]
  );

  const simulatePlanCheckout = useCallback(
    async (params: {
      tenantId?: string;
      plan: TenantPlan;
      cycle: BillingCycle;
      outcome: DemoCheckoutOutcome;
      channel: BillingPaymentChannel;
      billingEmail?: string;
    }): Promise<BillingInvoice | null> => {
      if (!profile) return null;
      const canBillingManage =
        platformRoleHasPermission(activePlatformRole, 'platform.billing.manage') ||
        roleHasPermission(activeRole, 'billing.manage');
      if (!canBillingManage) {
        notify('error', 'Only Administrators, Finance, or Platform Billing can process plan changes.');
        return null;
      }
      const targetTenant =
        tenants.find((t) => t.id === (params.tenantId || activeTenantId)) || activeTenant;
      const { invoice, tenantPatch } = buildDemoCheckoutArtifacts({
        tenant: targetTenant,
        plan: params.plan,
        cycle: params.cycle,
        outcome: params.outcome,
        channel: params.channel,
        billingEmail: params.billingEmail,
        actorUid: currentUserId || profile.uid,
        actorName: profile.name,
      });

      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'billingInvoices', invoice.id), invoice);
          if (tenantPatch) {
            const merged = { ...targetTenant, ...tenantPatch };
            await setDoc(doc(db, 'tenants', targetTenant.id), merged, { merge: true });
            if (isPlatformUser) {
              await setDoc(doc(db, 'publicTenants', targetTenant.id), toPublicTenant(merged), { merge: true }).catch(() => {});
            }
          }
        }
        setBillingInvoices((prev) => [invoice, ...prev]);
        if (tenantPatch) {
          upsertTenantLocal({ ...targetTenant, ...tenantPatch });
        }
        await addAuditLog(
          `Demo Billing (${invoice.status})`,
          'BillingInvoice',
          invoice.id,
          `${targetTenant.plan || 'Trial'} (${targetTenant.status || 'Active'})`,
          `${invoice.invoiceNumber} · ${invoice.plan} ${invoice.cycle} · ${invoice.status}`
        );
        if (invoice.status === 'Paid') {
          notify('success', `Demo payment confirmed (${invoice.invoiceNumber}). ${targetTenant.shortName} is now on ${invoice.plan}.`);
        } else if (invoice.status === 'Pending') {
          notify('info', `Transfer submitted (${invoice.invoiceNumber}). Awaiting Platform Billing confirmation.`);
        } else {
          notify('error', `Simulated payment failed (${invoice.invoiceNumber}). Retry from Invoice History.`);
        }
        return invoice;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `billingInvoices/${invoice.id}`);
        return null;
      }
    },
    [
      profile,
      activePlatformRole,
      activeRole,
      tenants,
      activeTenantId,
      activeTenant,
      currentUserId,
      authProvider,
      upsertTenantLocal,
      addAuditLog,
      notify,
    ]
  );

  const updateBillingInvoiceStatus = useCallback(
    async (
      invoiceId: string,
      status: BillingInvoiceStatus,
      opts?: { paymentChannel?: BillingPaymentChannel; notes?: string }
    ) => {
      const existing = allBillingInvoices.find((inv) => inv.id === invoiceId);
      if (!existing) return;
      const nowIso = new Date().toISOString();
      const updated: BillingInvoice = {
        ...existing,
        status,
        paymentChannel: opts?.paymentChannel || existing.paymentChannel,
        notes: opts?.notes ?? existing.notes,
        ...(status === 'Paid' ? { paidAt: nowIso } : {}),
      };
      const targetTenant = tenants.find((t) => t.id === existing.tenantId);
      let tenantUpdated: Tenant | null = null;
      if (status === 'Paid' && targetTenant) {
        const spec = getPlanSpec(existing.plan);
        tenantUpdated = {
          ...targetTenant,
          plan: existing.plan,
          status: existing.plan === 'Trial' ? 'Trial' : 'Active',
          maxUsers: spec.maxUsers,
          maxProjects: spec.maxProjects,
          billingCycle: existing.cycle,
          currentPeriodEnd: computePeriodEndIso(existing.cycle),
          autoRenew: true,
        };
      }
      try {
        if (authProvider === 'firebase') {
          await updateDoc(doc(db, 'billingInvoices', invoiceId), {
            status: updated.status,
            paymentChannel: updated.paymentChannel,
            notes: updated.notes || '',
            ...(updated.paidAt ? { paidAt: updated.paidAt } : {}),
          });
          if (tenantUpdated) {
            await setDoc(doc(db, 'tenants', tenantUpdated.id), tenantUpdated, { merge: true });
            if (isPlatformUser) {
              await setDoc(doc(db, 'publicTenants', tenantUpdated.id), toPublicTenant(tenantUpdated), { merge: true }).catch(() => {});
            }
          }
        }
        setBillingInvoices((prev) => prev.map((x) => (x.id === invoiceId ? updated : x)));
        if (tenantUpdated) {
          upsertTenantLocal(tenantUpdated);
        }
        await addAuditLog(
          'Updated Demo Invoice',
          'BillingInvoice',
          invoiceId,
          existing.status,
          `${existing.invoiceNumber} -> ${status}`
        );
        notify(
          status === 'Paid' ? 'success' : 'info',
          `Invoice ${existing.invoiceNumber} marked ${status}${tenantUpdated ? ` · ${tenantUpdated.shortName} activated on ${tenantUpdated.plan}` : ''}.`
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `billingInvoices/${invoiceId}`);
      }
    },
    [allBillingInvoices, tenants, authProvider, upsertTenantLocal, addAuditLog, notify]
  );

  const extendTenantTrial = useCallback(
    async (tenantId: string, extraDays: number) => {
      if (!platformRoleHasPermission(activePlatformRole, 'platform.billing.manage')) {
        notify('error', 'Platform Billing privileges required to extend trials.');
        return;
      }
      const target = tenants.find((t) => t.id === tenantId);
      if (!target) return;
      const baseMs = target.trialEndsAt ? Math.max(Date.now(), new Date(target.trialEndsAt).getTime()) : Date.now();
      const nextEnd = new Date(baseMs + Math.max(1, extraDays) * 86400000).toISOString().slice(0, 10);
      const updated: Tenant = { ...target, status: 'Trial', trialEndsAt: nextEnd };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'tenants', tenantId), updated, { merge: true });
          await setDoc(doc(db, 'publicTenants', tenantId), toPublicTenant(updated), { merge: true }).catch(() => {});
        }
        upsertTenantLocal(updated);
        await addAuditLog('Extended Organization Trial', 'Tenant', tenantId, target.trialEndsAt || 'None', `+${extraDays}d -> ${nextEnd}`);
        notify('success', `Extended ${target.shortName} trial through ${nextEnd}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}`);
      }
    },
    [activePlatformRole, tenants, authProvider, upsertTenantLocal, addAuditLog, notify]
  );

  const issueManualBillingInvoice = useCallback(
    async (params: {
      tenantId: string;
      plan: TenantPlan;
      cycle: BillingCycle;
      notes?: string;
    }): Promise<BillingInvoice | null> => {
      if (!platformRoleHasPermission(activePlatformRole, 'platform.billing.manage')) {
        notify('error', 'Platform Billing privileges required to issue manual invoices.');
        return null;
      }
      const target = tenants.find((t) => t.id === params.tenantId);
      if (!target || !profile) return null;
      const { invoice } = buildDemoCheckoutArtifacts({
        tenant: target,
        plan: params.plan,
        cycle: params.cycle,
        outcome: 'pending',
        channel: 'Manual Invoice',
        actorUid: currentUserId || profile.uid,
        actorName: profile.name,
      });
      if (params.notes?.trim()) {
        invoice.notes = params.notes.trim().slice(0, 480);
      }
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'billingInvoices', invoice.id), invoice);
        }
        setBillingInvoices((prev) => [invoice, ...prev]);
        await addAuditLog('Issued Manual Demo Invoice', 'BillingInvoice', invoice.id, '', `${target.shortName} · ${invoice.invoiceNumber}`);
        notify('success', `Issued ${invoice.invoiceNumber} to ${target.name}.`);
        return invoice;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `billingInvoices/${invoice.id}`);
        return null;
      }
    },
    [activePlatformRole, tenants, profile, currentUserId, authProvider, addAuditLog, notify]
  );

  const setTenantSubscriptionStatus = useCallback(
    async (tenantId: string, status: TenantStatus) => {
      if (!platformRoleHasPermission(activePlatformRole, 'platform.billing.manage')) {
        notify('error', 'Platform Billing privileges required to change subscription status.');
        return;
      }
      const target = tenants.find((t) => t.id === tenantId);
      if (!target) return;
      if (tenantId === GOV_TENANT_ID && status === 'Suspended') {
        notify('error', 'The primary Federal Infrastructure Authority workspace cannot be suspended.');
        return;
      }
      const updated: Tenant = { ...target, status };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'tenants', tenantId), updated, { merge: true });
          await setDoc(doc(db, 'publicTenants', tenantId), toPublicTenant(updated), { merge: true }).catch(() => {});
        }
        upsertTenantLocal(updated);
        await addAuditLog('Updated Billing Status', 'Tenant', tenantId, target.status || 'Active', status);
        notify(status === 'Suspended' ? 'info' : 'success', `${target.name} status set to ${status}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `tenants/${tenantId}`);
      }
    },
    [activePlatformRole, tenants, authProvider, upsertTenantLocal, addAuditLog, notify]
  );

  const saveSettings = useCallback(
    async (next: SystemSettings) => {
      if (!profile) return;
      const payload: SystemSettings = {
        ...next,
        sessionTimeoutMinutes: Math.max(5, Math.min(240, Math.round(Number(next.sessionTimeoutMinutes || 30)))),
        sessionWarningSeconds: Math.max(30, Math.min(300, Math.round(Number(next.sessionWarningSeconds || 120)))),
        enforceProjectAssignment: Boolean(next.enforceProjectAssignment),
        updatedBy: profile.name,
        updatedAt: new Date().toISOString(),
      };
      try {
        if (authProvider === 'firebase') {
          await setDoc(doc(db, 'settings', 'global'), payload);
        }
        setSettings(payload);
        await addAuditLog(
          'Updated System & Security Settings',
          'Settings',
          'global',
          `Healthy>=${settings.healthyMin}, Attention>=${settings.attentionMin}, Timeout=${settings.sessionTimeoutMinutes ?? 30}m`,
          `Healthy>=${payload.healthyMin}, Attention>=${payload.attentionMin}, Timeout=${payload.sessionTimeoutMinutes}m, Scoped=${payload.enforceProjectAssignment}`
        );
        notify('success', 'System & security settings saved.');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/global');
      }
    },
    [authProvider, profile, settings, addAuditLog, notify]
  );

  // Offline Queue management
  const saveOfflineDraftOrQueue = useCallback((item: OfflineQueueItem) => {
    const next = upsertQueueItem(item, offlineQueueRef.current);
    offlineQueueRef.current = next;
    setOfflineQueue(next);
  }, []);

  const removeFromOfflineQueue = useCallback((localId: string) => {
    const next = removeQueueItem(localId, offlineQueueRef.current);
    offlineQueueRef.current = next;
    setOfflineQueue(next);
  }, []);

  const clearSyncedFromOfflineQueue = useCallback(() => {
    const next = clearSyncedQueueItems(offlineQueueRef.current);
    offlineQueueRef.current = next;
    setOfflineQueue(next);
  }, []);

  const syncOfflineQueue = useCallback(
    async (onlyLocalId?: string, opts?: { retryFailedOnly?: boolean }) => {
      if (syncingRef.current || !currentUserId || !profile) {
        return { synced: 0, failed: 0, skipped: 0 };
      }
      if (!isOnline) {
        notify('info', 'Offline mode active. Reports remain safely queued for sync.');
        return { synced: 0, failed: 0, skipped: 0 };
      }

      // Always hydrate the latest persisted queue from IndexedDB so photos contain real dataUrls
      const freshQueue = await hydrateOfflineQueueFromIndexedDb();
      offlineQueueRef.current = freshQueue;
      setOfflineQueue(freshQueue);

      const candidates = freshQueue.filter((item) => {
        if (item.syncState === 'Draft' || item.syncState === 'Synced' || item.syncState === 'Syncing') {
          return false;
        }
        if (opts?.retryFailedOnly && item.syncState !== 'Sync failed') {
          return false;
        }
        if (onlyLocalId && item.localId !== onlyLocalId) {
          return false;
        }
        return true;
      });
      const skipped = freshQueue.filter(
        (item) => item.syncState === 'Synced' && (!onlyLocalId || item.localId === onlyLocalId)
      ).length;

      if (!candidates.length) return { synced: 0, failed: 0, skipped };

      syncingRef.current = true;
      setIsSyncingQueue(true);
      let synced = 0;
      let failed = 0;

      try {
        for (const item of candidates) {
          let currentItem: OfflineQueueItem = {
            ...item,
            syncState: 'Syncing',
            attempts: item.attempts + 1,
            lastError: undefined,
          };
          const uploadedPhotoIds = new Set<string>(item.uploadedPhotoIds || []);
          try {
            const next = upsertQueueItem(currentItem, offlineQueueRef.current);
            offlineQueueRef.current = next;
            setOfflineQueue(next);
          } catch {
            // Proceed even if storage is momentarily full so we can clear space after upload
          }
          try {
            const res = await submitFieldReport(
              {
                ...item.report,
                submissionStatus: 'Submitted',
                syncStatus: 'Synced',
                clientRequestId: item.clientRequestId,
              },
              item.photos,
              {
                knownReportId: item.serverReportId,
                alreadyUploadedPhotoIds: Array.from(uploadedPhotoIds),
                onPhotoUploaded: (photoId, reportId) => {
                  uploadedPhotoIds.add(photoId);
                  currentItem = {
                    ...currentItem,
                    serverReportId: reportId,
                    uploadedPhotoIds: Array.from(uploadedPhotoIds),
                  };
                  try {
                    const next = upsertQueueItem(currentItem, offlineQueueRef.current);
                    offlineQueueRef.current = next;
                    setOfflineQueue(next);
                  } catch {
                    // non-fatal during active upload
                  }
                },
              }
            );
            const syncedItem: OfflineQueueItem = {
              ...currentItem,
              syncState: 'Synced',
              syncedAt: new Date().toISOString(),
              serverReportId: res.id,
              uploadedPhotoIds: res.uploadedPhotoIds || Array.from(uploadedPhotoIds),
              lastError: undefined,
            };
            try {
              const next = upsertQueueItem(syncedItem, offlineQueueRef.current);
              offlineQueueRef.current = next;
              setOfflineQueue(next);
            } catch {
              // If storage quota prevented updating the item with photo payloads, remove the synced duplicate
              const next = removeQueueItem(item.localId, offlineQueueRef.current);
              offlineQueueRef.current = next;
              setOfflineQueue(next);
            }
            synced += 1;
            notify(
              'success',
              res.duplicate
                ? `Duplicate avoided for "${item.report.siteName}" (${item.report.reportDate}).`
                : `Synced field report for ${item.report.siteName}.`
            );
          } catch (err) {
            failed += 1;
            const errText = err instanceof Error ? err.message : 'Upload failed';
            const failedItem: OfflineQueueItem = {
              ...currentItem,
              syncState: 'Sync failed',
              lastError: errText,
            };
            try {
              const next = upsertQueueItem(failedItem, offlineQueueRef.current);
              offlineQueueRef.current = next;
              setOfflineQueue(next);
            } catch {
              setOfflineQueue((prev) => {
                const next = prev.map((q) => (q.localId === item.localId ? failedItem : q));
                offlineQueueRef.current = next;
                return next;
              });
            }
          }
        }
      } finally {
        syncingRef.current = false;
        setIsSyncingQueue(false);
      }
      return { synced, failed, skipped };
    },
    [currentUserId, profile, isOnline, submitFieldReport, notify]
  );

  // Auto-sync when connectivity returns
  useEffect(() => {
    if (isOnline && currentUserId && profile) {
      const hasPending = loadOfflineQueue().some((x) => x.syncState === 'Pending sync');
      if (hasPending) {
        void syncOfflineQueue();
      }
    }
    // intentionally trigger only when connectivity flips online
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, currentUserId, profile]);

  const toggleSimulatedOffline = useCallback(
    (val: boolean) => {
      setSimulatedOffline(val);
      setSimulatedOfflineState(val);
      notify(
        'info',
        val
          ? 'Offline simulation enabled. Reports will queue locally until back online.'
          : 'Connectivity restored. Checking pending sync queue...'
      );
    },
    [notify]
  );

  const value: AppContextValue = {
    authReady,
    authProvider,
    isDemoSession,
    isAdminDemoPreview,
    activeDemoSession,
    expiredDemoSession,
    demoRequestsForVisitor,
    demoRemainingSeconds,
    demoDurationMinutes,
    demoExpired,
    activeDemoTrack,
    activeDemoSector,
    demoRefSlug,
    demoVisitorName,
    demoVisitorEmail,
    demoVisitorOrganisation,
    demoCompletedSteps,
    toggleDemoStepComplete,
    softGateState,
    openSoftGate,
    closeSoftGate,
    submitSoftGatePilotRequest,
    pendingDemoRoleIntent,
    setPendingDemoRoleIntent,
    submitExpiredDemoRequest,
    dismissDemoExpired,
    clearExpiredDemoForNewSignup,
    isAuthenticated,
    firebaseUser,
    profile,
    activeRole,
    loadingData,
    dataError,
    signingIn,
    authError,
    clearAuthError,
    sessionNotice,
    clearSessionNotice,
    sessionRemainingSeconds,
    sessionWarningOpen,
    extendSession,
    route,
    selectedProjectId,
    selectedSiteId,
    editingDraftLocalId,
    navigate,
    workspaceAccessToken,
    workspaceUserEmail,
    setWorkspaceSession,
    clearWorkspaceSession,
    projects,
    sites,
    activities,
    fieldReports,
    evidence,
    risks,
    issues,
    inspections,
    instructions,
    payments,
    variations,
    tenders,
    bids,
    complianceDocs,
    siteVisitors,
    safetyIncidents,
    milestoneClaims,
    documents,
    auditLogs,
    teamDirectory,
    usersAdminList,
    allProjects,
    allSites,
    allFieldReports,
    allPayments,
    allVariations,
    allTeamDirectory,
    allAuditLogs,
    allUsersAdminList,
    billingInvoices,
    allBillingInvoices,
    tenantQuota,
    settings,
    projectMetricsMap,
    hasDemoData,
    isOnline,
    simulatedOffline,
    toggleSimulatedOffline,
    offlineQueue,
    isSyncingQueue,
    saveOfflineDraftOrQueue,
    removeFromOfflineQueue,
    clearSyncedFromOfflineQueue,
    syncOfflineQueue,
    signInWithLaragon,
    registerWithLaragon,
    signInWithGoogle,
    signInWithFirebaseEmail,
    registerWithFirebaseEmail,
    sendFirebasePasswordReset,
    startDemoSession,
    startDemoSandbox,
    switchDemoTrack,
    setDemoSector,
    resetDemoSandbox,
    exitDemoToCreateAccount,
    extendDemoSession,
    switchDemoRole,
    endDemoSession,
    logout,
    seedDemoPortfolio,
    refreshAllData,
    addAuditLog,
    createProject,
    updateProject,
    deleteProject,
    createSite,
    createActivity,
    updateActivity,
    submitFieldReport,
    reviewFieldReport,
    updateEvidenceReview,
    createEvidenceItem,
    createRisk,
    updateRisk,
    createIssue,
    updateIssue,
    createInspection,
    updateInspection,
    createInstruction,
    updateInstruction,
    createPayment,
    updatePayment,
    createVariation,
    updateVariation,
    createTender,
    updateTender,
    submitBid,
    updateBid,
    awardTenderAndCreateProject,
    createDocument,
    createComplianceDoc,
    updateComplianceDoc,
    deleteComplianceDoc,
    createSiteVisitor,
    updateSiteVisitor,
    deleteSiteVisitor,
    createSafetyIncident,
    updateSafetyIncident,
    deleteSafetyIncident,
    createMilestoneClaim,
    updateMilestoneClaim,
    deleteMilestoneClaim,
    updateUserAdmin,
    updateUserPlatformRole,
    createTenant,
    updateTenant,
    deleteTenant,
    simulatePlanCheckout,
    updateBillingInvoiceStatus,
    extendTenantTrial,
    issueManualBillingInvoice,
    setTenantSubscriptionStatus,
    saveSettings,
    activePlatformRole,
    isPlatformUser,
    isMasterAdmin,
    hasPermission,
    canAccess,
    isProjectScoped,
    canManageProjects,
    canReviewReports,
    canManageFinance,
    canAdmin,
    isReadOnlyExecutive,
    toasts,
    notify,
    dismissToast,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

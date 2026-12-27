import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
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
import { auth, db, googleProvider, handleFirestoreError, OperationType, testConnection } from '../firebase';
import type {
  Activity,
  AuditLog,
  ConsultantInstruction,
  Evidence,
  FieldReport,
  Inspection,
  Issue,
  OfflineQueueItem,
  PageRoute,
  PaymentCertificate,
  Project,
  ProjectDocument,
  ProjectMetrics,
  Risk,
  Site,
  SystemSettings,
  TeamDirectoryEntry,
  Tenant,
  UserProfile,
  UserRole,
  Variation,
} from '../types';
import { computeProjectMetrics, DEFAULT_SETTINGS } from '../utils/calculations';
import { buildDemoSeedBundle, GOV_TENANT_ID } from '../data/demoSeedData';
import { useTenant } from './TenantContext';
import { laragonMysqlService } from '../services/laragonMysqlService';
import {
  getSimulatedOffline,
  loadOfflineQueue,
  removeQueueItem,
  setSimulatedOffline,
  upsertQueueItem,
} from '../services/offlineQueue';
import { makeId } from '../utils/imageUtils';

const BOOTSTRAP_ADMIN_EMAIL = 'jaafar.nasir71@gmail.com';

const inTenant = <T extends { tenantId?: string }>(item: T, tenantId: string) =>
  (item.tenantId || GOV_TENANT_ID) === tenantId;

interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface AppContextValue {
  authReady: boolean;
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  activeRole: UserRole;
  setPreviewRole: (role: UserRole | null) => void;
  previewRole: UserRole | null;
  loadingData: boolean;
  dataError: string | null;
  signingIn: boolean;
  authError: string | null;

  // Navigation
  route: PageRoute;
  selectedProjectId: string | null;
  selectedSiteId: string | null;
  editingDraftLocalId: string | null;
  navigate: (route: PageRoute, opts?: { projectId?: string | null; siteId?: string | null; draftId?: string | null }) => void;

  // Data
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
  documents: ProjectDocument[];
  auditLogs: AuditLog[];
  teamDirectory: TeamDirectoryEntry[];
  usersAdminList: UserProfile[];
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
  syncOfflineQueue: (onlyLocalId?: string) => Promise<{ synced: number; failed: number }>;

  // Auth & Seed
  signInWithGoogle: () => Promise<void>;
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
    photos: OfflineQueueItem['photos']
  ) => Promise<{ id: string; duplicate?: boolean }>;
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
  createDocument: (data: Omit<ProjectDocument, 'id'>) => Promise<string>;
  updateUserAdmin: (uid: string, patch: Partial<Pick<UserProfile, 'role' | 'accountStatus' | 'assignedProjectIds' | 'tenantId'>>) => Promise<void>;
  saveSettings: (next: SystemSettings) => Promise<void>;

  // Permissions helpers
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
  const { activeTenantId, activeTenant, registerTenants, setActiveTenantId } = useTenant();
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [route, setRoute] = useState<PageRoute>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [editingDraftLocalId, setEditingDraftLocalId] = useState<string | null>(null);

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
  const [allDocuments, setDocuments] = useState<ProjectDocument[]>([]);
  const [allAuditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [allTeamDirectory, setTeamDirectory] = useState<TeamDirectoryEntry[]>([]);
  const [usersAdminList, setUsersAdminList] = useState<UserProfile[]>([]);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);

  const projects = useMemo(() => allProjects.filter((x) => inTenant(x, activeTenantId)), [allProjects, activeTenantId]);
  const sites = useMemo(() => allSites.filter((x) => inTenant(x, activeTenantId)), [allSites, activeTenantId]);
  const activities = useMemo(() => allActivities.filter((x) => inTenant(x, activeTenantId)), [allActivities, activeTenantId]);
  const fieldReports = useMemo(() => allFieldReports.filter((x) => inTenant(x, activeTenantId)), [allFieldReports, activeTenantId]);
  const evidence = useMemo(() => allEvidence.filter((x) => inTenant(x, activeTenantId)), [allEvidence, activeTenantId]);
  const risks = useMemo(() => allRisks.filter((x) => inTenant(x, activeTenantId)), [allRisks, activeTenantId]);
  const issues = useMemo(() => allIssues.filter((x) => inTenant(x, activeTenantId)), [allIssues, activeTenantId]);
  const inspections = useMemo(() => allInspections.filter((x) => inTenant(x, activeTenantId)), [allInspections, activeTenantId]);
  const instructions = useMemo(() => allInstructions.filter((x) => inTenant(x, activeTenantId)), [allInstructions, activeTenantId]);
  const payments = useMemo(() => allPayments.filter((x) => inTenant(x, activeTenantId)), [allPayments, activeTenantId]);
  const variations = useMemo(() => allVariations.filter((x) => inTenant(x, activeTenantId)), [allVariations, activeTenantId]);
  const documents = useMemo(() => allDocuments.filter((x) => inTenant(x, activeTenantId)), [allDocuments, activeTenantId]);
  const auditLogs = useMemo(() => allAuditLogs.filter((x) => inTenant(x, activeTenantId)), [allAuditLogs, activeTenantId]);
  const teamDirectory = useMemo(() => allTeamDirectory.filter((x) => inTenant(x, activeTenantId)), [allTeamDirectory, activeTenantId]);

  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOfflineState] = useState<boolean>(() => getSimulatedOffline());
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueueItem[]>(() => loadOfflineQueue());
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const syncingRef = useRef(false);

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

  const navigate = useCallback(
    (
      nextRoute: PageRoute,
      opts?: { projectId?: string | null; siteId?: string | null; draftId?: string | null }
    ) => {
      setRoute(nextRoute);
      if (opts && 'projectId' in opts) setSelectedProjectId(opts.projectId ?? null);
      if (opts && 'siteId' in opts) setSelectedSiteId(opts.siteId ?? null);
      if (opts && 'draftId' in opts) setEditingDraftLocalId(opts.draftId ?? null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  useEffect(() => {
    testConnection();
    laragonMysqlService.checkHealth().then((status) => {
      window.dispatchEvent(new CustomEvent('nxir360-mysql-status', { detail: status }));
    });
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Load or provision user profile on auth change
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setPreviewRole(null);
        setAuthReady(true);
        return;
      }
      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        const isBootstrap =
          user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;
        const nowIso = new Date().toISOString();

        if (!snap.exists()) {
          const newProfile: UserProfile = {
            uid: user.uid,
            tenantId: GOV_TENANT_ID,
            name: user.displayName || user.email?.split('@')[0] || 'NXIR360 User',
            email: user.email || '',
            role: isBootstrap ? 'Administrator' : 'Site Engineer',
            organisation: 'NXIR360 Infrastructure Ltd',
            accountStatus: 'Active',
            assignedProjectIds: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          await setDoc(userRef, newProfile);
          await setDoc(doc(db, 'teamDirectory', user.uid), {
            uid: newProfile.uid,
            tenantId: GOV_TENANT_ID,
            name: newProfile.name,
            role: newProfile.role,
            organisation: newProfile.organisation,
            accountStatus: newProfile.accountStatus,
            assignedProjectIds: [],
            updatedAt: nowIso,
          });
          setProfile(newProfile);
        } else {
          const existing = snap.data() as UserProfile;
          const userTenant = existing.tenantId || GOV_TENANT_ID;
          if (isBootstrap && existing.role !== 'Administrator') {
            await updateDoc(userRef, { role: 'Administrator', tenantId: userTenant, updatedAt: nowIso });
            await setDoc(
              doc(db, 'teamDirectory', user.uid),
              {
                uid: existing.uid,
                tenantId: userTenant,
                name: existing.name,
                role: 'Administrator',
                organisation: existing.organisation || 'NXIR360 Infrastructure Ltd',
                accountStatus: existing.accountStatus || 'Active',
                assignedProjectIds: existing.assignedProjectIds || [],
                updatedAt: nowIso,
              },
              { merge: true }
            );
            setProfile({ ...existing, role: 'Administrator', tenantId: userTenant });
          } else {
            if (existing.role !== 'Administrator') {
              setActiveTenantId(userTenant);
            }
            setProfile({ ...existing, tenantId: userTenant });
          }
        }
      } catch (err) {
        console.error('Profile load/create failed:', err);
        const msg = err instanceof Error ? err.message : String(err);
        setAuthError(
          `Signed in with Google, but loading your workspace profile failed: ${msg}`
        );
        setProfile(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const refreshAllData = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const isAdminAccount = profile.role === 'Administrator';
      const scopeTenant = profile.tenantId || GOV_TENANT_ID;
      const scopedQ = (colName: string, maxRows: number) =>
        isAdminAccount
          ? query(collection(db, colName), limit(maxRows))
          : query(collection(db, colName), where('tenantId', '==', scopeTenant), limit(maxRows));

      const [
        tenantSnap,
        projSnap,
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
        docSnap,
        logSnap,
        dirSnap,
        setSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'tenants'), limit(20))).catch(() => null),
        getDocs(scopedQ('projects', 200)),
        getDocs(scopedQ('sites', 300)),
        getDocs(scopedQ('activities', 400)),
        getDocs(scopedQ('fieldReports', 300)),
        getDocs(scopedQ('evidence', 200)),
        getDocs(scopedQ('risks', 250)),
        getDocs(scopedQ('issues', 250)),
        getDocs(scopedQ('inspections', 200)),
        getDocs(scopedQ('instructions', 200)),
        getDocs(scopedQ('paymentCertificates', 200)),
        getDocs(scopedQ('variations', 200)),
        getDocs(scopedQ('documents', 200)),
        getDocs(scopedQ('auditLogs', 200)),
        getDocs(scopedQ('teamDirectory', 150)),
        getDoc(doc(db, 'settings', 'global')),
      ]);

      if (tenantSnap && !tenantSnap.empty) {
        registerTenants(tenantSnap.docs.map((d) => d.data() as Tenant));
      }

      setProjects(projSnap.docs.map((d) => ({ ...(d.data() as Omit<Project, 'id'>), id: d.id })));
      setSites(siteSnap.docs.map((d) => ({ ...(d.data() as Omit<Site, 'id'>), id: d.id })));
      setActivities(actSnap.docs.map((d) => ({ ...(d.data() as Omit<Activity, 'id'>), id: d.id })));
      setFieldReports(
        repSnap.docs
          .map((d) => ({ ...(d.data() as Omit<FieldReport, 'id'>), id: d.id }))
          .sort((a, b) => (b.reportDate || '').localeCompare(a.reportDate || ''))
      );
      setEvidence(evSnap.docs.map((d) => ({ ...(d.data() as Omit<Evidence, 'id'>), id: d.id })));
      setRisks(riskSnap.docs.map((d) => ({ ...(d.data() as Omit<Risk, 'id'>), id: d.id })));
      setIssues(issSnap.docs.map((d) => ({ ...(d.data() as Omit<Issue, 'id'>), id: d.id })));
      setInspections(inspSnap.docs.map((d) => ({ ...(d.data() as Omit<Inspection, 'id'>), id: d.id })));
      setInstructions(instSnap.docs.map((d) => ({ ...(d.data() as Omit<ConsultantInstruction, 'id'>), id: d.id })));
      setPayments(paySnap.docs.map((d) => ({ ...(d.data() as Omit<PaymentCertificate, 'id'>), id: d.id })));
      setVariations(varSnap.docs.map((d) => ({ ...(d.data() as Omit<Variation, 'id'>), id: d.id })));
      setDocuments(docSnap.docs.map((d) => ({ ...(d.data() as Omit<ProjectDocument, 'id'>), id: d.id })));
      setAuditLogs(
        logSnap.docs
          .map((d) => ({ ...(d.data() as Omit<AuditLog, 'id'>), id: d.id }))
          .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
      );
      setTeamDirectory(dirSnap.docs.map((d) => d.data() as TeamDirectoryEntry));
      if (setSnap.exists()) {
        setSettings({ ...DEFAULT_SETTINGS, ...(setSnap.data() as Partial<SystemSettings>) });
      }

      if (isAdminAccount) {
        try {
          const usersSnap = await getDocs(query(collection(db, 'users'), limit(100)));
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
  }, [firebaseUser, profile, isOnline, registerTenants]);

  useEffect(() => {
    if (authReady && firebaseUser && profile) {
      refreshAllData();
    }
  }, [authReady, firebaseUser, profile, refreshAllData]);

  const activeRole: UserRole =
    profile?.role === 'Administrator' && previewRole ? previewRole : profile?.role || 'Site Engineer';

  const canAdmin = activeRole === 'Administrator' && profile?.role === 'Administrator';
  const canManageProjects = activeRole === 'Administrator' || activeRole === 'Project Manager';
  const canReviewReports =
    activeRole === 'Administrator' || activeRole === 'Project Manager' || activeRole === 'Consultant';
  const canManageFinance =
    activeRole === 'Administrator' || activeRole === 'Finance' || activeRole === 'Project Manager';
  const isReadOnlyExecutive = activeRole === 'Executive';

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
      if (!firebaseUser || !profile) return;
      const logId = makeId('log');
      const entry: AuditLog = {
        id: logId,
        tenantId: activeTenantId,
        userId: firebaseUser.uid,
        userName: profile.name,
        action,
        recordType,
        recordId,
        previousValue: String(previousValue || '').slice(0, 950),
        newValue: String(newValue || '').slice(0, 950),
        timestamp: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, 'auditLogs', logId), entry);
        setAuditLogs((prev) => [entry, ...prev].slice(0, 250));
        void laragonMysqlService.logAuditEvent(activeTenantId, {
          actorEmail: profile.email,
          actorRole: profile.role,
          action,
          entityType: recordType,
          entityId: recordId,
          details: { previousValue: entry.previousValue, newValue: entry.newValue, userName: profile.name },
        });
      } catch (err) {
        console.warn('Audit log write skipped:', err);
      }
    },
    [firebaseUser, profile, activeTenantId]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('success', 'Signed in to NXIR360 Connect.');
    } catch (err: unknown) {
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

  const logout = useCallback(async () => {
    await signOut(auth);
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
    setDocuments([]);
    setAuditLogs([]);
    setPreviewRole(null);
    setRoute('dashboard');
  }, []);

  const seedDemoPortfolio = useCallback(async () => {
    if (!firebaseUser || !profile) return;
    if (profile.role !== 'Administrator' && profile.role !== 'Project Manager') {
      notify('error', 'Only Administrators or Project Managers can load demonstration data.');
      return;
    }
    const bundle = buildDemoSeedBundle(firebaseUser.uid, profile.name);
    try {
      const batch = writeBatch(db);
      if (profile.role === 'Administrator') {
        for (const t of bundle.tenants) batch.set(doc(db, 'tenants', t.id), t);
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
      for (const pc of bundle.paymentCertificates) batch.set(doc(db, 'paymentCertificates', pc.id), pc);
      for (const v of bundle.variations) batch.set(doc(db, 'variations', v.id), v);
      for (const dc of bundle.documents) batch.set(doc(db, 'documents', dc.id), dc);
      for (const lg of bundle.auditLogs) batch.set(doc(db, 'auditLogs', lg.id), lg);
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
      })();

      notify('success', 'Multi-tenant Government & Private demonstration portfolios loaded.');
      await refreshAllData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'demo-seed');
    }
  }, [firebaseUser, profile, settings, notify, refreshAllData, registerTenants]);

  // CRUD methods
  const createProject = useCallback(
    async (data: Omit<Project, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = makeId('proj');
      const nowIso = new Date().toISOString();
      const record: Project = {
        ...data,
        id,
        tenantId: activeTenantId,
        ownerId: firebaseUser.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        await setDoc(doc(db, 'projects', id), record);
        setProjects((prev) => [record, ...prev]);
        void laragonMysqlService.syncProject(activeTenantId, {
          id: record.id,
          title: record.name,
          referenceNo: record.code,
          state: record.state,
          lga: record.lga,
          status: record.status,
          contractValue: record.contractValue,
        });
        await addAuditLog('Created Project', 'Project', id, '', `${record.code} — ${record.name}`);
        notify('success', `Project ${record.code} created in ${activeTenant.shortName}.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `projects/${id}`);
      }
    },
    [firebaseUser, activeTenantId, activeTenant.shortName, addAuditLog, notify]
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
        await setDoc(doc(db, 'projects', id), merged);
        setProjects((list) => list.map((p) => (p.id === id ? merged : p)));
        void laragonMysqlService.syncProject(merged.tenantId || activeTenantId, {
          id: merged.id,
          title: merged.name,
          referenceNo: merged.code,
          state: merged.state,
          lga: merged.lga,
          status: merged.status,
          contractValue: merged.contractValue,
        });
        await addAuditLog('Updated Project', 'Project', id, prev.status, merged.status);
        notify('success', 'Project updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `projects/${id}`);
      }
    },
    [allProjects, activeTenantId, addAuditLog, notify]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      const prev = allProjects.find((p) => p.id === id);
      try {
        await deleteDoc(doc(db, 'projects', id));
        setProjects((list) => list.filter((p) => p.id !== id));
        await addAuditLog('Deleted Project', 'Project', id, prev?.name || id, 'Deleted');
        notify('info', 'Project removed.');
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `projects/${id}`);
      }
    },
    [allProjects, addAuditLog, notify]
  );

  const createSite = useCallback(
    async (data: Omit<Site, 'id' | 'ownerId'>) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = makeId('site');
      const record: Site = { ...data, id, tenantId: activeTenantId, ownerId: firebaseUser.uid };
      try {
        await setDoc(doc(db, 'sites', id), record);
        setSites((prev) => [...prev, record]);
        await addAuditLog('Created Site', 'Site', id, '', record.name);
        notify('success', `Site "${record.name}" added.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `sites/${id}`);
      }
    },
    [firebaseUser, activeTenantId, addAuditLog, notify]
  );

  const createActivity = useCallback(
    async (data: Omit<Activity, 'id' | 'ownerId'>) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = makeId('act');
      const record: Activity = { ...data, id, tenantId: activeTenantId, ownerId: firebaseUser.uid };
      try {
        await setDoc(doc(db, 'activities', id), record);
        setActivities((prev) => [...prev, record]);
        await addAuditLog('Created Activity', 'Activity', id, '', `${record.name} (${record.weight}%)`);
        notify('success', `Activity "${record.name}" added.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `activities/${id}`);
      }
    },
    [firebaseUser, activeTenantId, addAuditLog, notify]
  );

  const updateActivity = useCallback(
    async (id: string, data: Partial<Activity>) => {
      const prev = activities.find((a) => a.id === id);
      if (!prev) return;
      const merged = { ...prev, ...data, id, projectId: prev.projectId, ownerId: prev.ownerId };
      try {
        await setDoc(doc(db, 'activities', id), merged);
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
    [activities, addAuditLog, notify]
  );

  const submitFieldReport = useCallback(
    async (reportData: Omit<FieldReport, 'id'>, photos: OfflineQueueItem['photos']) => {
      if (!firebaseUser || !profile) throw new Error('Not signed in');

      // Duplicate submission guard via clientRequestId
      if (reportData.clientRequestId) {
        const dupLocal = fieldReports.find(
          (r) => r.clientRequestId === reportData.clientRequestId
        );
        if (dupLocal) {
          return { id: dupLocal.id, duplicate: true };
        }
        const dupSnap = await getDocs(
          query(
            collection(db, 'fieldReports'),
            where('tenantId', '==', activeTenantId),
            where('clientRequestId', '==', reportData.clientRequestId),
            limit(1)
          )
        );
        if (!dupSnap.empty) {
          return { id: dupSnap.docs[0].id, duplicate: true };
        }
      }

      const id = makeId('rep');
      const nowIso = new Date().toISOString();
      const record: FieldReport = {
        ...reportData,
        id,
        tenantId: activeTenantId,
        reporterUid: firebaseUser.uid,
        reporterName: reportData.reporterName || profile.name,
        createdAt: reportData.createdAt || nowIso,
        submittedAt:
          reportData.submissionStatus === 'Submitted' ? reportData.submittedAt || nowIso : reportData.submittedAt,
        syncStatus: 'Synced',
        updatedAt: nowIso,
      };

      try {
        await setDoc(doc(db, 'fieldReports', id), record);
        // Update site lastReportDate if submitted
        if (record.submissionStatus !== 'Draft') {
          const site = sites.find((s) => s.id === record.siteId);
          if (site) {
            await updateDoc(doc(db, 'sites', site.id), {
              lastReportDate: record.reportDate,
              updatedAt: nowIso,
            });
            setSites((list) =>
              list.map((s) => (s.id === site.id ? { ...s, lastReportDate: record.reportDate } : s))
            );
          }
          void laragonMysqlService.syncFieldReport(activeTenantId, {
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
          });
        }
        // Create linked Evidence records
        const newEvidence: Evidence[] = [];
        for (const p of photos) {
          const evId = makeId('ev');
          const ev: Evidence = {
            id: evId,
            tenantId: activeTenantId,
            projectId: record.projectId,
            siteId: record.siteId,
            reportId: id,
            activityId: p.activityId || '',
            activityName: p.activityName || 'General Site Progress',
            title: p.title || `${record.siteName} — ${record.reportDate}`,
            imageUrl: p.dataUrl,
            gpsLat: p.gpsLat ?? record.gpsLat,
            gpsLng: p.gpsLng ?? record.gpsLng,
            gpsAccuracy: p.gpsAccuracy ?? record.gpsAccuracy,
            captureDate: p.captureDate || record.reportDate,
            captureTime: p.captureTime || new Date().toTimeString().slice(0, 5),
            uploaderUid: firebaseUser.uid,
            uploaderName: profile.name,
            verificationStatus: 'Pending',
            reviewComments: '',
            createdAt: nowIso,
          };
          await setDoc(doc(db, 'evidence', evId), ev);
          newEvidence.push(ev);
        }

        // Update linked activity progress to Pending Verification if submitted
        if (record.submissionStatus === 'Submitted' && record.activityProgressList?.length) {
          for (const upd of record.activityProgressList) {
            const act = activities.find((a) => a.id === upd.activityId);
            if (act && upd.reportedProgress !== act.actualProgress) {
              const updatedAct: Activity = {
                ...act,
                actualProgress: upd.reportedProgress,
                verificationStatus: 'Pending Verification',
              };
              await updateDoc(doc(db, 'activities', act.id), {
                actualProgress: upd.reportedProgress,
                verificationStatus: 'Pending Verification',
                updatedAt: nowIso,
              });
              setActivities((list) => list.map((a) => (a.id === act.id ? updatedAct : a)));
            }
          }
        }

        setFieldReports((prev) => [record, ...prev]);
        if (newEvidence.length) setEvidence((prev) => [...newEvidence, ...prev]);
        await addAuditLog(
          record.submissionStatus === 'Draft' ? 'Saved Field Report Draft' : 'Submitted Field Report',
          'FieldReport',
          id,
          '',
          `${record.siteName} (${record.reportDate}) · ${photos.length} photo(s)`
        );
        return { id };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `fieldReports/${id}`);
      }
    },
    [firebaseUser, profile, activeTenantId, fieldReports, sites, activities, addAuditLog]
  );

  const reviewFieldReport = useCallback(
    async (
      reportId: string,
      status: FieldReport['submissionStatus'],
      comments: string,
      linkedActivityId?: string
    ) => {
      if (!firebaseUser || !profile) return;
      const prev = fieldReports.find((r) => r.id === reportId);
      if (!prev) return;
      const nowIso = new Date().toISOString();
      const updated: FieldReport = {
        ...prev,
        submissionStatus: status,
        reviewComments: comments,
        linkedActivityId: linkedActivityId ?? prev.linkedActivityId,
        reviewedByUid: firebaseUser.uid,
        reviewedByName: profile.name,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      };
      try {
        await setDoc(doc(db, 'fieldReports', reportId), updated);
        setFieldReports((list) => list.map((r) => (r.id === reportId ? updated : r)));

        void laragonMysqlService.syncFieldReport(updated.tenantId || activeTenantId, {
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
        });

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
            await updateDoc(doc(db, 'activities', act.id), {
              verificationStatus: nextStatus,
              updatedAt: nowIso,
            });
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
    [firebaseUser, profile, activeTenantId, fieldReports, activities, addAuditLog, notify]
  );

  const updateEvidenceReview = useCallback(
    async (evidenceId: string, status: Evidence['verificationStatus'], comments: string) => {
      const prev = evidence.find((e) => e.id === evidenceId);
      if (!prev) return;
      const updated: Evidence = { ...prev, verificationStatus: status, reviewComments: comments };
      try {
        await setDoc(doc(db, 'evidence', evidenceId), updated);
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
    [evidence, addAuditLog, notify]
  );

  const createEvidenceItem = useCallback(
    async (item: Omit<Evidence, 'id'>) => {
      if (!firebaseUser) throw new Error('Not signed in');
      const id = makeId('ev');
      const record: Evidence = { ...item, id, tenantId: activeTenantId, uploaderUid: firebaseUser.uid };
      try {
        await setDoc(doc(db, 'evidence', id), record);
        setEvidence((prev) => [record, ...prev]);
        await addAuditLog('Uploaded Evidence', 'Evidence', id, '', record.title);
        notify('success', 'Evidence photograph uploaded.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `evidence/${id}`);
      }
    },
    [firebaseUser, activeTenantId, addAuditLog, notify]
  );

  const createRisk = useCallback(
    async (data: Omit<Risk, 'id'>) => {
      const id = makeId('risk');
      const record: Risk = { ...data, id, tenantId: activeTenantId, score: data.probability * data.impact };
      try {
        await setDoc(doc(db, 'risks', id), record);
        setRisks((prev) => [record, ...prev]);
        await addAuditLog('Created Risk', 'Risk', id, '', `${record.category} (Score ${record.score})`);
        notify('success', 'Risk logged.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `risks/${id}`);
      }
    },
    [activeTenantId, addAuditLog, notify]
  );

  const updateRisk = useCallback(
    async (id: string, data: Partial<Risk>) => {
      const prev = allRisks.find((r) => r.id === id);
      if (!prev) return;
      const prob = data.probability ?? prev.probability;
      const imp = data.impact ?? prev.impact;
      const merged: Risk = { ...prev, ...data, id, projectId: prev.projectId, score: prob * imp };
      try {
        await setDoc(doc(db, 'risks', id), merged);
        setRisks((list) => list.map((r) => (r.id === id ? merged : r)));
        await addAuditLog('Updated Risk', 'Risk', id, prev.status, merged.status);
        notify('success', 'Risk updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `risks/${id}`);
      }
    },
    [allRisks, addAuditLog, notify]
  );

  const createIssue = useCallback(
    async (data: Omit<Issue, 'id'>) => {
      const id = makeId('iss');
      const record: Issue = { ...data, id, tenantId: activeTenantId };
      try {
        await setDoc(doc(db, 'issues', id), record);
        setIssues((prev) => [record, ...prev]);
        await addAuditLog('Created Issue', 'Issue', id, '', `${record.priority} — ${record.description.slice(0, 80)}`);
        notify('success', 'Issue logged.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `issues/${id}`);
      }
    },
    [activeTenantId, addAuditLog, notify]
  );

  const updateIssue = useCallback(
    async (id: string, data: Partial<Issue>) => {
      const prev = allIssues.find((i) => i.id === id);
      if (!prev) return;
      const merged: Issue = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        await setDoc(doc(db, 'issues', id), merged);
        setIssues((list) => list.map((i) => (i.id === id ? merged : i)));
        await addAuditLog('Updated Issue', 'Issue', id, prev.status, merged.status);
        notify('success', 'Issue updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `issues/${id}`);
      }
    },
    [allIssues, addAuditLog, notify]
  );

  const createInspection = useCallback(
    async (data: Omit<Inspection, 'id'>) => {
      const id = makeId('insp');
      const record: Inspection = { ...data, id, tenantId: activeTenantId };
      try {
        await setDoc(doc(db, 'inspections', id), record);
        setInspections((prev) => [record, ...prev]);
        await addAuditLog('Logged Inspection', 'Inspection', id, '', record.findings.slice(0, 80));
        notify('success', 'Inspection recorded.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `inspections/${id}`);
      }
    },
    [activeTenantId, addAuditLog, notify]
  );

  const updateInspection = useCallback(
    async (id: string, data: Partial<Inspection>) => {
      const prev = allInspections.find((i) => i.id === id);
      if (!prev) return;
      const merged: Inspection = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        await setDoc(doc(db, 'inspections', id), merged);
        setInspections((list) => list.map((i) => (i.id === id ? merged : i)));
        await addAuditLog('Updated Inspection', 'Inspection', id, prev.status, merged.status);
        notify('success', 'Inspection updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `inspections/${id}`);
      }
    },
    [allInspections, addAuditLog, notify]
  );

  const createInstruction = useCallback(
    async (data: Omit<ConsultantInstruction, 'id'>) => {
      const id = makeId('ci');
      const record: ConsultantInstruction = { ...data, id, tenantId: activeTenantId };
      try {
        await setDoc(doc(db, 'instructions', id), record);
        setInstructions((prev) => [record, ...prev]);
        await addAuditLog('Issued Instruction', 'Instruction', id, '', record.instructionNumber);
        notify('success', `Instruction ${record.instructionNumber} issued.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `instructions/${id}`);
      }
    },
    [activeTenantId, addAuditLog, notify]
  );

  const updateInstruction = useCallback(
    async (id: string, data: Partial<ConsultantInstruction>) => {
      const prev = allInstructions.find((i) => i.id === id);
      if (!prev) return;
      const merged: ConsultantInstruction = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        await setDoc(doc(db, 'instructions', id), merged);
        setInstructions((list) => list.map((i) => (i.id === id ? merged : i)));
        await addAuditLog('Updated Instruction', 'Instruction', id, prev.status, merged.status);
        notify('success', 'Instruction updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `instructions/${id}`);
      }
    },
    [allInstructions, addAuditLog, notify]
  );

  const createPayment = useCallback(
    async (data: Omit<PaymentCertificate, 'id'>) => {
      const id = makeId('pc');
      const record: PaymentCertificate = { ...data, id, tenantId: activeTenantId };
      try {
        await setDoc(doc(db, 'paymentCertificates', id), record);
        setPayments((prev) => [record, ...prev]);
        void laragonMysqlService.syncCommercialRecord(activeTenantId, {
          id: record.id,
          projectId: record.projectId,
          recordType: 'IPC',
          referenceCode: record.certificateNumber,
          amount: record.amount,
          status: record.paymentStatus,
        });
        await addAuditLog('Added Payment Entry', 'PaymentCertificate', id, '', record.certificateNumber);
        notify('success', `Entry ${record.certificateNumber} recorded.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `paymentCertificates/${id}`);
      }
    },
    [activeTenantId, addAuditLog, notify]
  );

  const updatePayment = useCallback(
    async (id: string, data: Partial<PaymentCertificate>) => {
      const prev = allPayments.find((p) => p.id === id);
      if (!prev) return;
      const merged: PaymentCertificate = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        await setDoc(doc(db, 'paymentCertificates', id), merged);
        setPayments((list) => list.map((p) => (p.id === id ? merged : p)));
        void laragonMysqlService.syncCommercialRecord(merged.tenantId || activeTenantId, {
          id: merged.id,
          projectId: merged.projectId,
          recordType: 'IPC',
          referenceCode: merged.certificateNumber,
          amount: merged.amount,
          status: merged.paymentStatus,
        });
        await addAuditLog('Updated Payment Entry', 'PaymentCertificate', id, prev.paymentStatus, merged.paymentStatus);
        notify('success', 'Payment entry updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `paymentCertificates/${id}`);
      }
    },
    [allPayments, activeTenantId, addAuditLog, notify]
  );

  const createVariation = useCallback(
    async (data: Omit<Variation, 'id'>) => {
      const id = makeId('var');
      const record: Variation = { ...data, id, tenantId: activeTenantId };
      try {
        await setDoc(doc(db, 'variations', id), record);
        setVariations((prev) => [record, ...prev]);
        void laragonMysqlService.syncCommercialRecord(activeTenantId, {
          id: record.id,
          projectId: record.projectId,
          recordType: 'VARIATION',
          referenceCode: record.referenceNumber,
          amount: record.amount,
          status: record.approvalStatus,
        });
        await addAuditLog('Added Variation', 'Variation', id, '', record.referenceNumber);
        notify('success', `Variation ${record.referenceNumber} logged.`);
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `variations/${id}`);
      }
    },
    [activeTenantId, addAuditLog, notify]
  );

  const updateVariation = useCallback(
    async (id: string, data: Partial<Variation>) => {
      const prev = allVariations.find((v) => v.id === id);
      if (!prev) return;
      const merged: Variation = { ...prev, ...data, id, projectId: prev.projectId };
      try {
        await setDoc(doc(db, 'variations', id), merged);
        setVariations((list) => list.map((v) => (v.id === id ? merged : v)));
        void laragonMysqlService.syncCommercialRecord(merged.tenantId || activeTenantId, {
          id: merged.id,
          projectId: merged.projectId,
          recordType: 'VARIATION',
          referenceCode: merged.referenceNumber,
          amount: merged.amount,
          status: merged.approvalStatus,
        });
        await addAuditLog('Updated Variation', 'Variation', id, prev.approvalStatus, merged.approvalStatus);
        notify('success', 'Variation updated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `variations/${id}`);
      }
    },
    [allVariations, activeTenantId, addAuditLog, notify]
  );

  const createDocument = useCallback(
    async (data: Omit<ProjectDocument, 'id'>) => {
      const id = makeId('doc');
      const record: ProjectDocument = { ...data, id, tenantId: activeTenantId };
      try {
        await setDoc(doc(db, 'documents', id), record);
        setDocuments((prev) => [record, ...prev]);
        await addAuditLog('Added Document', 'Document', id, '', record.title);
        notify('success', 'Document record saved.');
        return id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `documents/${id}`);
      }
    },
    [activeTenantId, addAuditLog, notify]
  );

  const updateUserAdmin = useCallback(
    async (
      uid: string,
      patch: Partial<Pick<UserProfile, 'role' | 'accountStatus' | 'assignedProjectIds' | 'tenantId'>>
    ) => {
      const existing = usersAdminList.find((u) => u.uid === uid);
      if (!existing) return;
      const nowIso = new Date().toISOString();
      const updated: UserProfile = { ...existing, ...patch, updatedAt: nowIso };
      try {
        await setDoc(doc(db, 'users', uid), updated);
        await setDoc(doc(db, 'teamDirectory', uid), {
          uid: updated.uid,
          tenantId: updated.tenantId || GOV_TENANT_ID,
          name: updated.name,
          role: updated.role,
          organisation: updated.organisation,
          accountStatus: updated.accountStatus,
          assignedProjectIds: updated.assignedProjectIds || [],
          updatedAt: nowIso,
        });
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
        await addAuditLog('Updated User Role/Status', 'User', uid, existing.role, updated.role);
        notify('success', `Updated ${updated.name}.`);
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    },
    [usersAdminList, profile, addAuditLog, notify]
  );

  const saveSettings = useCallback(
    async (next: SystemSettings) => {
      if (!profile) return;
      const payload: SystemSettings = {
        ...next,
        updatedBy: profile.name,
        updatedAt: new Date().toISOString(),
      };
      try {
        await setDoc(doc(db, 'settings', 'global'), payload);
        setSettings(payload);
        await addAuditLog(
          'Updated Health Score Settings',
          'Settings',
          'global',
          `Healthy>=${settings.healthyMin}, Attention>=${settings.attentionMin}`,
          `Healthy>=${payload.healthyMin}, Attention>=${payload.attentionMin}`
        );
        notify('success', 'Health-score thresholds saved and portfolio recalculated.');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/global');
      }
    },
    [profile, settings, addAuditLog, notify]
  );

  // Offline Queue management
  const saveOfflineDraftOrQueue = useCallback((item: OfflineQueueItem) => {
    const next = upsertQueueItem(item);
    setOfflineQueue(next);
  }, []);

  const removeFromOfflineQueue = useCallback((localId: string) => {
    const next = removeQueueItem(localId);
    setOfflineQueue(next);
  }, []);

  const syncOfflineQueue = useCallback(
    async (onlyLocalId?: string) => {
      if (syncingRef.current || !firebaseUser || !profile) return { synced: 0, failed: 0 };
      if (!isOnline) {
        notify('info', 'Offline mode active. Reports remain safely queued for sync.');
        return { synced: 0, failed: 0 };
      }
      const candidates = offlineQueue.filter(
        (item) =>
          item.syncState !== 'Draft' &&
          (!onlyLocalId || item.localId === onlyLocalId)
      );
      if (!candidates.length) return { synced: 0, failed: 0 };

      syncingRef.current = true;
      setIsSyncingQueue(true);
      let synced = 0;
      let failed = 0;

      for (const item of candidates) {
        const syncingItem: OfflineQueueItem = {
          ...item,
          syncState: 'Syncing',
          attempts: item.attempts + 1,
          lastError: undefined,
        };
        setOfflineQueue(upsertQueueItem(syncingItem));
        try {
          const res = await submitFieldReport(
            {
              ...item.report,
              submissionStatus: 'Submitted',
              syncStatus: 'Synced',
              clientRequestId: item.clientRequestId,
            },
            item.photos
          );
          setOfflineQueue(removeQueueItem(item.localId));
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
          setOfflineQueue(
            upsertQueueItem({
              ...syncingItem,
              syncState: 'Sync failed',
              lastError: errText,
            })
          );
        }
      }

      syncingRef.current = false;
      setIsSyncingQueue(false);
      return { synced, failed };
    },
    [firebaseUser, profile, isOnline, offlineQueue, submitFieldReport, notify]
  );

  // Auto-sync when connectivity returns
  useEffect(() => {
    if (isOnline && firebaseUser && profile) {
      const hasPending = offlineQueue.some((x) => x.syncState === 'Pending sync');
      if (hasPending) {
        syncOfflineQueue();
      }
    }
    // intentionally trigger only when connectivity flips online
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, firebaseUser, profile]);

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
    firebaseUser,
    profile,
    activeRole,
    previewRole,
    setPreviewRole,
    loadingData,
    dataError,
    signingIn,
    authError,
    route,
    selectedProjectId,
    selectedSiteId,
    editingDraftLocalId,
    navigate,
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
    documents,
    auditLogs,
    teamDirectory,
    usersAdminList,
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
    syncOfflineQueue,
    signInWithGoogle,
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
    createDocument,
    updateUserAdmin,
    saveSettings,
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

import { useState } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  ClipboardPlus,
  FileText,
  RefreshCw,
  CheckSquare,
  Images,
  AlertTriangle,
  ClipboardCheck,
  FileWarning,
  MapPin,
  Receipt,
  GitBranch,
  BarChart3,
  Users,
  Settings,
  LogOut,
  Menu,
  X,
  Wifi,
  WifiOff,
  CheckCircle2,
  Info,
  Building2,
  ShieldCheck,
  Gavel,
  Mail,
  HardDrive,
  CalendarRange,
  TrendingUp,
  UserCheck,
  FileCheck,
  FileSpreadsheet,
  Bell,
  CheckCheck,
  CreditCard,
  Calculator,
  ClipboardList,
  MessageCircle,
} from 'lucide-react';
import { TenantProvider, useTenant } from './context/TenantContext';
import { AppProvider, useApp } from './context/AppContext';
import { DatabaseBridgeBadge } from './components/DatabaseBridgeBadge';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import {
  AccessRestrictedView,
  AccountStatusGate,
  SessionTimerBadge,
  SessionWarningModal,
} from './components/AuthGuards';
import { DemoExpiredModal, DemoSessionBar } from './components/DemoSessionUI';
import { DemoSoftGateModal } from './components/DemoSoftGateModal';
import type { PageRoute, UserRole } from './types';
import { ErrorBoundary } from './components/ui/ErrorBoundary';
import { LoginView } from './components/LoginView';
import { ExecutiveDashboardView } from './components/ExecutiveDashboardView';
import { ProjectsListView } from './components/ProjectsListView';
import { ProjectDetailsView } from './components/ProjectDetailsView';
import { SiteDetailsView } from './components/SiteDetailsView';
import { FieldReportFormView } from './components/FieldReportFormView';
import { MyDraftsView, PendingSyncView } from './components/DraftsAndSyncView';
import { ReportReviewQueueView } from './components/ReportReviewQueueView';
import { EvidenceGalleryView } from './components/EvidenceGalleryView';
import { GisMapView } from './components/GisMapView';
import { InspectionsView, InstructionsView, RisksIssuesView } from './components/OperationsViews';
import {
  PaymentCertificatesView,
  ReportsView,
  SystemSettingsView,
  UsersAdminView,
  VariationsView,
} from './components/CommercialAndAdminViews';
import { TendersAwardsView } from './components/TendersAwardsView';
import { GmailInboxView } from './components/GmailInboxView';
import { GoogleDriveManagerView } from './components/GoogleDriveManagerView';
import { ComplianceVaultView } from './components/ComplianceVaultView';
import { SiteVisitorsAndIncidentsView } from './components/SiteVisitorsAndIncidentsView';
import { MilestoneClaimsView } from './components/MilestoneClaimsView';
import { ProjectGanttView } from './components/ProjectGanttView';
import { ProjectRiskForecastView } from './components/ProjectRiskForecastView';
import { DEMO_BANNER_TEXT } from './data/demoSeedData';
import { MasterAdminView } from './components/MasterAdminView';
import { BillingView } from './components/BillingView';
import { BoqLedgerView } from './components/BoqLedgerView';
import { QualityAndDrawingsView } from './components/QualityAndDrawingsView';
import { AlertsCenterModal } from './components/AlertsCenterModal';
import { getDefaultRouteForRole, platformRoleHasPermission } from './config/permissions';

const NAV_GROUPS: {
  title: string;
  items: { route: PageRoute; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    title: 'Platform',
    items: [
      { route: 'master-admin', label: 'Master Admin Console', icon: ShieldCheck },
    ],
  },
  {
    title: 'Overview',
    items: [
      { route: 'dashboard', label: 'Executive Dashboard', icon: LayoutDashboard },
      { route: 'projects', label: 'Projects', icon: FolderKanban },
      { route: 'gantt', label: 'Gantt & Timeline', icon: CalendarRange },
      { route: 'map', label: 'GIS Project Map', icon: MapPin },
    ],
  },
  {
    title: 'Field Reporting',
    items: [
      { route: 'field-report', label: 'Submit Field Report', icon: ClipboardPlus },
      { route: 'drafts', label: 'My Draft Reports', icon: FileText },
      { route: 'pending-sync', label: 'Pending Sync', icon: RefreshCw },
      { route: 'review-queue', label: 'Report Review Queue', icon: CheckSquare },
      { route: 'evidence', label: 'Evidence Gallery', icon: Images },
    ],
  },
  {
    title: 'Controls & Quality',
    items: [
      { route: 'risks-issues', label: 'Risks & Issues', icon: AlertTriangle },
      { route: 'risk-forecast', label: 'Schedule & Risk Forecast', icon: TrendingUp },
      { route: 'inspections', label: 'Inspections', icon: ClipboardCheck },
      { route: 'quality-logs', label: 'RFIs, Snags & Plans', icon: ClipboardList },
      { route: 'instructions', label: 'Consultant Instructions', icon: FileWarning },
      { route: 'visitors', label: 'Site Visitors & Incidents', icon: UserCheck },
    ],
  },
  {
    title: 'Commercial & Admin',
    items: [
      { route: 'tenders', label: 'Tenders & Awards', icon: Gavel },
      { route: 'boq', label: 'Line-Item BOQ', icon: Calculator },
      { route: 'claims', label: 'Milestone Claims', icon: FileSpreadsheet },
      { route: 'compliance', label: 'Compliance Vault', icon: FileCheck },
      { route: 'gmail', label: 'Gmail Communications', icon: Mail },
      { route: 'drive', label: 'Google Drive Files', icon: HardDrive },
      { route: 'payments', label: 'Payment Certificates', icon: Receipt },
      { route: 'variations', label: 'Variations', icon: GitBranch },
      { route: 'reports', label: 'Reports', icon: BarChart3 },
      { route: 'billing', label: 'Plan & Billing', icon: CreditCard },
      { route: 'users', label: 'Users & Roles', icon: Users },
      { route: 'settings', label: 'System Settings', icon: Settings },
    ],
  },
];

const ROLE_WORKSPACES: Record<
  UserRole,
  { label: string; description: string; groupOrder: string[]; mobileRoutes: PageRoute[] }
> = {
  Administrator: {
    label: 'Administration',
    description: 'Full workspace control',
    groupOrder: ['Field Reporting', 'Overview', 'Controls & Quality', 'Commercial & Admin', 'Platform'],
    mobileRoutes: ['dashboard', 'projects', 'field-report', 'review-queue'],
  },
  Executive: {
    label: 'Executive',
    description: 'Portfolio & oversight',
    groupOrder: ['Overview', 'Controls & Quality', 'Commercial & Admin', 'Field Reporting'],
    mobileRoutes: ['dashboard', 'projects', 'map', 'evidence'],
  },
  'Project Manager': {
    label: 'Project Management',
    description: 'Delivery & field operations',
    groupOrder: ['Overview', 'Field Reporting', 'Controls & Quality', 'Commercial & Admin'],
    mobileRoutes: ['dashboard', 'projects', 'field-report', 'review-queue'],
  },
  'Site Engineer': {
    label: 'Field Operations',
    description: 'Reporting & site delivery',
    groupOrder: ['Field Reporting', 'Overview', 'Controls & Quality'],
    mobileRoutes: ['projects', 'field-report', 'drafts', 'map'],
  },
  Consultant: {
    label: 'Consultant Review',
    description: 'Verification & quality',
    groupOrder: ['Controls & Quality', 'Field Reporting', 'Overview', 'Commercial & Admin'],
    mobileRoutes: ['review-queue', 'evidence', 'projects', 'inspections'],
  },
  Finance: {
    label: 'Commercial',
    description: 'Payments & reporting',
    groupOrder: ['Commercial & Admin', 'Overview', 'Field Reporting'],
    mobileRoutes: ['payments', 'variations', 'reports', 'dashboard'],
  },
  'Quantity Surveyor': {
    label: 'Cost & Valuation',
    description: 'IPCs, variations & BOQ',
    groupOrder: ['Commercial & Admin', 'Overview', 'Controls & Quality', 'Field Reporting'],
    mobileRoutes: ['payments', 'variations', 'projects', 'reports'],
  },
  'HSE Officer': {
    label: 'Health & Safety',
    description: 'Safety inspections & hazards',
    groupOrder: ['Controls & Quality', 'Field Reporting', 'Overview', 'Commercial & Admin'],
    mobileRoutes: ['inspections', 'risks-issues', 'field-report', 'projects'],
  },
  Subcontractor: {
    label: 'Vendor & Bidding',
    description: 'Open tenders, bids, compliance & claims',
    groupOrder: ['Commercial & Admin', 'Overview', 'Field Reporting', 'Controls & Quality'],
    mobileRoutes: ['tenders', 'projects', 'compliance', 'claims'],
  },
  'External Auditor': {
    label: 'Oversight Audit',
    description: 'Read-only compliance review',
    groupOrder: ['Overview', 'Commercial & Admin', 'Controls & Quality', 'Field Reporting'],
    mobileRoutes: ['dashboard', 'reports', 'payments', 'evidence'],
  },
  'QA/QC Inspector': {
    label: 'Quality Assurance',
    description: 'Materials tests & verification',
    groupOrder: ['Controls & Quality', 'Field Reporting', 'Overview', 'Commercial & Admin'],
    mobileRoutes: ['review-queue', 'inspections', 'evidence', 'projects'],
  },
  'Document Controller': {
    label: 'Document Control',
    description: 'Drawings, records & exports',
    groupOrder: ['Overview', 'Controls & Quality', 'Commercial & Admin', 'Field Reporting'],
    mobileRoutes: ['projects', 'reports', 'evidence', 'instructions'],
  },
  'Procurement Officer': {
    label: 'Procurement & Tenders',
    description: 'Bidding, evaluations & awards',
    groupOrder: ['Commercial & Admin', 'Overview', 'Controls & Quality', 'Field Reporting'],
    mobileRoutes: ['tenders', 'projects', 'reports', 'payments'],
  },
};

function WorkspaceShell() {
  const {
    authReady,
    isAuthenticated,
    profile,
    activeRole,
    route,
    navigate,
    loadingData,
    dataError,
    hasDemoData,
    isOnline,
    offlineQueue,
    fieldReports,
    tenders,
    complianceDocs,
    safetyIncidents,
    milestoneClaims,
    tenantQuota,
    logout,
    toasts,
    dismissToast,
    canAccess,
    hasPermission,
    isProjectScoped,
    isPlatformUser,
    activePlatformRole,
    sessionRemainingSeconds,
    sessionWarningOpen,
    extendSession,
    refreshAllData,
    isDemoSession,
    isAdminDemoPreview,
    activeDemoTrack,
    activeDemoSector,
    demoRefSlug,
    demoRemainingSeconds,
    demoDurationMinutes,
    demoExpired,
    demoVisitorName,
    demoVisitorEmail,
    demoVisitorOrganisation,
    softGateState,
    openSoftGate,
    closeSoftGate,
    submitSoftGatePilotRequest,
    switchDemoTrack,
    switchDemoRole,
    setDemoSector,
    resetDemoSandbox,
    exitDemoToCreateAccount,
    endDemoSession,
  } = useApp();

  const {
    tenants,
    activeTenant,
    activeTenantId,
    setActiveTenantId,
    terms,
  } = useTenant();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [alertsCenterOpen, setAlertsCenterOpen] = useState(false);
  const [readAlertIds, setReadAlertIds] = useState<string[]>([]);

  const canSwitchTenant =
    platformRoleHasPermission(activePlatformRole, 'platform.tenants.switch') || isAdminDemoPreview;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f5f7fa] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white font-display font-bold flex items-center justify-center mx-auto">
            NG
          </div>
          <div className="text-sm text-slate-600">Loading NG3GRIDX...</div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !profile) {
    return <LoginView />;
  }

  if (profile.accountStatus !== 'Active') {
    return (
      <AccountStatusGate
        profile={profile}
        onLogout={logout}
        onRecheck={() => {
          void refreshAllData();
          window.location.reload();
        }}
      />
    );
  }

  const pendingSyncCount = offlineQueue.filter(
    (q) => q.syncState !== 'Draft' && q.syncState !== 'Synced'
  ).length;
  const draftCount = offlineQueue.filter((q) => q.syncState === 'Draft').length;
  const awaitingReviewCount = fieldReports.filter(
    (r) => r.submissionStatus === 'Submitted' || r.submissionStatus === 'Under review'
  ).length;
  const pendingAwardCount = tenders.filter((t) => t.status === 'Pending Award Approval').length;
  const openTendersCount = tenders.filter((t) => t.status === 'Open for Bids').length;
  const canSubmitFieldReport = hasPermission('fieldReport.submit');

  const operationalAlerts = (() => {
    const items: Array<{
      id: string;
      severity: 'critical' | 'warning' | 'info';
      title: string;
      detail: string;
      route: PageRoute;
    }> = [];

    if (canAccess('compliance')) {
      for (const doc of complianceDocs) {
        if (doc.status === 'Expired') {
          items.push({
            id: `comp-exp-${doc.id}`,
            severity: 'critical',
            title: `Expired ${doc.docType}: ${doc.contractorName}`,
            detail: `Ref ${doc.referenceNo} expired ${doc.expiryDate}`,
            route: 'compliance',
          });
        } else if (doc.status === 'Expiring Soon') {
          items.push({
            id: `comp-soon-${doc.id}`,
            severity: 'warning',
            title: `Expiring ${doc.docType}: ${doc.contractorName}`,
            detail: `Ref ${doc.referenceNo} due ${doc.expiryDate}`,
            route: 'compliance',
          });
        }
      }
    }

    if (canAccess('incidents')) {
      for (const inc of safetyIncidents) {
        if (inc.status !== 'Resolved' && (inc.severity === 'Critical' || inc.severity === 'High')) {
          items.push({
            id: `hse-${inc.id}`,
            severity: 'critical',
            title: `${inc.severity} HSE Incident Open`,
            detail: inc.description.slice(0, 72),
            route: 'incidents',
          });
        }
      }
    }

    if (canAccess('review-queue') && awaitingReviewCount > 0) {
      items.push({
        id: `rev-queue-${awaitingReviewCount}`,
        severity: 'warning',
        title: `${awaitingReviewCount} Field Report${awaitingReviewCount === 1 ? '' : 's'} Awaiting Review`,
        detail: 'Pending technical verification or consultant approval',
        route: 'review-queue',
      });
    }

    if (
      canAccess('tenders') &&
      (activeRole === 'Executive' || activeRole === 'Administrator' || activeRole === 'Procurement Officer') &&
      pendingAwardCount > 0
    ) {
      items.push({
        id: `tender-awd-${pendingAwardCount}`,
        severity: 'info',
        title: `${pendingAwardCount} Tender Award${pendingAwardCount === 1 ? '' : 's'} Pending`,
        detail: 'Awaiting executive contract award sign-off',
        route: 'tenders',
      });
    }

    if (
      canAccess('claims') &&
      (activeRole === 'Administrator' ||
        activeRole === 'Project Manager' ||
        activeRole === 'Quantity Surveyor' ||
        activeRole === 'Finance')
    ) {
      const openClaims = milestoneClaims.filter(
        (c) => c.status === 'Submitted' || c.status === 'Under Valuation'
      ).length;
      if (openClaims > 0) {
        items.push({
          id: `claims-open-${openClaims}`,
          severity: 'info',
          title: `${openClaims} Milestone Claim${openClaims === 1 ? '' : 's'} Open`,
          detail: 'Pending QS valuation or payment approval',
          route: 'claims',
        });
      }
    }

    return items.slice(0, 12);
  })();

  const unreadAlertsCount = operationalAlerts.filter((a) => !readAlertIds.includes(a.id)).length;

  const roleWorkspace = ROLE_WORKSPACES[activeRole];
  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccess(item.route)),
  }))
    .filter((group) => group.items.length > 0)
    .sort((a, b) => {
      const aIndex = roleWorkspace.groupOrder.indexOf(a.title);
      const bIndex = roleWorkspace.groupOrder.indexOf(b.title);
      return (
        (aIndex === -1 ? roleWorkspace.groupOrder.length : aIndex) -
        (bIndex === -1 ? roleWorkspace.groupOrder.length : bIndex)
      );
    });

  const renderPage = () => {
    if (!canAccess(route)) {
      return <AccessRestrictedView route={route} activeRole={activeRole} onReturn={navigate} />;
    }
    switch (route) {
      case 'dashboard':
        return <ExecutiveDashboardView />;
      case 'projects':
        return <ProjectsListView />;
      case 'project-details':
        return <ProjectDetailsView />;
      case 'site-details':
        return <SiteDetailsView />;
      case 'field-report':
        return <FieldReportFormView />;
      case 'drafts':
        return <MyDraftsView />;
      case 'pending-sync':
        return <PendingSyncView />;
      case 'review-queue':
        return <ReportReviewQueueView />;
      case 'evidence':
        return <EvidenceGalleryView />;
      case 'risks-issues':
        return <RisksIssuesView />;
      case 'inspections':
        return <InspectionsView />;
      case 'instructions':
        return <InstructionsView />;
      case 'map':
        return <GisMapView />;
      case 'payments':
        return <PaymentCertificatesView />;
      case 'boq':
        return <BoqLedgerView />;
      case 'quality-logs':
        return <QualityAndDrawingsView />;
      case 'variations':
        return <VariationsView />;
      case 'tenders':
        return <TendersAwardsView />;
      case 'gmail':
        return <GmailInboxView />;
      case 'drive':
        return <GoogleDriveManagerView />;
      case 'compliance':
        return <ComplianceVaultView />;
      case 'visitors':
      case 'incidents':
        return <SiteVisitorsAndIncidentsView />;
      case 'claims':
        return <MilestoneClaimsView />;
      case 'gantt':
        return <ProjectGanttView />;
      case 'risk-forecast':
        return <ProjectRiskForecastView />;
      case 'reports':
        return <ReportsView />;
      case 'users':
        return <UsersAdminView />;
      case 'settings':
        return <SystemSettingsView />;
      case 'billing':
        return <BillingView />;
      case 'master-admin':
        return <MasterAdminView />;
      default:
        return <ExecutiveDashboardView />;
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => {
            navigate('dashboard');
            setMobileNavOpen(false);
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <div className="w-7 h-7 rounded bg-amber-600 text-white font-display font-bold text-xs flex items-center justify-center shrink-0">
            NG
          </div>
          <span className="font-display font-bold text-white text-sm tracking-tight whitespace-nowrap">
            NG3GRIDX
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div className="mx-1 mb-2 px-3 py-3 rounded-lg border border-slate-700/80 bg-slate-800/50">
          <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
            Your workspace
          </div>
          <div className="mt-1 text-sm font-semibold text-white">{roleWorkspace.label}</div>
          <div className="mt-0.5 text-[11px] text-slate-400">{roleWorkspace.description}</div>
        </div>
        {visibleNavGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            <div className="px-2.5 text-[11px] font-semibold text-slate-400 mb-1.5">
              {group.title}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                route === item.route ||
                (item.route === 'projects' && (route === 'project-details' || route === 'site-details')) ||
                (item.route === 'visitors' && route === 'incidents');
              const badge =
                item.route === 'pending-sync' && pendingSyncCount > 0
                  ? pendingSyncCount
                  : item.route === 'drafts' && draftCount > 0
                  ? draftCount
                  : item.route === 'review-queue' && awaitingReviewCount > 0
                  ? awaitingReviewCount
                  : item.route === 'tenders' &&
                    (activeRole === 'Executive' || activeRole === 'Administrator') &&
                    pendingAwardCount > 0
                  ? pendingAwardCount
                  : item.route === 'tenders' &&
                    activeRole === 'Procurement Officer' &&
                    openTendersCount > 0
                  ? openTendersCount
                  : 0;
              const label =
                item.route === 'tenders'
                  ? terms.tenderNavLabel
                  : item.route === 'payments'
                  ? terms.paymentShort === 'IPC'
                    ? 'Payment Certificates'
                    : 'Milestone Drawdowns'
                  : item.route === 'instructions'
                  ? terms.instructionTitle
                  : item.route === 'inspections'
                  ? terms.inspectionTitle
                  : item.route === 'variations'
                  ? terms.variationTitle
                  : item.label;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => {
                    navigate(item.route, item.route === 'field-report' ? { draftId: null } : undefined);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0 opacity-85" />
                  <span className="truncate flex-1 text-left">{label}</span>
                  {badge > 0 && (
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-600 text-white">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-800 space-y-2.5 shrink-0">
        {!isDemoSession && (
          <SessionTimerBadge remainingSeconds={sessionRemainingSeconds} onExtend={extendSession} />
        )}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{profile.name}</div>
            <div className="text-[11px] text-slate-400 truncate">
              {isPlatformUser ? activePlatformRole : activeRole}
              {isProjectScoped ? ' · Scoped' : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f5f7fa] flex">
      <a
        href="#main-workspace"
        className="sr-only focus:not-sr-only focus:fixed focus:z-[100] focus:top-3 focus:left-3 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-slate-900 focus:text-white focus:text-sm"
      >
        Skip to workspace content
      </a>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 max-w-[85vw] h-full">{sidebarContent}</div>
          <button
            type="button"
            className="flex-1 bg-slate-950/50"
            aria-label="Close menu overlay"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {isDemoSession && (
          <DemoSessionBar
            activeTrack={activeDemoTrack}
            activeRole={activeRole}
            activeSector={activeDemoSector}
            refSlug={demoRefSlug}
            remainingSeconds={demoRemainingSeconds}
            visitorName={demoVisitorName}
            isAdminPreview={isAdminDemoPreview}
            onSwitchTrack={switchDemoTrack}
            onSwitchRole={switchDemoRole}
            onSwitchSector={setDemoSector}
            onResetDemo={resetDemoSandbox}
            onCreateAccount={() => openSoftGate('create_real_account')}
            onEndDemo={() => endDemoSession()}
          />
        )}
        {/* Top Bar */}
        <header className="h-14 bg-white border-b border-slate-200 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            {/* Tenant Workspace Switcher */}
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="w-4 h-4 text-slate-500 shrink-0 hidden sm:block" />
              {canSwitchTenant ? (
                <select
                  aria-label="Active tenant workspace"
                  value={activeTenantId}
                  onChange={(e) => {
                    setActiveTenantId(e.target.value);
                    navigate(canAccess('dashboard') ? 'dashboard' : getDefaultRouteForRole(activeRole), {
                      projectId: null,
                      siteId: null,
                    });
                  }}
                  className="h-8 max-w-[140px] sm:max-w-[240px] md:max-w-[280px] px-2 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-500 cursor-pointer truncate"
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.shortName} · {t.organizationType || (t.sectorType === 'PRIVATE' ? 'Private' : 'Gov')}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-semibold text-slate-900 truncate max-w-[130px] sm:max-w-[220px]">
                  {activeTenant.name}
                </span>
              )}
              {isPlatformUser && route !== 'master-admin' && (
                <button
                  type="button"
                  onClick={() => navigate('master-admin')}
                  className="hidden lg:inline-flex items-center gap-1 h-7 px-2 text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded-md hover:bg-slate-200 cursor-pointer whitespace-nowrap"
                >
                  <ShieldCheck className="w-3 h-3" />
                  Master Console
                </button>
              )}
              <span
                className={`hidden xl:inline-block text-[10px] font-semibold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                  activeTenant.sectorType === 'PRIVATE'
                    ? 'bg-sky-50 border-sky-200 text-sky-900'
                    : 'bg-slate-100 border-slate-300 text-slate-700'
                }`}
              >
                {activeTenant.plan || terms.workspaceBadge}
              </span>
              {hasDemoData && (
                <span
                  className="hidden xl:inline text-[11px] text-amber-800 font-medium truncate"
                  title={DEMO_BANNER_TEXT}
                >
                  · Demo Data
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Open operational notifications"
                className="relative inline-flex items-center justify-center w-9 h-8 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {unreadAlertsCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                    {unreadAlertsCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => setNotifOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                    <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                      <span className="text-xs font-semibold text-slate-900">
                        Operational Alerts ({unreadAlertsCount} unread)
                      </span>
                      {operationalAlerts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setReadAlertIds(operationalAlerts.map((a) => a.id))}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {operationalAlerts.length === 0 ? (
                        <div className="p-6 text-center text-xs text-slate-500">
                          All clear — no active compliance, HSE, or approval alerts for your role.
                        </div>
                      ) : (
                        operationalAlerts.map((alert) => {
                          const isRead = readAlertIds.includes(alert.id);
                          return (
                            <button
                              key={alert.id}
                              type="button"
                              onClick={() => {
                                setReadAlertIds((prev) =>
                                  prev.includes(alert.id) ? prev : [...prev, alert.id]
                                );
                                setNotifOpen(false);
                                navigate(alert.route);
                              }}
                              className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer flex items-start gap-2.5 ${
                                isRead ? 'opacity-70' : 'bg-white'
                              }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                                  alert.severity === 'critical'
                                    ? 'bg-red-600'
                                    : alert.severity === 'warning'
                                    ? 'bg-amber-500'
                                    : 'bg-sky-600'
                                }`}
                              />
                              <div className="min-w-0 flex-1">
                                <div className="text-xs font-semibold text-slate-900 truncate">
                                  {alert.title}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                                  {alert.detail}
                                </div>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                    <div className="px-3 py-2.5 border-t border-slate-200 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          setAlertsCenterOpen(true);
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Open Alerts Center (WhatsApp &amp; Email)
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
            <DatabaseBridgeBadge onClick={() => navigate('settings')} />
            {canAccess('pending-sync') && (
              <button
                type="button"
                onClick={() => navigate('pending-sync')}
                className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-lg border whitespace-nowrap cursor-pointer ${
                  isOnline
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>
                {pendingSyncCount > 0 && <span className="font-mono">({pendingSyncCount})</span>}
              </button>
            )}
            {canSubmitFieldReport && (
              <button
                type="button"
                onClick={() => navigate('field-report', { draftId: null })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <ClipboardPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Field Report</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Content */}
        <main id="main-workspace" tabIndex={-1} className="flex-1 p-3.5 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto pb-20 lg:pb-10 overflow-x-hidden">
          {dataError && (
            <div className="mb-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-4 py-3 text-xs">
              {dataError}
            </div>
          )}
          {!isPlatformUser && route !== 'billing' && (tenantQuota.isSuspended || tenantQuota.trialExpired) && (
            <div
              className={`mb-4 rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                tenantQuota.isSuspended
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <div>
                <span className="font-semibold">
                  {tenantQuota.isSuspended
                    ? `${activeTenant.name} is currently suspended.`
                    : `${activeTenant.name} 14-day evaluation trial has ended.`}
                </span>{' '}
                <span>
                  {tenantQuota.isSuspended
                    ? 'New project creation is paused until subscription billing is resolved.'
                    : 'Choose a paid plan or request a trial extension to keep onboarding sites.'}
                </span>
              </div>
              {canAccess('billing') && (
                <button
                  type="button"
                  onClick={() => navigate('billing')}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer shrink-0 self-start sm:self-auto"
                >
                  Open Plan &amp; Billing
                </button>
              )}
            </div>
          )}
          {loadingData ? (
            <div className="space-y-4">
              <div className="h-8 w-64 bg-slate-200 rounded animate-pulse" />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : (
            renderPage()
          )}
        </main>

        {/* Mobile Bottom Thumb Navigation (role-filtered) */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 h-16 bg-white/95 backdrop-blur border-t border-slate-200 flex z-30 no-print">
          {roleWorkspace.mobileRoutes
            .map((routeName) => {
              const mobileItem: {
                route: PageRoute;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              } =
                routeName === 'dashboard'
                  ? { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }
                  : routeName === 'projects'
                  ? { route: 'projects', label: 'Projects', icon: FolderKanban }
                  : routeName === 'field-report'
                  ? { route: 'field-report', label: 'Report', icon: ClipboardPlus }
                  : routeName === 'drafts'
                  ? { route: 'drafts', label: 'Drafts', icon: FileText }
                  : routeName === 'review-queue'
                  ? { route: 'review-queue', label: 'Review', icon: CheckSquare }
                  : routeName === 'evidence'
                  ? { route: 'evidence', label: 'Evidence', icon: Images }
                  : routeName === 'inspections'
                  ? { route: 'inspections', label: 'Quality', icon: ClipboardCheck }
                  : routeName === 'payments'
                  ? { route: 'payments', label: 'Payments', icon: Receipt }
                  : routeName === 'tenders'
                  ? { route: 'tenders', label: 'Tenders', icon: Gavel }
                  : routeName === 'claims'
                  ? { route: 'claims', label: 'Claims', icon: FileSpreadsheet }
                  : routeName === 'compliance'
                  ? { route: 'compliance', label: 'Compliance', icon: FileCheck }
                  : routeName === 'variations'
                  ? { route: 'variations', label: 'Variations', icon: GitBranch }
                  : routeName === 'reports'
                  ? { route: 'reports', label: 'Reports', icon: BarChart3 }
                  : { route: 'map', label: 'Map', icon: MapPin };
              return mobileItem;
            })
            .filter((item) => canAccess(item.route))
            .map((item) => {
              const Icon = item.icon;
              const active = route === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => navigate(item.route, item.route === 'field-report' ? { draftId: null } : undefined)}
                  className={`flex-1 flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer ${
                    active ? 'text-amber-800' : 'text-slate-500'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>
      </div>

      <OfflineIndicator />
      <SessionWarningModal
        open={sessionWarningOpen && !isDemoSession}
        remainingSeconds={sessionRemainingSeconds}
        onExtend={extendSession}
        onLogout={logout}
      />
      <DemoExpiredModal
        open={isDemoSession && demoExpired && !isAdminDemoPreview}
        visitorName={demoVisitorName}
        visitorEmail={demoVisitorEmail}
        visitorOrganisation={demoVisitorOrganisation}
        durationMinutes={demoDurationMinutes}
        onCreateAccount={exitDemoToCreateAccount}
        onRequestExtension={(note) =>
          submitSoftGatePilotRequest({
            action: 'create_real_account',
            workEmail: demoVisitorEmail || 'demo@sandbox.ng3gridx.example',
            organisation: demoVisitorOrganisation || demoVisitorName || 'Timed Demo Visitor',
            note,
          })
        }
        onExitToLogin={() => endDemoSession({ expired: true })}
      />
      <DemoSoftGateModal
        open={softGateState.open}
        action={softGateState.action}
        contextLabel={softGateState.contextLabel}
        defaultOrganisation={demoVisitorOrganisation || demoRefSlug || ''}
        onClose={closeSoftGate}
        onCreateAccount={exitDemoToCreateAccount}
        onSubmitPilotRequest={submitSoftGatePilotRequest}
      />
      <AlertsCenterModal
        open={alertsCenterOpen}
        onClose={() => setAlertsCenterOpen(false)}
      />

      {/* Toast Stack */}
      <div className="fixed bottom-20 lg:bottom-5 left-4 right-4 sm:left-auto sm:right-4 z-50 space-y-2 sm:max-w-sm sm:w-full pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 p-3.5 rounded-lg border shadow-sm text-xs font-medium ${
              t.tone === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : t.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-white border-slate-300 text-slate-900'
            }`}
          >
            {t.tone === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
            ) : (
              <Info className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-snug">{t.text}</span>
            <button type="button" onClick={() => dismissToast(t.id)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TenantProvider>
        <AppProvider>
          <WorkspaceShell />
        </AppProvider>
      </TenantProvider>
    </ErrorBoundary>
  );
}

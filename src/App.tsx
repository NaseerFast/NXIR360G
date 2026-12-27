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
} from 'lucide-react';
import { TenantProvider, useTenant } from './context/TenantContext';
import { AppProvider, useApp } from './context/AppContext';
import { DatabaseBridgeBadge } from './components/DatabaseBridgeBadge';
import {
  AccessRestrictedView,
  AccountStatusGate,
  SessionTimerBadge,
  SessionWarningModal,
} from './components/AuthGuards';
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
import { DEMO_BANNER_TEXT } from './data/demoSeedData';
import { MasterAdminView } from './components/MasterAdminView';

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
      { route: 'inspections', label: 'Inspections', icon: ClipboardCheck },
      { route: 'instructions', label: 'Consultant Instructions', icon: FileWarning },
    ],
  },
  {
    title: 'Commercial & Admin',
    items: [
      { route: 'payments', label: 'Payment Certificates', icon: Receipt },
      { route: 'variations', label: 'Variations', icon: GitBranch },
      { route: 'reports', label: 'Reports', icon: BarChart3 },
      { route: 'users', label: 'Users & Roles', icon: Users },
      { route: 'settings', label: 'System Settings', icon: Settings },
    ],
  },
];

function WorkspaceShell() {
  const {
    authReady,
    isAuthenticated,
    profile,
    activeRole,
    previewRole,
    setPreviewRole,
    route,
    navigate,
    loadingData,
    dataError,
    hasDemoData,
    isOnline,
    offlineQueue,
    fieldReports,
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
  } = useApp();

  const {
    tenants,
    activeTenant,
    activeTenantId,
    setActiveTenantId,
    terms,
  } = useTenant();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const canSwitchTenant = isPlatformUser;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#f5f7fa] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white font-display font-bold flex items-center justify-center mx-auto">
            NX
          </div>
          <div className="text-sm text-slate-600">Loading NXIR360 Connect...</div>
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

  const pendingSyncCount = offlineQueue.filter((q) => q.syncState !== 'Draft').length;
  const draftCount = offlineQueue.filter((q) => q.syncState === 'Draft').length;
  const awaitingReviewCount = fieldReports.filter(
    (r) => r.submissionStatus === 'Submitted' || r.submissionStatus === 'Under review'
  ).length;
  const canSubmitFieldReport = hasPermission('fieldReport.submit');

  const visibleNavGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccess(item.route)),
  })).filter((group) => group.items.length > 0);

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
      case 'variations':
        return <VariationsView />;
      case 'reports':
        return <ReportsView />;
      case 'users':
        return <UsersAdminView />;
      case 'settings':
        return <SystemSettingsView />;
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
            NX
          </div>
          <span className="font-display font-bold text-white text-sm tracking-tight whitespace-nowrap">
            NXIR360 Connect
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
        {visibleNavGroups.map((group) => (
          <div key={group.title} className="space-y-1">
            <div className="px-2.5 text-[11px] font-semibold text-slate-400 mb-1.5">
              {group.title}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive =
                route === item.route ||
                (item.route === 'projects' && (route === 'project-details' || route === 'site-details'));
              const badge =
                item.route === 'pending-sync' && pendingSyncCount > 0
                  ? pendingSyncCount
                  : item.route === 'drafts' && draftCount > 0
                  ? draftCount
                  : item.route === 'review-queue' && awaitingReviewCount > 0
                  ? awaitingReviewCount
                  : 0;
              const label =
                item.route === 'payments'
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
        {profile.role === 'Administrator' && (
          <div>
            <label className="block text-[10px] text-slate-400 mb-1">Role View</label>
            <select
              value={previewRole || profile.role}
              onChange={(e) => {
                const val = e.target.value as UserRole;
                setPreviewRole(val === profile.role ? null : val);
              }}
              className="w-full h-8 px-2 text-xs bg-slate-800 text-slate-100 border border-slate-700 rounded"
            >
              {['Administrator', 'Executive', 'Project Manager', 'Site Engineer', 'Consultant', 'Finance'].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        )}
        <SessionTimerBadge remainingSeconds={sessionRemainingSeconds} onExtend={extendSession} />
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
                    navigate('dashboard', { projectId: null, siteId: null });
                  }}
                  className="h-8 max-w-[200px] sm:max-w-[260px] px-2 text-xs font-semibold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:border-slate-500 cursor-pointer truncate"
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.shortName} · {t.organizationType || (t.sectorType === 'PRIVATE' ? 'Private' : 'Gov')}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-xs font-semibold text-slate-900 truncate max-w-[200px]">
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
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1440px] w-full mx-auto pb-20 lg:pb-10">
          {dataError && (
            <div className="mb-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-4 py-3 text-xs">
              {dataError}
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
          {(
            [
              { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
              { route: 'projects', label: 'Projects', icon: FolderKanban },
              { route: 'field-report', label: 'Report', icon: ClipboardPlus },
              { route: 'review-queue', label: 'Review', icon: CheckSquare },
              { route: 'payments', label: 'Finance', icon: Receipt },
              { route: 'map', label: 'Map', icon: MapPin },
            ] as const
          )
            .filter((item) => canAccess(item.route))
            .slice(0, 4)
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

      <SessionWarningModal
        open={sessionWarningOpen}
        remainingSeconds={sessionRemainingSeconds}
        onExtend={extendSession}
        onLogout={logout}
      />

      {/* Toast Stack */}
      <div className="fixed bottom-20 lg:bottom-5 right-4 z-50 space-y-2 max-w-sm w-full pointer-events-none">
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

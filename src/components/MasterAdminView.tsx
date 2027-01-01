import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import {
  Building2,
  Plus,
  ShieldCheck,
  Users,
  ExternalLink,
  Pencil,
  Ban,
  CheckCircle2,
  Trash2,
  Timer,
  CreditCard,
  Clock3,
  Receipt,
  Activity,
} from 'lucide-react';
import { DemoAccessManagementPanel } from './DemoAccessManagementPanel';
import { VisitorAnalyticsPanel } from './VisitorAnalyticsPanel';
import { useApp } from '../context/AppContext';
import { GOV_TENANT_ID, useTenant } from '../context/TenantContext';
import {
  PLATFORM_ROLES,
  PLATFORM_ROLE_META,
  platformRoleHasPermission,
} from '../config/permissions';
import { computeMonthlyEquivalentNgn, computePlanPrice } from '../config/billingPlans';
import type {
  BillingCycle,
  BillingInvoiceStatus,
  OrganizationType,
  PlatformRole,
  Tenant,
  TenantPlan,
  TenantSector,
  TenantStatus,
} from '../types';
import { formatNaira } from '../utils/calculations';
import {
  ConfirmDialog,
  KpiCard,
  Modal,
  PageHeader,
  StatusTag,
} from './ui/Primitives';

const ORG_TYPES: OrganizationType[] = [
  'Construction Company',
  'Federal / State Government',
  'Real Estate Developer',
  'Engineering Consultancy',
  'Infrastructure Agency',
];

const PLANS: TenantPlan[] = ['Trial', 'Starter', 'Growth', 'Enterprise', 'Government'];
const STATUSES: TenantStatus[] = ['Active', 'Trial', 'Suspended'];
const ACCENT_OPTIONS = ['#0f766e', '#b45309', '#0369a1', '#475569', '#7c2d12', '#1d4ed8'];

interface OrgFormState {
  name: string;
  shortName: string;
  code: string;
  organizationType: OrganizationType;
  sectorType: TenantSector;
  plan: TenantPlan;
  status: TenantStatus;
  state: string;
  primaryContactName: string;
  primaryContactEmail: string;
  maxUsers: string;
  maxProjects: string;
  accentColor: string;
  description: string;
}

const EMPTY_FORM: OrgFormState = {
  name: '',
  shortName: '',
  code: '',
  organizationType: 'Construction Company',
  sectorType: 'PRIVATE',
  plan: 'Growth',
  status: 'Active',
  state: 'Lagos',
  primaryContactName: '',
  primaryContactEmail: '',
  maxUsers: '50',
  maxProjects: '25',
  accentColor: '#0369a1',
  description: '',
};

export function MasterAdminView() {
  const {
    allProjects,
    allTeamDirectory,
    allUsersAdminList,
    allAuditLogs,
    allBillingInvoices,
    activePlatformRole,
    isMasterAdmin,
    createTenant,
    updateTenant,
    deleteTenant,
    updateUserPlatformRole,
    updateBillingInvoiceStatus,
    extendTenantTrial,
    issueManualBillingInvoice,
    setTenantSubscriptionStatus,
    authProvider,
    navigate,
    notify,
  } = useApp();
  const { tenants, activeTenantId, setActiveTenantId } = useTenant();

  const canViewCrossTenant = platformRoleHasPermission(activePlatformRole, 'platform.tenants.switch');
  const canManageDemos = platformRoleHasPermission(activePlatformRole, 'platform.demo.manage');
  const canManageBilling = platformRoleHasPermission(activePlatformRole, 'platform.billing.manage');
  const canCreateOrg = platformRoleHasPermission(activePlatformRole, 'platform.tenants.create');
  const canEditOrg = platformRoleHasPermission(activePlatformRole, 'platform.tenants.edit');
  const canDeleteOrg = platformRoleHasPermission(activePlatformRole, 'platform.tenants.delete');
  const canManageStaff = platformRoleHasPermission(activePlatformRole, 'platform.staff.manage');
  const canSwitch = canViewCrossTenant;

  const defaultTab: 'orgs' | 'staff' | 'overview' | 'billing' | 'visitor-analytics' | 'demo-access' =
    canViewCrossTenant
      ? 'orgs'
      : canManageBilling
      ? 'billing'
      : 'visitor-analytics';
  const [tab, setTab] = useState<
    'orgs' | 'staff' | 'overview' | 'billing' | 'visitor-analytics' | 'demo-access'
  >(defaultTab);
  const [invoiceFilter, setInvoiceFilter] = useState<'ALL' | BillingInvoiceStatus>('ALL');
  const [manualInvoiceOpen, setManualInvoiceOpen] = useState(false);
  const [manualInvForm, setManualInvForm] = useState<{
    tenantId: string;
    plan: TenantPlan;
    cycle: BillingCycle;
    notes: string;
  }>({
    tenantId: GOV_TENANT_ID,
    plan: 'Growth',
    cycle: 'Annual',
    notes: '',
  });
  const [issuingInvoice, setIssuingInvoice] = useState(false);

  useEffect(() => {
    const allowed =
      (tab === 'orgs' && canViewCrossTenant) ||
      (tab === 'staff' && canViewCrossTenant) ||
      (tab === 'overview' && canViewCrossTenant) ||
      (tab === 'billing' && canManageBilling) ||
      (tab === 'visitor-analytics' && canManageDemos) ||
      (tab === 'demo-access' && canManageDemos);
    if (!allowed) {
      setTab(defaultTab);
    }
  }, [tab, canViewCrossTenant, canManageBilling, canManageDemos, defaultTab]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [form, setForm] = useState<OrgFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteTenant, setConfirmDeleteTenant] = useState<Tenant | null>(null);

  const tenantMetrics = useMemo(() => {
    return tenants.map((t) => {
      const tProjects = allProjects.filter((p) => (p.tenantId || GOV_TENANT_ID) === t.id);
      const tTeam = allTeamDirectory.filter((m) => (m.tenantId || GOV_TENANT_ID) === t.id);
      const tUsers = allUsersAdminList.filter((u) => (u.tenantId || GOV_TENANT_ID) === t.id);
      const contractValue = tProjects.reduce((sum, p) => sum + Number(p.contractValue || 0), 0);
      return {
        tenant: t,
        projectCount: tProjects.length,
        memberCount: Math.max(tUsers.length, tTeam.length),
        contractValue,
      };
    });
  }, [tenants, allProjects, allTeamDirectory, allUsersAdminList]);

  const totalContractValue = useMemo(
    () => allProjects.reduce((sum, p) => sum + Number(p.contractValue || 0), 0),
    [allProjects]
  );

  const totalMembers = Math.max(allUsersAdminList.length, allTeamDirectory.length);

  const chartData = useMemo(
    () =>
      tenantMetrics.map((m) => ({
        name: m.tenant.shortName || m.tenant.code,
        valueBillions: Number((m.contractValue / 1e9).toFixed(2)),
        projects: m.projectCount,
      })),
    [tenantMetrics]
  );

  const openCreateModal = () => {
    setEditingTenant(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (t: Tenant) => {
    setEditingTenant(t);
    setForm({
      name: t.name,
      shortName: t.shortName,
      code: t.code,
      organizationType: t.organizationType || (t.sectorType === 'GOVERNMENT' ? 'Federal / State Government' : 'Construction Company'),
      sectorType: t.sectorType,
      plan: t.plan || (t.sectorType === 'GOVERNMENT' ? 'Government' : 'Growth'),
      status: t.status || 'Active',
      state: t.state || '',
      primaryContactName: t.primaryContactName || '',
      primaryContactEmail: t.primaryContactEmail || '',
      maxUsers: String(t.maxUsers || 50),
      maxProjects: String(t.maxProjects || 25),
      accentColor: t.accentColor || '#0369a1',
      description: t.description || '',
    });
    setModalOpen(true);
  };

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.code.trim()) {
      notify('error', 'Organization name and code are required.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        shortName: (form.shortName.trim() || form.code.trim()).toUpperCase(),
        code: form.code.trim().toUpperCase(),
        organizationType: form.organizationType,
        sectorType: form.sectorType,
        plan: form.plan,
        status: form.status,
        state: form.state.trim(),
        primaryContactName: form.primaryContactName.trim(),
        primaryContactEmail: form.primaryContactEmail.trim(),
        maxUsers: Math.max(1, Number(form.maxUsers) || 50),
        maxProjects: Math.max(1, Number(form.maxProjects) || 25),
        accentColor: form.accentColor,
        description: form.description.trim(),
        defaultMapCenter: editingTenant?.defaultMapCenter || {
          longitude: 8.6753,
          latitude: 9.082,
          zoom: 5.5,
        },
      };
      if (editingTenant) {
        await updateTenant(editingTenant.id, payload);
      } else {
        const newId = await createTenant(payload);
        setActiveTenantId(newId);
      }
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleEnterWorkspace = (tenantId: string) => {
    setActiveTenantId(tenantId);
    navigate('dashboard');
  };

  const handleToggleSuspend = async (t: Tenant) => {
    const nextStatus: TenantStatus = t.status === 'Suspended' ? 'Active' : 'Suspended';
    await updateTenant(t.id, { status: nextStatus });
  };

  const staffUsers = useMemo(() => {
    return [...allUsersAdminList].sort((a, b) => {
      const aRank = a.platformRole && a.platformRole !== 'None' ? 0 : 1;
      const bRank = b.platformRole && b.platformRole !== 'None' ? 0 : 1;
      if (aRank !== bRank) return aRank - bRank;
      return a.name.localeCompare(b.name);
    });
  }, [allUsersAdminList]);

  const billingSummary = useMemo(() => {
    const activePayingTenants = tenants.filter(
      (t) => (t.status || 'Active') === 'Active' && (t.plan || 'Growth') !== 'Trial'
    );
    const mrr = activePayingTenants.reduce(
      (sum, t) => sum + computeMonthlyEquivalentNgn(t.plan, t.billingCycle || 'Annual'),
      0
    );
    const arr = mrr * 12;
    const pendingInvoices = allBillingInvoices.filter(
      (i) => i.status === 'Pending' || i.status === 'Overdue'
    );
    const pendingBalance = pendingInvoices.reduce((sum, i) => sum + i.amount, 0);
    const trialCount = tenants.filter((t) => t.status === 'Trial' || t.plan === 'Trial').length;
    const suspendedCount = tenants.filter((t) => t.status === 'Suspended').length;
    return {
      mrr,
      arr,
      pendingCount: pendingInvoices.length,
      pendingBalance,
      activePaidCount: activePayingTenants.length,
      trialCount,
      suspendedCount,
    };
  }, [tenants, allBillingInvoices]);

  const filteredBillingInvoices = useMemo(() => {
    if (invoiceFilter === 'ALL') return allBillingInvoices;
    return allBillingInvoices.filter((i) => i.status === invoiceFilter);
  }, [allBillingInvoices, invoiceFilter]);

  const openManualInvoiceFor = (t?: Tenant) => {
    const target = t || tenants[0];
    if (!target) return;
    setManualInvForm({
      tenantId: target.id,
      plan: target.plan && target.plan !== 'Trial' ? target.plan : 'Growth',
      cycle: target.billingCycle || 'Annual',
      notes: '',
    });
    setManualInvoiceOpen(true);
  };

  const handleIssueManualInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setIssuingInvoice(true);
    try {
      const created = await issueManualBillingInvoice(manualInvForm);
      if (created) {
        setManualInvoiceOpen(false);
      }
    } finally {
      setIssuingInvoice(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Master Admin Console"
        subtitle={`Platform-wide SaaS control plane · Active role: ${PLATFORM_ROLE_META[activePlatformRole].label}`}
        actions={
          <div className="flex items-center gap-2">
            {canCreateOrg && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New Organization
              </button>
            )}
          </div>
        }
      />

      {/* Platform KPI Strip (hidden for Demo-only Sales role) */}
      {canViewCrossTenant && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <KpiCard
            label="Client Organizations"
            value={tenants.length}
            subtext={`${tenants.filter((t) => (t.status || 'Active') === 'Active').length} active · ${tenants.filter((t) => t.status === 'Trial').length} trial`}
          />
          <KpiCard
            label="Total Platform Users"
            value={totalMembers}
            subtext="Across all company & government teams"
          />
          <KpiCard
            label="Active Projects Managed"
            value={allProjects.length}
            subtext="Strictly isolated per tenant workspace"
          />
          <KpiCard
            label="Combined Contract Value"
            value={formatNaira(totalContractValue, true)}
            subtext="All active & completed tenant portfolios"
          />
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg w-full sm:w-fit overflow-x-auto">
        {canViewCrossTenant && (
          <>
            <button
              type="button"
              onClick={() => setTab('orgs')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                tab === 'orgs' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              Organizations ({tenants.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('staff')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                tab === 'staff' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Platform Staff & Sub-Roles
            </button>
            <button
              type="button"
              onClick={() => setTab('overview')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                tab === 'overview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Cross-Tenant Overview
            </button>
          </>
        )}
        {canManageBilling && (
          <button
            type="button"
            onClick={() => setTab('billing')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              tab === 'billing' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5" />
            Billing &amp; Subscriptions
            {billingSummary.pendingCount > 0 && (
              <span className="font-mono text-[10px] font-bold bg-amber-600 text-white px-1.5 py-0.5 rounded">
                {billingSummary.pendingCount}
              </span>
            )}
          </button>
        )}
        {canManageDemos && (
          <>
            <button
              type="button"
              onClick={() => setTab('visitor-analytics')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                tab === 'visitor-analytics'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              Visitor Analytics
            </button>
            <button
              type="button"
              onClick={() => setTab('demo-access')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                tab === 'demo-access'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              Archived Demo Logs
            </button>
          </>
        )}
      </div>

      {/* Tab 1: Organizations Directory */}
      {tab === 'orgs' && canViewCrossTenant && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-500">
                  <th className="py-3 px-4">Organization</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Plan / Quota</th>
                  <th className="py-3 px-4 text-right">Projects</th>
                  <th className="py-3 px-4 text-right">Team</th>
                  <th className="py-3 px-4 text-right">Portfolio Value</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tenantMetrics.map(({ tenant, projectCount, memberCount, contractValue }) => {
                  const isCurrent = tenant.id === activeTenantId;
                  const tStatus = tenant.status || 'Active';
                  return (
                    <tr key={tenant.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="flex items-start gap-2.5">
                          <span
                            className="w-2.5 h-2.5 rounded-sm mt-1.5 shrink-0"
                            style={{ backgroundColor: tenant.accentColor || '#0f766e' }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 flex items-center gap-2">
                              <span className="truncate">{tenant.name}</span>
                              {isCurrent && (
                                <span className="text-[10px] font-medium text-amber-800">
                                  · Active
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 font-mono tabular-nums">
                              {tenant.code}
                              {tenant.state ? ` · ${tenant.state}` : ''}
                              {tenant.primaryContactName ? ` · ${tenant.primaryContactName}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {tenant.organizationType ||
                          (tenant.sectorType === 'GOVERNMENT'
                            ? 'Federal / State Government'
                            : 'Private Organization')}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{tenant.plan || 'Enterprise'}</div>
                        <div className="text-[11px] font-mono tabular-nums text-slate-500">
                          {tenant.maxUsers ?? 50} seats · {tenant.maxProjects ?? 25} proj
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-900">
                        {projectCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-900">
                        {memberCount}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-900 whitespace-nowrap">
                        {formatNaira(contractValue, true)}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusTag label={tStatus} />
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1">
                          {canSwitch && (
                            <button
                              type="button"
                              onClick={() => handleEnterWorkspace(tenant.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                              title={`Open ${tenant.name} workspace`}
                            >
                              Open
                              <ExternalLink className="w-3 h-3" />
                            </button>
                          )}
                          {canEditOrg && (
                            <button
                              type="button"
                              onClick={() => openEditModal(tenant)}
                              className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
                              title="Edit organization"
                              aria-label={`Edit ${tenant.name}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canEditOrg && tenant.id !== GOV_TENANT_ID && (
                            <button
                              type="button"
                              onClick={() => handleToggleSuspend(tenant)}
                              className="p-1.5 text-slate-600 hover:text-amber-800 hover:bg-amber-50 rounded-md cursor-pointer"
                              title={tStatus === 'Suspended' ? 'Reactivate organization' : 'Suspend organization'}
                              aria-label={tStatus === 'Suspended' ? `Reactivate ${tenant.name}` : `Suspend ${tenant.name}`}
                            >
                              {tStatus === 'Suspended' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Ban className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          {canDeleteOrg && tenant.id !== GOV_TENANT_ID && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTenant(tenant)}
                              className="p-1.5 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-md cursor-pointer"
                              title="Delete organization"
                              aria-label={`Delete ${tenant.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Platform Staff & Sub-Roles under Master Admin */}
      {tab === 'staff' && canViewCrossTenant && (
        <div className="space-y-5">
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {PLATFORM_ROLES.filter((r) => r !== 'None').map((role) => (
              <div key={role} className="bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
                <div className="text-sm font-semibold text-slate-900">
                  {PLATFORM_ROLE_META[role].label}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {PLATFORM_ROLE_META[role].scope}
                </p>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Platform Team Assignments</h3>
                <p className="text-xs text-slate-500">
                  {isMasterAdmin
                    ? 'As Master Admin, you can delegate sub-roles under you for onboarding, support, billing, or auditing.'
                    : 'Only the Master Admin owner can modify platform staff sub-roles.'}
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">User</th>
                    <th className="py-2.5 px-4">Home Organization</th>
                    <th className="py-2.5 px-4">Org Role</th>
                    <th className="py-2.5 px-4">Platform Role</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {staffUsers.map((u) => {
                    const homeOrg = tenants.find((t) => t.id === (u.tenantId || GOV_TENANT_ID));
                    const currentPlatformRole: PlatformRole =
                      u.email.toLowerCase() === 'jaafar.nasir71@gmail.com'
                        ? 'Master Admin'
                        : u.platformRole || 'None';
                    const isOwner = u.email.toLowerCase() === 'jaafar.nasir71@gmail.com';
                    return (
                      <tr key={u.uid} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-900 text-xs">{u.name}</div>
                          <div className="text-[11px] text-slate-500">{u.email}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          {homeOrg?.name || u.organisation}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">{u.role}</td>
                        <td className="py-3 px-4">
                          <select
                            value={currentPlatformRole}
                            disabled={!canManageStaff || isOwner}
                            onChange={(e) =>
                              updateUserPlatformRole(u.uid, e.target.value as PlatformRole)
                            }
                            className="h-8 px-2.5 text-xs bg-white border border-slate-300 rounded-md disabled:bg-slate-100 disabled:text-slate-600"
                            aria-label={`Platform role for ${u.name}`}
                          >
                            {PLATFORM_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {PLATFORM_ROLE_META[r].label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                  {staffUsers.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-500">
                        No registered user accounts loaded yet. Sign in with Firebase to manage platform staff.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Cross-Tenant Overview & Recent Activity */}
      {tab === 'overview' && canViewCrossTenant && (
        <div className="grid lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
            <h3 className="text-sm font-semibold text-slate-900">Portfolio Value by Organization (₦ Billions)</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-4">
              Live comparison across every registered company, developer, and government tenant.
            </p>
            <div className="h-[280px] w-full mt-auto">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip
                    formatter={(val) => [`₦${val}B`, 'Contract Value']}
                    contentStyle={{
                      fontSize: '12px',
                      borderRadius: '8px',
                      borderColor: '#e2e8f0',
                    }}
                  />
                  <Bar dataKey="valueBillions" fill="#0f172a" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
            <h3 className="text-sm font-semibold text-slate-900">Recent Cross-Tenant Audit Events</h3>
            <p className="text-xs text-slate-500 mt-0.5 mb-3">
              Latest administrative and field updates across all organizations.
            </p>
            <div className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
              {allAuditLogs.slice(0, 12).map((log) => {
                const org = tenants.find((t) => t.id === (log.tenantId || GOV_TENANT_ID));
                return (
                  <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 truncate">{log.action}</span>
                      <span className="font-mono text-[10px] text-slate-400 shrink-0">
                        {org?.shortName || 'SYS'}
                      </span>
                    </div>
                    <div className="text-slate-600 truncate">
                      {log.userName} · {log.recordType}
                      {log.newValue ? ` — ${log.newValue}` : ''}
                    </div>
                  </div>
                );
              })}
              {allAuditLogs.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-500">
                  No audit activity recorded yet.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Billing & Subscriptions Control Plane */}
      {tab === 'billing' && canManageBilling && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <KpiCard
              label="Simulated Demo MRR"
              value={formatNaira(billingSummary.mrr, true)}
              subtext="Monthly recurring equivalent from Active orgs"
            />
            <KpiCard
              label="Annualized Run Rate (ARR)"
              value={formatNaira(billingSummary.arr, true)}
              subtext="Demo Sandbox SaaS run rate"
            />
            <KpiCard
              label="Pending / Overdue Invoices"
              value={formatNaira(billingSummary.pendingBalance, true)}
              subtext={`${billingSummary.pendingCount} awaiting confirmation or collection`}
              tone={billingSummary.pendingCount > 0 ? 'amber' : 'neutral'}
            />
            <KpiCard
              label="Subscription Mix"
              value={`${billingSummary.activePaidCount} Paid`}
              subtext={`${billingSummary.trialCount} trial · ${billingSummary.suspendedCount} suspended`}
              tone={billingSummary.suspendedCount > 0 ? 'red' : 'emerald'}
            />
          </div>

          {/* Organization Subscriptions & Trial Controls */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Organization Subscriptions &amp; Quotas</h3>
                <p className="text-xs text-slate-500">
                  Extend trial windows, issue manual invoices, or suspend/reactivate workspaces.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openManualInvoiceFor()}
                className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer self-start sm:self-auto"
              >
                <Receipt className="w-3.5 h-3.5" />
                Issue Manual Invoice
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Organization</th>
                    <th className="py-2.5 px-3">Plan / Cycle</th>
                    <th className="py-2.5 px-3">Seat &amp; Project Usage</th>
                    <th className="py-2.5 px-3">Renewal / Trial End</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Billing Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {tenantMetrics.map(({ tenant, projectCount, memberCount }) => {
                    const maxSeats = tenant.maxUsers ?? 50;
                    const maxProj = tenant.maxProjects ?? 25;
                    const tStatus = tenant.status || 'Active';
                    const isTrial = tStatus === 'Trial' || tenant.plan === 'Trial';
                    return (
                      <tr key={tenant.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{tenant.name}</div>
                          <div className="font-mono text-[11px] text-slate-500">
                            {tenant.code} · {tenant.billingEmail || tenant.primaryContactEmail || 'no billing email'}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-slate-900">{tenant.plan || 'Growth'}</div>
                          <div className="text-[11px] text-slate-500">
                            {tenant.billingCycle || 'Annual'}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-700">
                          <div>{memberCount} / {maxSeats} seats</div>
                          <div>{projectCount} / {maxProj} projects</div>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-slate-600">
                          {isTrial
                            ? `Trial ends ${tenant.trialEndsAt || 'in 14d'}`
                            : tenant.currentPeriodEnd
                            ? `Renews ${tenant.currentPeriodEnd}`
                            : 'Active period'}
                        </td>
                        <td className="py-3 px-3">
                          <StatusTag label={tStatus} />
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isTrial && (
                              <button
                                type="button"
                                onClick={() => void extendTenantTrial(tenant.id, 14)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                              >
                                <Clock3 className="w-3 h-3" />
                                +14d Trial
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openManualInvoiceFor(tenant)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                            >
                              Invoice
                            </button>
                            {tenant.id !== GOV_TENANT_ID && (
                              <button
                                type="button"
                                onClick={() =>
                                  void setTenantSubscriptionStatus(
                                    tenant.id,
                                    tStatus === 'Suspended' ? 'Active' : 'Suspended'
                                  )
                                }
                                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                                  tStatus === 'Suspended'
                                    ? 'text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100'
                                    : 'text-red-800 bg-red-50 border border-red-200 hover:bg-red-100'
                                }`}
                              >
                                {tStatus === 'Suspended' ? 'Reactivate' : 'Suspend'}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Cross-Tenant Invoice Queue */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Cross-Tenant Demo Invoice Queue</h3>
                <p className="text-xs text-slate-500">
                  Confirm simulated bank transfers or mark overdue invoices paid to automatically activate client plans.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                {(['ALL', 'Pending', 'Overdue', 'Paid', 'Failed', 'Void'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setInvoiceFilter(st)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                      invoiceFilter === st
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {st === 'ALL' ? 'All' : st}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                    <th className="py-2.5 px-4">Invoice</th>
                    <th className="py-2.5 px-3">Organization</th>
                    <th className="py-2.5 px-3">Plan / Cycle</th>
                    <th className="py-2.5 px-3">Channel &amp; Ref</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Settlement Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredBillingInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No invoices match the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredBillingInvoices.map((inv) => {
                      const org = tenants.find((t) => t.id === inv.tenantId);
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 font-mono">
                            <div className="font-semibold text-slate-900">{inv.invoiceNumber}</div>
                            <div className="text-[11px] text-slate-400">{inv.issuedAt}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900">
                              {inv.tenantName || org?.name || inv.tenantId}
                            </div>
                            <div className="text-[11px] text-slate-500">{inv.billingEmail || ''}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900">{inv.plan}</div>
                            <div className="text-[11px] text-slate-500">{inv.cycle}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-slate-700">{inv.paymentChannel}</div>
                            <div className="font-mono text-[11px] text-slate-500">{inv.reference}</div>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                            {formatNaira(inv.amount)}
                          </td>
                          <td className="py-3 px-3">
                            <StatusTag label={inv.status} />
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {(inv.status === 'Pending' ||
                                inv.status === 'Overdue' ||
                                inv.status === 'Failed') && (
                                <button
                                  type="button"
                                  onClick={() => void updateBillingInvoiceStatus(inv.id, 'Paid')}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                                >
                                  Mark Paid &amp; Activate
                                </button>
                              )}
                              {inv.status === 'Pending' && (
                                <button
                                  type="button"
                                  onClick={() => void updateBillingInvoiceStatus(inv.id, 'Overdue')}
                                  className="px-2 py-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-md hover:bg-amber-100 cursor-pointer"
                                >
                                  Overdue
                                </button>
                              )}
                              {(inv.status === 'Pending' ||
                                inv.status === 'Overdue' ||
                                inv.status === 'Failed') && (
                                <button
                                  type="button"
                                  onClick={() => void updateBillingInvoiceStatus(inv.id, 'Void')}
                                  className="px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                                >
                                  Void
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Live Visitor & Demo Analytics Report */}
      {tab === 'visitor-analytics' && canManageDemos && <VisitorAnalyticsPanel />}

      {/* Tab 6: 60-Minute Demo Access Management */}
      {tab === 'demo-access' && canManageDemos && <DemoAccessManagementPanel />}

      {/* Create / Edit Organization Modal */}
      <Modal
        open={modalOpen}
        title={editingTenant ? `Edit ${editingTenant.name}` : 'Create New Organization'}
        subtitle="Each organization receives an isolated workspace with its own projects, team roles, GIS map, and reports."
        onClose={() => setModalOpen(false)}
        size="lg"
      >
        <form onSubmit={handleSaveOrg} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Organization Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Julius Civil Infrastructure Ltd"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Short Name</label>
              <input
                type="text"
                value={form.shortName}
                onChange={(e) => setForm((f) => ({ ...f, shortName: e.target.value }))}
                placeholder="e.g. JCI"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Org Code *</label>
              <input
                type="text"
                required
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="e.g. JCI-NG"
                className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Organization Type</label>
              <select
                value={form.organizationType}
                onChange={(e) => {
                  const orgType = e.target.value as OrganizationType;
                  setForm((f) => ({
                    ...f,
                    organizationType: orgType,
                    sectorType:
                      orgType === 'Federal / State Government' || orgType === 'Infrastructure Agency'
                        ? 'GOVERNMENT'
                        : 'PRIVATE',
                  }));
                }}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {ORG_TYPES.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Terminology Mode</label>
              <select
                value={form.sectorType}
                onChange={(e) => setForm((f) => ({ ...f, sectorType: e.target.value as TenantSector }))}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="PRIVATE">Private / Contractor (Milestone Drawdown & QA/QC)</option>
                <option value="GOVERNMENT">Government / Public Sector (MDA, IPC & BPP)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subscription Plan</label>
              <select
                value={form.plan}
                onChange={(e) => setForm((f) => ({ ...f, plan: e.target.value as TenantPlan }))}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {PLANS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Account Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as TenantStatus }))}
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">HQ State / City</label>
              <input
                type="text"
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                placeholder="e.g. Abuja, Lagos, Kano"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Max Seats</label>
                <input
                  type="number"
                  min={1}
                  value={form.maxUsers}
                  onChange={(e) => setForm((f) => ({ ...f, maxUsers: e.target.value }))}
                  className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Max Projects</label>
                <input
                  type="number"
                  min={1}
                  value={form.maxProjects}
                  onChange={(e) => setForm((f) => ({ ...f, maxProjects: e.target.value }))}
                  className="w-full h-9 px-3 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Primary Contact Name</label>
              <input
                type="text"
                value={form.primaryContactName}
                onChange={(e) => setForm((f) => ({ ...f, primaryContactName: e.target.value }))}
                placeholder="Tenant Admin name"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Primary Contact Email</label>
              <input
                type="email"
                value={form.primaryContactEmail}
                onChange={(e) => setForm((f) => ({ ...f, primaryContactEmail: e.target.value }))}
                placeholder="admin@company.com"
                className="w-full h-9 px-3 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Brand Accent</label>
              <div className="flex items-center gap-2">
                {ACCENT_OPTIONS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, accentColor: hex }))}
                    className={`w-7 h-7 rounded-md cursor-pointer border-2 ${
                      form.accentColor === hex ? 'border-slate-900 scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Select color ${hex}`}
                  />
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                placeholder="Brief portfolio scope for this client organization..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : editingTenant ? 'Save Changes' : 'Create Organization'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDeleteTenant)}
        title="Delete Organization Workspace"
        message={`Remove "${confirmDeleteTenant?.name}" from the platform registry? Existing records remain preserved in storage until purged manually.`}
        confirmLabel="Delete Organization"
        destructive
        onCancel={() => setConfirmDeleteTenant(null)}
        onConfirm={async () => {
          if (confirmDeleteTenant) {
            await deleteTenant(confirmDeleteTenant.id);
          }
          setConfirmDeleteTenant(null);
        }}
      />

      <Modal
        open={manualInvoiceOpen}
        title="Issue Manual Demo Invoice"
        subtitle="Create a pending invoice for an organization. Marking it paid activates the selected plan and quotas."
        onClose={() => setManualInvoiceOpen(false)}
      >
        <form onSubmit={handleIssueManualInvoice} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Organization</label>
            <select
              value={manualInvForm.tenantId}
              onChange={(e) => setManualInvForm((f) => ({ ...f, tenantId: e.target.value }))}
              className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg"
            >
              {tenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.code})
                </option>
              ))}
            </select>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target Plan</label>
              <select
                value={manualInvForm.plan}
                onChange={(e) =>
                  setManualInvForm((f) => ({ ...f, plan: e.target.value as TenantPlan }))
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              >
                {PLANS.filter((p) => p !== 'Trial').map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Billing Cycle</label>
              <select
                value={manualInvForm.cycle}
                onChange={(e) =>
                  setManualInvForm((f) => ({ ...f, cycle: e.target.value as BillingCycle }))
                }
                className="w-full h-9 px-3 text-sm bg-white border border-slate-300 rounded-lg"
              >
                <option value="Monthly">Monthly</option>
                <option value="Annual">Annual</option>
              </select>
            </div>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-slate-600">Calculated Invoice Total</span>
            <span className="font-mono font-bold tabular-nums text-slate-900">
              {formatNaira(computePlanPrice(manualInvForm.plan, manualInvForm.cycle))}
            </span>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Invoice Notes / Purchase Order Reference
            </label>
            <textarea
              rows={2}
              value={manualInvForm.notes}
              onChange={(e) => setManualInvForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="e.g. Annual enterprise renewal PO-2026-041"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setManualInvoiceOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={issuingInvoice}
              className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            >
              {issuingInvoice ? 'Issuing...' : 'Issue Invoice'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

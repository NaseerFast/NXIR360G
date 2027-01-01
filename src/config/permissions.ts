import type { PageRoute, PlatformRole, UserRole } from '../types';

export const ALL_ROLES: readonly UserRole[] = [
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
] as const;

export const PLATFORM_ROLES: readonly PlatformRole[] = [
  'Master Admin',
  'Platform Operations',
  'Platform Support',
  'Platform Billing',
  'Platform Auditor',
  'Sales / Demo Manager',
  'None',
] as const;

export type PlatformPermission =
  | 'platform.console'
  | 'platform.tenants.create'
  | 'platform.tenants.edit'
  | 'platform.tenants.delete'
  | 'platform.tenants.switch'
  | 'platform.staff.manage'
  | 'platform.billing.manage'
  | 'platform.audit.view'
  | 'platform.demo.manage';

export const PLATFORM_ROLE_META: Record<
  PlatformRole,
  { label: string; scope: string; permissions: readonly PlatformPermission[] }
> = {
  'Master Admin': {
    label: 'Master Admin (Owner)',
    scope: 'Full platform ownership: create/delete organizations, assign platform sub-roles, manage billing, oversee demos, and enter any tenant workspace.',
    permissions: [
      'platform.console',
      'platform.tenants.create',
      'platform.tenants.edit',
      'platform.tenants.delete',
      'platform.tenants.switch',
      'platform.staff.manage',
      'platform.billing.manage',
      'platform.audit.view',
      'platform.demo.manage',
    ],
  },
  'Platform Operations': {
    label: 'Platform Operations',
    scope: 'Onboard and edit organizations, manage demo access, monitor delivery across tenants, and step into workspaces for operational support.',
    permissions: [
      'platform.console',
      'platform.tenants.create',
      'platform.tenants.edit',
      'platform.tenants.switch',
      'platform.audit.view',
      'platform.demo.manage',
    ],
  },
  'Platform Support': {
    label: 'Platform Support',
    scope: 'Inspect tenant directory, assist demo visitors, and enter client workspaces to troubleshoot field workflows.',
    permissions: ['platform.console', 'platform.tenants.switch', 'platform.demo.manage'],
  },
  'Platform Billing': {
    label: 'Platform Billing',
    scope: 'Manage subscription plans, seat/project quotas, and suspension status across client organizations.',
    permissions: ['platform.console', 'platform.billing.manage', 'platform.tenants.edit'],
  },
  'Platform Auditor': {
    label: 'Platform Auditor',
    scope: 'Read-only cross-tenant audit logs, compliance review, and portfolio reporting oversight.',
    permissions: ['platform.console', 'platform.audit.view', 'platform.tenants.switch'],
  },
  'Sales / Demo Manager': {
    label: 'Sales / Demo Manager',
    scope: 'Manage 60-minute demo sessions, approve or reject extension requests, and review demo audit logs without accessing paying client organizations or billing.',
    permissions: ['platform.console', 'platform.demo.manage'],
  },
  None: {
    label: 'Organization Member only',
    scope: 'Scoped strictly to their assigned company or government workspace.',
    permissions: [],
  },
};

export function isPlatformStaffRole(role?: PlatformRole | null): boolean {
  return Boolean(role && role !== 'None');
}

export function platformRoleHasPermission(
  role: PlatformRole | undefined | null,
  permission: PlatformPermission
): boolean {
  if (!role || role === 'None') return false;
  return PLATFORM_ROLE_META[role]?.permissions.includes(permission) ?? false;
}

export type Permission =
  | 'dashboard.view'
  | 'projects.view'
  | 'projects.manage'
  | 'projects.delete'
  | 'map.view'
  | 'fieldReport.submit'
  | 'reviewQueue.view'
  | 'reviewQueue.act'
  | 'evidence.view'
  | 'evidence.verify'
  | 'risks.view'
  | 'risks.manage'
  | 'inspections.view'
  | 'inspections.conduct'
  | 'instructions.view'
  | 'instructions.issue'
  | 'finance.view'
  | 'finance.manage'
  | 'tenders.view'
  | 'tenders.manage'
  | 'tenders.evaluate.technical'
  | 'tenders.evaluate.financial'
  | 'tenders.award'
  | 'tenders.bid'
  | 'reports.view'
  | 'reports.export'
  | 'billing.view'
  | 'billing.manage'
  | 'users.manage'
  | 'settings.manage'
  | 'tenants.switch'
  | 'demo.seed';

export interface PermissionMeta {
  key: Permission;
  label: string;
  group: 'Portfolio' | 'Field' | 'Controls' | 'Commercial' | 'Admin';
}

export const PERMISSION_LIST: readonly PermissionMeta[] = [
  { key: 'dashboard.view', label: 'Executive Dashboard', group: 'Portfolio' },
  { key: 'projects.view', label: 'View Projects & Sites', group: 'Portfolio' },
  { key: 'projects.manage', label: 'Create / Edit Projects', group: 'Portfolio' },
  { key: 'projects.delete', label: 'Delete Projects', group: 'Portfolio' },
  { key: 'map.view', label: 'Interactive GIS Map', group: 'Portfolio' },
  { key: 'fieldReport.submit', label: 'Submit Field Reports', group: 'Field' },
  { key: 'reviewQueue.view', label: 'View Review Queue', group: 'Field' },
  { key: 'reviewQueue.act', label: 'Verify / Reject Reports', group: 'Field' },
  { key: 'evidence.view', label: 'View Evidence Gallery', group: 'Field' },
  { key: 'evidence.verify', label: 'Verify Photo Evidence', group: 'Field' },
  { key: 'risks.view', label: 'View Risks & Issues', group: 'Controls' },
  { key: 'risks.manage', label: 'Manage Risks & Issues', group: 'Controls' },
  { key: 'inspections.view', label: 'View Inspections', group: 'Controls' },
  { key: 'inspections.conduct', label: 'Log / Pass Inspections', group: 'Controls' },
  { key: 'instructions.view', label: 'View Instructions', group: 'Controls' },
  { key: 'instructions.issue', label: 'Issue Instructions', group: 'Controls' },
  { key: 'finance.view', label: 'View IPCs & Variations', group: 'Commercial' },
  { key: 'finance.manage', label: 'Prepare / Approve IPCs & Variations', group: 'Commercial' },
  { key: 'tenders.view', label: 'View Tenders & Awards', group: 'Commercial' },
  { key: 'tenders.manage', label: 'Create / Open / Recommend Tenders', group: 'Commercial' },
  { key: 'tenders.evaluate.technical', label: 'Score Technical Bids', group: 'Commercial' },
  { key: 'tenders.evaluate.financial', label: 'Score Financial Bids', group: 'Commercial' },
  { key: 'tenders.award', label: 'Approve Contract Awards', group: 'Commercial' },
  { key: 'tenders.bid', label: 'Submit Vendor Bids', group: 'Commercial' },
  { key: 'reports.view', label: 'View Summary Reports', group: 'Commercial' },
  { key: 'reports.export', label: 'Export CSV Registers', group: 'Commercial' },
  { key: 'billing.view', label: 'View Plan & Invoices', group: 'Commercial' },
  { key: 'billing.manage', label: 'Manage Plan & Demo Checkout', group: 'Commercial' },
  { key: 'users.manage', label: 'Manage Users & Roles', group: 'Admin' },
  { key: 'settings.manage', label: 'System & Security Settings', group: 'Admin' },
  { key: 'tenants.switch', label: 'Switch Tenant Workspaces', group: 'Admin' },
  { key: 'demo.seed', label: 'Load / Reset Demo Data', group: 'Admin' },
];

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  Administrator: [
    'dashboard.view',
    'projects.view',
    'projects.manage',
    'projects.delete',
    'map.view',
    'fieldReport.submit',
    'reviewQueue.view',
    'reviewQueue.act',
    'evidence.view',
    'evidence.verify',
    'risks.view',
    'risks.manage',
    'inspections.view',
    'inspections.conduct',
    'instructions.view',
    'instructions.issue',
    'finance.view',
    'finance.manage',
    'tenders.view',
    'tenders.manage',
    'tenders.evaluate.technical',
    'tenders.evaluate.financial',
    'tenders.award',
    'reports.view',
    'reports.export',
    'billing.view',
    'billing.manage',
    'users.manage',
    'settings.manage',
    'tenants.switch',
    'demo.seed',
  ],
  Executive: [
    'dashboard.view',
    'projects.view',
    'map.view',
    'evidence.view',
    'risks.view',
    'inspections.view',
    'instructions.view',
    'finance.view',
    'tenders.view',
    'tenders.award',
    'reports.view',
    'reports.export',
    'billing.view',
  ],
  'Project Manager': [
    'dashboard.view',
    'projects.view',
    'projects.manage',
    'map.view',
    'fieldReport.submit',
    'reviewQueue.view',
    'reviewQueue.act',
    'evidence.view',
    'evidence.verify',
    'risks.view',
    'risks.manage',
    'inspections.view',
    'inspections.conduct',
    'instructions.view',
    'instructions.issue',
    'finance.view',
    'finance.manage',
    'tenders.view',
    'tenders.manage',
    'tenders.evaluate.technical',
    'reports.view',
    'reports.export',
    'demo.seed',
  ],
  'Site Engineer': [
    'dashboard.view',
    'projects.view',
    'map.view',
    'fieldReport.submit',
    'evidence.view',
    'risks.view',
    'risks.manage',
    'inspections.view',
    'instructions.view',
  ],
  Consultant: [
    'dashboard.view',
    'projects.view',
    'map.view',
    'fieldReport.submit',
    'reviewQueue.view',
    'reviewQueue.act',
    'evidence.view',
    'evidence.verify',
    'risks.view',
    'risks.manage',
    'inspections.view',
    'inspections.conduct',
    'instructions.view',
    'instructions.issue',
    'finance.view',
    'tenders.view',
    'tenders.evaluate.technical',
    'reports.view',
    'reports.export',
  ],
  Finance: [
    'dashboard.view',
    'projects.view',
    'map.view',
    'evidence.view',
    'risks.view',
    'finance.view',
    'finance.manage',
    'tenders.view',
    'tenders.evaluate.financial',
    'reports.view',
    'reports.export',
    'billing.view',
    'billing.manage',
  ],
  'Quantity Surveyor': [
    'dashboard.view',
    'projects.view',
    'map.view',
    'evidence.view',
    'risks.view',
    'inspections.view',
    'instructions.view',
    'finance.view',
    'finance.manage',
    'tenders.view',
    'tenders.evaluate.financial',
    'reports.view',
    'reports.export',
  ],
  'HSE Officer': [
    'dashboard.view',
    'projects.view',
    'map.view',
    'fieldReport.submit',
    'evidence.view',
    'risks.view',
    'risks.manage',
    'inspections.view',
    'inspections.conduct',
    'instructions.view',
    'tenders.view',
    'tenders.evaluate.technical',
    'reports.view',
  ],
  Subcontractor: [
    'projects.view',
    'map.view',
    'fieldReport.submit',
    'evidence.view',
    'risks.view',
    'inspections.view',
    'instructions.view',
    'tenders.view',
    'tenders.bid',
  ],
  'External Auditor': [
    'dashboard.view',
    'projects.view',
    'map.view',
    'evidence.view',
    'risks.view',
    'inspections.view',
    'instructions.view',
    'finance.view',
    'tenders.view',
    'reports.view',
    'reports.export',
    'billing.view',
  ],
  'QA/QC Inspector': [
    'dashboard.view',
    'projects.view',
    'map.view',
    'reviewQueue.view',
    'reviewQueue.act',
    'evidence.view',
    'evidence.verify',
    'risks.view',
    'risks.manage',
    'inspections.view',
    'inspections.conduct',
    'instructions.view',
    'tenders.view',
    'tenders.evaluate.technical',
    'reports.view',
  ],
  'Document Controller': [
    'dashboard.view',
    'projects.view',
    'map.view',
    'evidence.view',
    'risks.view',
    'inspections.view',
    'instructions.view',
    'tenders.view',
    'reports.view',
    'reports.export',
  ],
  'Procurement Officer': [
    'dashboard.view',
    'projects.view',
    'map.view',
    'evidence.view',
    'risks.view',
    'instructions.view',
    'finance.view',
    'tenders.view',
    'tenders.manage',
    'tenders.evaluate.technical',
    'tenders.evaluate.financial',
    'reports.view',
    'reports.export',
  ],
};

export function roleHasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export interface RoutePolicy {
  roles: readonly UserRole[];
  requiredPermission?: Permission;
  label: string;
  description: string;
}

export const ROUTE_ACCESS: Record<PageRoute, RoutePolicy> = {
  dashboard: {
    roles: ALL_ROLES.filter((r) => r !== 'Subcontractor'),
    requiredPermission: 'dashboard.view',
    label: 'Executive Dashboard',
    description: 'Portfolio overview and key delivery indicators.',
  },
  projects: {
    roles: ALL_ROLES,
    requiredPermission: 'projects.view',
    label: 'Projects',
    description: 'Project registry and status listing.',
  },
  'project-details': {
    roles: ALL_ROLES,
    requiredPermission: 'projects.view',
    label: 'Project Details',
    description: 'Project dossier, milestones, and site logs.',
  },
  'site-details': {
    roles: ALL_ROLES,
    requiredPermission: 'projects.view',
    label: 'Site Details',
    description: 'Individual site profile and field history.',
  },
  map: {
    roles: ALL_ROLES,
    requiredPermission: 'map.view',
    label: 'GIS Project Map',
    description: 'Interactive project, site, and evidence map.',
  },
  'field-report': {
    roles: ['Administrator', 'Project Manager', 'Site Engineer', 'Consultant', 'HSE Officer', 'Subcontractor'],
    requiredPermission: 'fieldReport.submit',
    label: 'Submit Field Report',
    description: 'Capture daily site updates, safety logs, and GPS-tagged photos.',
  },
  drafts: {
    roles: ['Administrator', 'Project Manager', 'Site Engineer', 'Consultant', 'HSE Officer', 'Subcontractor'],
    requiredPermission: 'fieldReport.submit',
    label: 'My Draft Reports',
    description: 'Saved offline field report drafts.',
  },
  'pending-sync': {
    roles: ['Administrator', 'Project Manager', 'Site Engineer', 'Consultant', 'HSE Officer', 'Subcontractor'],
    requiredPermission: 'fieldReport.submit',
    label: 'Pending Sync',
    description: 'Queued offline submissions waiting to upload.',
  },
  'review-queue': {
    roles: ['Administrator', 'Project Manager', 'Consultant', 'QA/QC Inspector'],
    requiredPermission: 'reviewQueue.view',
    label: 'Report Review Queue',
    description: 'Verify or request clarification on submitted field reports.',
  },
  evidence: {
    roles: ALL_ROLES,
    requiredPermission: 'evidence.view',
    label: 'Evidence Gallery',
    description: 'Photo evidence linked to projects, sites, and activities.',
  },
  'risks-issues': {
    roles: ALL_ROLES,
    requiredPermission: 'risks.view',
    label: 'Risks & Issues',
    description: 'Project risk register, safety hazards, and issue tracking.',
  },
  inspections: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Site Engineer',
      'Consultant',
      'Quantity Surveyor',
      'HSE Officer',
      'Subcontractor',
      'External Auditor',
      'QA/QC Inspector',
      'Document Controller',
    ],
    requiredPermission: 'inspections.view',
    label: 'Inspections',
    description: 'Quality, materials, and HSE inspections with sign-offs.',
  },
  instructions: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Site Engineer',
      'Consultant',
      'Quantity Surveyor',
      'HSE Officer',
      'Subcontractor',
      'External Auditor',
      'QA/QC Inspector',
      'Document Controller',
    ],
    requiredPermission: 'instructions.view',
    label: 'Instructions',
    description: 'Formal consultant / architect directives.',
  },
  tenders: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Consultant',
      'Finance',
      'Quantity Surveyor',
      'HSE Officer',
      'QA/QC Inspector',
      'Document Controller',
      'External Auditor',
      'Subcontractor',
    ],
    requiredPermission: 'tenders.view',
    label: 'Tenders & Awards',
    description: 'Contract bidding, bid evaluation, award approvals, and handover to Projects.',
  },
  payments: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Finance',
      'Consultant',
      'Quantity Surveyor',
      'External Auditor',
    ],
    requiredPermission: 'finance.view',
    label: 'Payment Certificates',
    description: 'Interim payment certificates and milestone drawdowns.',
  },
  variations: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Finance',
      'Consultant',
      'Quantity Surveyor',
      'External Auditor',
    ],
    requiredPermission: 'finance.view',
    label: 'Variations',
    description: 'Contract variations and change orders.',
  },
  boq: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Finance',
      'Consultant',
      'Quantity Surveyor',
      'External Auditor',
    ],
    requiredPermission: 'finance.view',
    label: 'Line-Item BOQ',
    description: 'Bill of Quantities ledger with unit rates, certified progress, and balances.',
  },
  'quality-logs': {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Site Engineer',
      'Consultant',
      'Quantity Surveyor',
      'HSE Officer',
      'Subcontractor',
      'External Auditor',
      'QA/QC Inspector',
      'Document Controller',
    ],
    requiredPermission: 'projects.view',
    label: 'RFIs, Snags & Plans',
    description: 'Numbered RFI register, submittals, snagging punch lists, and blueprint pin markups.',
  },
  gmail: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Finance',
      'Quantity Surveyor',
      'External Auditor',
      'Document Controller',
    ],
    requiredPermission: 'reports.view',
    label: 'Gmail Communications',
    description: 'Google Workspace Gmail integration for project correspondence.',
  },
  drive: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Finance',
      'Quantity Surveyor',
      'External Auditor',
      'Document Controller',
    ],
    requiredPermission: 'reports.view',
    label: 'Google Drive',
    description: 'Google Workspace Google Drive integration for project files.',
  },
  compliance: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Quantity Surveyor',
      'Document Controller',
      'External Auditor',
      'Subcontractor',
    ],
    requiredPermission: 'projects.view',
    label: 'Compliance Vault',
    description: 'Subcontractor statutory certificates (TCC, Pension, Insurance, NSITF).',
  },
  visitors: {
    roles: ALL_ROLES,
    requiredPermission: 'projects.view',
    label: 'Site Visitors & Incidents',
    description: 'Digital site visitor log and occupational HSE incident tracking.',
  },
  incidents: {
    roles: ALL_ROLES,
    requiredPermission: 'projects.view',
    label: 'Safety Incidents',
    description: 'Occupational health and safety incident reports and corrective actions.',
  },
  claims: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Finance',
      'Quantity Surveyor',
      'External Auditor',
      'Subcontractor',
    ],
    requiredPermission: 'projects.view',
    label: 'Milestone Claims',
    description: 'Subcontractor interim milestone drawdown claims and QS valuation.',
  },
  gantt: {
    roles: ALL_ROLES,
    requiredPermission: 'projects.view',
    label: 'Gantt & Timeline',
    description: 'Interactive project baseline schedule and work package timelines.',
  },
  'risk-forecast': {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Site Engineer',
      'Consultant',
      'Finance',
      'Quantity Surveyor',
      'HSE Officer',
      'External Auditor',
      'QA/QC Inspector',
      'Procurement Officer',
    ],
    requiredPermission: 'risks.view',
    label: 'Schedule & Risk Forecast',
    description: 'Predictive completion slippage and risk exposure analytics.',
  },
  reports: {
    roles: [
      'Administrator',
      'Executive',
      'Project Manager',
      'Procurement Officer',
      'Consultant',
      'Finance',
      'Quantity Surveyor',
      'HSE Officer',
      'External Auditor',
      'QA/QC Inspector',
      'Document Controller',
    ],
    requiredPermission: 'reports.view',
    label: 'Reports & Exports',
    description: 'Printable briefings and CSV register exports.',
  },
  users: {
    roles: ['Administrator'],
    requiredPermission: 'users.manage',
    label: 'Users & Roles',
    description: 'Manage user accounts, role assignments, and project access.',
  },
  settings: {
    roles: ['Administrator'],
    requiredPermission: 'settings.manage',
    label: 'System Settings',
    description: 'Configure scoring weights, session timeout, and integrations.',
  },
  billing: {
    roles: ['Administrator', 'Finance', 'Executive', 'External Auditor'],
    requiredPermission: 'billing.view',
    label: 'Plan & Billing',
    description: 'Manage subscription plan, seat/project quotas, and simulated invoices.',
  },
  'master-admin': {
    roles: ['Administrator'],
    label: 'Master Admin Console',
    description: 'Manage client organizations, SaaS plans, demo access, and platform staff sub-roles.',
  },
};

export function canAccessRoute(
  role: UserRole,
  route: PageRoute,
  platformRole?: PlatformRole | null
): boolean {
  if (route === 'master-admin') {
    return isPlatformStaffRole(platformRole);
  }
  const policy = ROUTE_ACCESS[route];
  if (!policy) return false;
  if (route === 'billing' && platformRoleHasPermission(platformRole, 'platform.billing.manage')) {
    return true;
  }
  return (
    policy.roles.includes(role) ||
    platformRoleHasPermission(platformRole, 'platform.tenants.switch')
  );
}

export function getDefaultRouteForRole(role: UserRole): PageRoute {
  switch (role) {
    case 'Site Engineer':
    case 'Document Controller':
      return 'projects';
    case 'Subcontractor':
    case 'Procurement Officer':
      return 'tenders';
    case 'Consultant':
    case 'QA/QC Inspector':
      return 'review-queue';
    case 'HSE Officer':
      return 'inspections';
    case 'Finance':
    case 'Quantity Surveyor':
      return 'payments';
    case 'Procurement Officer':
      return 'tenders';
    default:
      return 'dashboard';
  }
}

export const SESSION_TIMEOUT_OPTIONS = [
  { label: '15 minutes', value: 15 },
  { label: '30 minutes (Default)', value: 30 },
  { label: '60 minutes', value: 60 },
  { label: '2 hours', value: 120 },
  { label: '4 hours', value: 240 },
] as const;

export const SESSION_WARNING_OPTIONS = [
  { label: '30 seconds before', value: 30 },
  { label: '60 seconds before', value: 60 },
  { label: '2 minutes before (Default)', value: 120 },
  { label: '3 minutes before', value: 180 },
] as const;

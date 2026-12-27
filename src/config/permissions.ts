import type { PageRoute, UserRole } from '../types';

export const ALL_ROLES: readonly UserRole[] = [
  'Administrator',
  'Executive',
  'Project Manager',
  'Site Engineer',
  'Consultant',
  'Finance',
] as const;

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
  | 'reports.view'
  | 'reports.export'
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
  { key: 'evidence.verify', label: 'Verify Photo Evidence', group: 'Field' },
  { key: 'risks.manage', label: 'Manage Risks & Issues', group: 'Controls' },
  { key: 'inspections.view', label: 'View Inspections', group: 'Controls' },
  { key: 'inspections.conduct', label: 'Log / Pass Inspections', group: 'Controls' },
  { key: 'instructions.view', label: 'View Instructions', group: 'Controls' },
  { key: 'instructions.issue', label: 'Issue Instructions', group: 'Controls' },
  { key: 'finance.view', label: 'View IPCs & Variations', group: 'Commercial' },
  { key: 'finance.manage', label: 'Approve IPCs & Variations', group: 'Commercial' },
  { key: 'reports.view', label: 'View Summary Reports', group: 'Commercial' },
  { key: 'reports.export', label: 'Export CSV Registers', group: 'Commercial' },
  { key: 'users.manage', label: 'Manage Users & Roles', group: 'Admin' },
  { key: 'settings.manage', label: 'System & Security Settings', group: 'Admin' },
  { key: 'tenants.switch', label: 'Switch Tenant Workspaces', group: 'Admin' },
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
    'reports.view',
    'reports.export',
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
    'reports.view',
    'reports.export',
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
    roles: ALL_ROLES,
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
    roles: ['Administrator', 'Project Manager', 'Site Engineer', 'Consultant'],
    requiredPermission: 'fieldReport.submit',
    label: 'Submit Field Report',
    description: 'Capture daily site updates and GPS-tagged photos.',
  },
  drafts: {
    roles: ['Administrator', 'Project Manager', 'Site Engineer', 'Consultant'],
    requiredPermission: 'fieldReport.submit',
    label: 'My Draft Reports',
    description: 'Saved offline field report drafts.',
  },
  'pending-sync': {
    roles: ['Administrator', 'Project Manager', 'Site Engineer', 'Consultant'],
    requiredPermission: 'fieldReport.submit',
    label: 'Pending Sync',
    description: 'Queued offline submissions waiting to upload.',
  },
  'review-queue': {
    roles: ['Administrator', 'Project Manager', 'Consultant'],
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
    description: 'Project risk register and issue tracking.',
  },
  inspections: {
    roles: ['Administrator', 'Executive', 'Project Manager', 'Site Engineer', 'Consultant'],
    requiredPermission: 'inspections.view',
    label: 'Inspections',
    description: 'Quality inspections and QA/QC sign-offs.',
  },
  instructions: {
    roles: ['Administrator', 'Executive', 'Project Manager', 'Site Engineer', 'Consultant'],
    requiredPermission: 'instructions.view',
    label: 'Instructions',
    description: 'Formal consultant / architect directives.',
  },
  payments: {
    roles: ['Administrator', 'Executive', 'Project Manager', 'Finance'],
    requiredPermission: 'finance.view',
    label: 'Payment Certificates',
    description: 'Interim payment certificates and milestone drawdowns.',
  },
  variations: {
    roles: ['Administrator', 'Executive', 'Project Manager', 'Finance', 'Consultant'],
    requiredPermission: 'finance.view',
    label: 'Variations',
    description: 'Contract variations and change orders.',
  },
  reports: {
    roles: ['Administrator', 'Executive', 'Project Manager', 'Consultant', 'Finance'],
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
};

export function canAccessRoute(role: UserRole, route: PageRoute): boolean {
  const policy = ROUTE_ACCESS[route];
  if (!policy) return false;
  return policy.roles.includes(role);
}

export function getDefaultRouteForRole(role: UserRole): PageRoute {
  if (role === 'Site Engineer') return 'projects';
  return 'dashboard';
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

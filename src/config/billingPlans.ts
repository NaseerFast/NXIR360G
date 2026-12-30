import type { BillingCycle, TenantPlan } from '../types';

export interface BillingPlanSpec {
  id: TenantPlan;
  name: string;
  audience: string;
  tagline: string;
  monthlyPriceNgn: number;
  annualPriceNgn: number; // total billed per year (~20% discount)
  maxUsers: number;
  maxProjects: number;
  storageQuotaGb: number;
  trialDays?: number;
  capabilities: string[];
  highlighted?: boolean;
}

export const BILLING_PLANS: readonly BillingPlanSpec[] = [
  {
    id: 'Trial',
    name: 'Evaluation Trial',
    audience: 'For prospective teams',
    tagline: '14-day guided sandbox to validate workflows before procurement.',
    monthlyPriceNgn: 0,
    annualPriceNgn: 0,
    maxUsers: 15,
    maxProjects: 8,
    storageQuotaGb: 10,
    trialDays: 14,
    capabilities: [
      'Up to 15 active team seats',
      'Up to 8 tracked infrastructure projects',
      'Offline field reporting & GIS project map',
      'Standard CSV exports & compliance register',
    ],
  },
  {
    id: 'Starter',
    name: 'Starter Delivery',
    audience: 'For single-site contractors',
    tagline: 'Structured daily site reporting, QA/QC inspections, and evidence verification.',
    monthlyPriceNgn: 185000,
    annualPriceNgn: 1776000,
    maxUsers: 25,
    maxProjects: 12,
    storageQuotaGb: 50,
    capabilities: [
      'Up to 25 active team seats',
      'Up to 12 concurrent project workspaces',
      'Offline PWA queue + GPS photo verification',
      'Risks, issues, inspections & site visitor logs',
    ],
  },
  {
    id: 'Growth',
    name: 'Growth Operations',
    audience: 'For scaling civil contractors',
    tagline: 'Full schedule forecasting, milestone claims, and sealed vendor bidding.',
    monthlyPriceNgn: 490000,
    annualPriceNgn: 4704000,
    maxUsers: 50,
    maxProjects: 25,
    storageQuotaGb: 250,
    highlighted: true,
    capabilities: [
      'Up to 50 active team seats',
      'Up to 25 concurrent projects & Gantt timelines',
      'Sealed e-tendering & milestone drawdown claims',
      'Predictive schedule/burn forecast & AI risk briefs',
    ],
  },
  {
    id: 'Enterprise',
    name: 'Enterprise Portfolio',
    audience: 'For developers & EPC groups',
    tagline: 'Multi-region capital delivery, automated compliance gating, and Workspace sync.',
    monthlyPriceNgn: 1250000,
    annualPriceNgn: 12000000,
    maxUsers: 120,
    maxProjects: 60,
    storageQuotaGb: 1000,
    capabilities: [
      'Up to 120 active team seats',
      'Up to 60 concurrent projects with RBAC scoping',
      'AI comparative tender analysis & Compliance Vault',
      'Google Workspace Gmail/Drive & SQL bridge sync',
    ],
  },
  {
    id: 'Government',
    name: 'Public Authority',
    audience: 'For ministries, MDAs & agencies',
    tagline: 'BPP-aligned procurement governance, IPC certificates, and national GIS oversight.',
    monthlyPriceNgn: 2400000,
    annualPriceNgn: 23040000,
    maxUsers: 250,
    maxProjects: 100,
    storageQuotaGb: 2500,
    capabilities: [
      'Up to 250 seats across ministry & consultant teams',
      'Up to 100 capital works & constituency projects',
      'IPC certificates, variations & audit-ready trails',
      'Dedicated sector terminology & custom PMTiles maps',
    ],
  },
] as const;

export function getPlanSpec(plan?: TenantPlan): BillingPlanSpec {
  return BILLING_PLANS.find((p) => p.id === plan) || BILLING_PLANS[2];
}

export function computePlanPrice(plan: TenantPlan, cycle: BillingCycle): number {
  const spec = getPlanSpec(plan);
  return cycle === 'Annual' ? spec.annualPriceNgn : spec.monthlyPriceNgn;
}

export function computeMonthlyEquivalentNgn(plan?: TenantPlan, cycle: BillingCycle = 'Monthly'): number {
  const spec = getPlanSpec(plan);
  if (cycle === 'Annual') {
    return Math.round(spec.annualPriceNgn / 12);
  }
  return spec.monthlyPriceNgn;
}

import type {
  BillingCycle,
  BillingInvoice,
  BillingInvoiceStatus,
  BillingPaymentChannel,
  Tenant,
  TenantPlan,
} from '../types';
import { computePlanPrice, getPlanSpec } from '../config/billingPlans';
import { makeId } from '../utils/imageUtils';

export type DemoCheckoutOutcome = 'success' | 'pending' | 'failed';

export interface DemoCheckoutRequest {
  tenant: Tenant;
  plan: TenantPlan;
  cycle: BillingCycle;
  outcome: DemoCheckoutOutcome;
  channel: BillingPaymentChannel;
  billingEmail?: string;
  actorUid?: string;
  actorName?: string;
}

export interface DemoCheckoutResult {
  invoice: BillingInvoice;
  tenantPatch?: Partial<Tenant>;
}

export function buildDemoInvoiceNumber(): string {
  const year = new Date().getFullYear();
  const suffix = String(Math.floor(1000 + Math.random() * 9000));
  return `INV-${year}-${suffix}`;
}

export function computePeriodEndIso(cycle: BillingCycle, from = new Date()): string {
  const days = cycle === 'Annual' ? 365 : 30;
  return new Date(from.getTime() + days * 86400000).toISOString().slice(0, 10);
}

/**
 * Swap-ready billing adapter.
 * Today this runs in Demo Sandbox mode and returns deterministic invoices and tenant patches.
 * For GA launch, swap the internals to call Paystack/Stripe Checkout + backend webhook verification.
 */
export function buildDemoCheckoutArtifacts(req: DemoCheckoutRequest): DemoCheckoutResult {
  const now = new Date();
  const nowIso = now.toISOString();
  const today = nowIso.slice(0, 10);
  const dueDate = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const spec = getPlanSpec(req.plan);
  const amount = computePlanPrice(req.plan, req.cycle);
  const refPrefix =
    req.channel === 'Demo Card'
      ? 'CARD-SIM'
      : req.channel === 'Simulated Bank Transfer'
      ? 'NIP-SIM'
      : 'MAN-INV';
  const reference = `${refPrefix}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

  const status: BillingInvoiceStatus =
    req.outcome === 'success'
      ? 'Paid'
      : req.outcome === 'pending'
      ? 'Pending'
      : 'Failed';

  const invoice: BillingInvoice = {
    id: makeId('binv'),
    tenantId: req.tenant.id,
    tenantName: req.tenant.name,
    invoiceNumber: buildDemoInvoiceNumber(),
    plan: req.plan,
    cycle: req.cycle,
    amount,
    currency: 'NGN',
    status,
    mode: 'Demo Sandbox',
    paymentChannel: req.channel,
    reference,
    billingEmail: req.billingEmail?.trim() || req.tenant.billingEmail || req.tenant.primaryContactEmail || '',
    notes:
      status === 'Paid'
        ? `Simulated ${req.cycle.toLowerCase()} subscription activation for ${spec.name}.`
        : status === 'Pending'
        ? 'Awaiting Platform Billing confirmation of simulated bank transfer.'
        : 'Simulated card authorization decline (test retry flow).',
    issuedAt: today,
    dueAt: dueDate,
    ...(status === 'Paid' ? { paidAt: nowIso } : {}),
    ...(req.actorUid ? { createdByUid: req.actorUid } : {}),
    ...(req.actorName ? { createdByName: req.actorName } : {}),
    isDemo: true,
  };

  if (status === 'Paid') {
    return {
      invoice,
      tenantPatch: {
        plan: req.plan,
        status: req.plan === 'Trial' ? 'Trial' : 'Active',
        maxUsers: spec.maxUsers,
        maxProjects: spec.maxProjects,
        billingCycle: req.cycle,
        currentPeriodEnd: computePeriodEndIso(req.cycle, now),
        ...(req.plan === 'Trial'
          ? { trialEndsAt: new Date(now.getTime() + 14 * 86400000).toISOString().slice(0, 10) }
          : {}),
        ...(invoice.billingEmail ? { billingEmail: invoice.billingEmail } : {}),
        autoRenew: true,
      },
    };
  }

  return { invoice };
}

export interface TenantQuotaStatus {
  usedUsers: number;
  maxUsers: number;
  userPct: number;
  atUserLimit: boolean;
  usedProjects: number;
  maxProjects: number;
  projectPct: number;
  atProjectLimit: boolean;
  trialDaysRemaining: number | null;
  trialExpired: boolean;
  isSuspended: boolean;
}

export function computeTenantQuotaStatus(
  tenant: Tenant,
  usedUsers: number,
  usedProjects: number
): TenantQuotaStatus {
  const spec = getPlanSpec(tenant.plan);
  const maxUsers = Math.max(1, tenant.maxUsers || spec.maxUsers);
  const maxProjects = Math.max(1, tenant.maxProjects || spec.maxProjects);

  let trialDaysRemaining: number | null = null;
  let trialExpired = false;
  if (tenant.status === 'Trial' || tenant.plan === 'Trial') {
    if (tenant.trialEndsAt) {
      const endMs = new Date(tenant.trialEndsAt).getTime();
      if (Number.isFinite(endMs)) {
        const diffDays = Math.ceil((endMs - Date.now()) / 86400000);
        trialDaysRemaining = Math.max(0, diffDays);
        trialExpired = diffDays <= 0;
      }
    } else {
      trialDaysRemaining = 14;
    }
  }

  return {
    usedUsers,
    maxUsers,
    userPct: Math.min(100, Math.round((usedUsers / maxUsers) * 100)),
    atUserLimit: usedUsers >= maxUsers,
    usedProjects,
    maxProjects,
    projectPct: Math.min(100, Math.round((usedProjects / maxProjects) * 100)),
    atProjectLimit: usedProjects >= maxProjects,
    trialDaysRemaining,
    trialExpired,
    isSuspended: tenant.status === 'Suspended',
  };
}

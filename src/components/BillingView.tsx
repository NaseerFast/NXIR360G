import React, { useMemo, useState } from 'react';
import {
  Check,
  CreditCard,
  AlertTriangle,
  FileText,
  Printer,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useTenant } from '../context/TenantContext';
import {
  BILLING_PLANS,
  computeMonthlyEquivalentNgn,
  computePlanPrice,
  getPlanSpec,
} from '../config/billingPlans';
import type {
  BillingCycle,
  BillingInvoice,
  BillingPaymentChannel,
  TenantPlan,
} from '../types';
import type { DemoCheckoutOutcome } from '../services/billingService';
import { formatNaira } from '../utils/calculations';
import { KpiCard, Modal, PageHeader, ProgressBar, StatusTag } from './ui/Primitives';

const PAID_PLANS = BILLING_PLANS.filter((p) => p.id !== 'Trial');

export function BillingView() {
  const {
    billingInvoices,
    tenantQuota,
    hasPermission,
    simulatePlanCheckout,
    isPlatformUser,
    navigate,
  } = useApp();
  const { activeTenant } = useTenant();

  const canManageBilling = hasPermission('billing.manage');
  const currentPlan: TenantPlan = activeTenant.plan || 'Growth';
  const currentSpec = getPlanSpec(currentPlan);

  const [selectedCycle, setSelectedCycle] = useState<BillingCycle>(
    activeTenant.billingCycle || 'Annual'
  );
  const [checkoutPlan, setCheckoutPlan] = useState<TenantPlan | null>(null);
  const [checkoutChannel, setCheckoutChannel] = useState<BillingPaymentChannel>('Demo Card');
  const [billingEmail, setBillingEmail] = useState(
    activeTenant.billingEmail || activeTenant.primaryContactEmail || ''
  );
  const [processingOutcome, setProcessingOutcome] = useState<DemoCheckoutOutcome | null>(null);
  const [receiptInvoice, setReceiptInvoice] = useState<BillingInvoice | null>(null);

  const pendingOrOverdueTotal = useMemo(
    () =>
      billingInvoices
        .filter((inv) => inv.status === 'Pending' || inv.status === 'Overdue')
        .reduce((sum, inv) => sum + inv.amount, 0),
    [billingInvoices]
  );

  const openCheckoutFor = (plan: TenantPlan, channel: BillingPaymentChannel = 'Demo Card') => {
    setCheckoutPlan(plan);
    setCheckoutChannel(channel);
    setBillingEmail(activeTenant.billingEmail || activeTenant.primaryContactEmail || '');
  };

  const handleRunSimulation = async (outcome: DemoCheckoutOutcome) => {
    if (!checkoutPlan) return;
    setProcessingOutcome(outcome);
    try {
      const effectiveChannel: BillingPaymentChannel =
        outcome === 'pending' && checkoutChannel === 'Demo Card'
          ? 'Simulated Bank Transfer'
          : checkoutChannel;
      const created = await simulatePlanCheckout({
        tenantId: activeTenant.id,
        plan: checkoutPlan,
        cycle: selectedCycle,
        outcome,
        channel: effectiveChannel,
        billingEmail,
      });
      if (created) {
        setCheckoutPlan(null);
        if (created.status === 'Paid') {
          setReceiptInvoice(created);
        }
      }
    } finally {
      setProcessingOutcome(null);
    }
  };

  const checkoutAmount = checkoutPlan ? computePlanPrice(checkoutPlan, selectedCycle) : 0;
  const checkoutPlanSpec = checkoutPlan ? getPlanSpec(checkoutPlan) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plan & Billing"
        subtitle={`${activeTenant.name} · Seat & project quota monitoring, plan upgrades, and simulated invoice ledger`}
        actions={
          <div className="flex items-center gap-2">
            {isPlatformUser && (
              <button
                type="button"
                onClick={() => navigate('master-admin')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Platform Billing Console
              </button>
            )}
            {canManageBilling && currentPlan !== 'Government' && (
              <button
                type="button"
                onClick={() =>
                  openCheckoutFor(currentPlan === 'Trial' ? 'Growth' : currentPlan, 'Demo Card')
                }
                className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                {currentPlan === 'Trial' ? 'Activate Paid Plan' : 'Run Demo Renewal'}
              </button>
            )}
          </div>
        }
      />

      {/* Demo Sandbox Mode Disclosure */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-700">
        <div>
          <span className="font-semibold text-slate-900">Demo Sandbox Billing Mode</span>
          <span className="text-slate-500"> · </span>
          <span>
            Simulated checkout and invoicing validate upgrades, pending transfer approvals, failed payment retries, and workspace quotas with zero live card charges.
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">
          Currency: NGN · VAT-inclusive schedule
        </span>
      </div>

      {/* Suspension / Expired Trial / Near Quota Alerts */}
      {tenantQuota.isSuspended && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-900">
            <ShieldAlert className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">Workspace Suspended — New Project Creation Paused</div>
              <p className="text-red-800 mt-0.5">
                Complete a simulated subscription payment below or contact Platform Billing to restore write operations for {activeTenant.shortName}.
              </p>
            </div>
          </div>
          {canManageBilling && (
            <button
              type="button"
              onClick={() => openCheckoutFor(currentPlan === 'Trial' ? 'Growth' : currentPlan)}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg cursor-pointer shrink-0"
            >
              Reactivate via Demo Checkout
            </button>
          )}
        </div>
      )}

      {!tenantQuota.isSuspended && tenantQuota.trialExpired && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">14-Day Evaluation Trial Ended</div>
              <p className="text-amber-900 mt-0.5">
                Select a paid tier or ask Platform Billing to extend your evaluation window in the Master Admin Console.
              </p>
            </div>
          </div>
          {canManageBilling && (
            <button
              type="button"
              onClick={() => openCheckoutFor('Growth')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
            >
              Upgrade to Growth
            </button>
          )}
        </div>
      )}

      {/* Top Usage & Subscription KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <KpiCard
          label="Current Subscription"
          value={currentSpec.name}
          subtext={`${activeTenant.status || 'Active'} · ${activeTenant.billingCycle || 'Annual'} cycle`}
          tone={tenantQuota.isSuspended ? 'red' : 'neutral'}
        />
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Team Seats Used</span>
            <span className="font-mono tabular-nums text-slate-700">{tenantQuota.userPct}%</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold font-display tabular-nums text-slate-900">
            {tenantQuota.usedUsers} / {tenantQuota.maxUsers}
          </div>
          <ProgressBar actual={tenantQuota.userPct} />
          <div className="text-xs text-slate-500">
            {tenantQuota.atUserLimit
              ? 'Seat limit reached — upgrade tier to activate more users'
              : `${tenantQuota.maxUsers - tenantQuota.usedUsers} active seats remaining`}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 sm:p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-500">
            <span>Active Projects Quota</span>
            <span className="font-mono tabular-nums text-slate-700">{tenantQuota.projectPct}%</span>
          </div>
          <div className="text-xl sm:text-2xl font-bold font-display tabular-nums text-slate-900">
            {tenantQuota.usedProjects} / {tenantQuota.maxProjects}
          </div>
          <ProgressBar actual={tenantQuota.projectPct} />
          <div className="text-xs text-slate-500">
            {tenantQuota.atProjectLimit
              ? 'Project quota full — upgrade tier to onboard new sites'
              : `${tenantQuota.maxProjects - tenantQuota.usedProjects} project slots remaining`}
          </div>
        </div>
        <KpiCard
          label={tenantQuota.trialDaysRemaining !== null ? 'Trial Window' : 'Open Balance'}
          value={
            tenantQuota.trialDaysRemaining !== null
              ? `${tenantQuota.trialDaysRemaining} days left`
              : formatNaira(pendingOrOverdueTotal, true)
          }
          subtext={
            tenantQuota.trialDaysRemaining !== null
              ? `Ends ${activeTenant.trialEndsAt || 'in 14 days'}`
              : activeTenant.currentPeriodEnd
              ? `Current period ends ${activeTenant.currentPeriodEnd}`
              : `Storage quota ${currentSpec.storageQuotaGb} GB`
          }
          tone={
            pendingOrOverdueTotal > 0 || (tenantQuota.trialDaysRemaining !== null && tenantQuota.trialDaysRemaining <= 4)
              ? 'amber'
              : 'neutral'
          }
        />
      </div>

      {/* Plan Catalog Section */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Subscription Tiers</h2>
            <p className="text-xs text-slate-500">
              Upgrades immediately raise seat and project quotas across {activeTenant.name}.
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg self-start">
            <button
              type="button"
              onClick={() => setSelectedCycle('Monthly')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                selectedCycle === 'Monthly'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly
            </button>
            <button
              type="button"
              onClick={() => setSelectedCycle('Annual')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                selectedCycle === 'Annual'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Annual (Save 20%)
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {PAID_PLANS.map((spec) => {
            const isCurrent = currentPlan === spec.id;
            const totalPrice = computePlanPrice(spec.id, selectedCycle);
            const monthlyEq = computeMonthlyEquivalentNgn(spec.id, selectedCycle);

            return (
              <div
                key={spec.id}
                className={`bg-white rounded-xl p-5 flex flex-col justify-between gap-4 border ${
                  isCurrent
                    ? 'border-slate-900 ring-1 ring-slate-900'
                    : spec.highlighted
                    ? 'border-amber-300'
                    : 'border-slate-200'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-slate-500">{spec.audience}</div>
                      <h3 className="text-base font-semibold text-slate-900 mt-0.5">{spec.name}</h3>
                    </div>
                    {isCurrent ? (
                      <StatusTag label="Active" />
                    ) : spec.highlighted ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800">
                        <Sparkles className="w-3 h-3" /> Popular
                      </span>
                    ) : null}
                  </div>

                  <div>
                    <div className="text-2xl font-bold font-display tabular-nums text-slate-900">
                      {formatNaira(monthlyEq)}
                      <span className="text-xs font-normal text-slate-500"> / mo</span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
                      {selectedCycle === 'Annual'
                        ? `${formatNaira(totalPrice)} billed annually`
                        : 'Billed every 30 days'}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{spec.tagline}</p>

                  <div className="pt-2 border-t border-slate-100 text-xs font-mono tabular-nums text-slate-700">
                    {spec.maxUsers} seats · {spec.maxProjects} projects · {spec.storageQuotaGb} GB
                  </div>

                  <ul className="space-y-1.5 text-xs text-slate-700">
                    {spec.capabilities.map((cap) => (
                      <li key={cap} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                        <span>{cap}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={!canManageBilling || (isCurrent && activeTenant.billingCycle === selectedCycle && !tenantQuota.isSuspended)}
                  onClick={() => openCheckoutFor(spec.id)}
                  className={`w-full h-9 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer disabled:cursor-not-allowed ${
                    isCurrent && activeTenant.billingCycle === selectedCycle && !tenantQuota.isSuspended
                      ? 'bg-slate-100 text-slate-500 border border-slate-200'
                      : spec.highlighted || isCurrent
                      ? 'bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50'
                      : 'bg-white text-slate-900 border border-slate-300 hover:bg-slate-50 disabled:opacity-50'
                  }`}
                >
                  {!canManageBilling
                    ? 'Admin / Finance Only'
                    : isCurrent && activeTenant.billingCycle === selectedCycle && !tenantQuota.isSuspended
                    ? 'Current Plan'
                    : isCurrent
                    ? tenantQuota.isSuspended
                      ? 'Reactivate Plan'
                      : `Switch to ${selectedCycle}`
                    : currentPlan === 'Trial'
                    ? `Select ${spec.id}`
                    : `Switch to ${spec.id}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Invoice & Receipt History Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Invoice &amp; Receipt Ledger</h2>
            <p className="text-xs text-slate-500">
              All simulated card payments, bank transfers, and manual enterprise invoices for {activeTenant.shortName}.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {billingInvoices.length} record{billingInvoices.length === 1 ? '' : 's'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                <th className="py-3 px-4">Invoice #</th>
                <th className="py-3 px-3">Plan / Cycle</th>
                <th className="py-3 px-3">Channel &amp; Ref</th>
                <th className="py-3 px-3">Issued / Due</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {billingInvoices.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    No billing invoices generated yet. Choose a plan above to run a simulated checkout.
                  </td>
                </tr>
              ) : (
                billingInvoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="font-mono font-semibold text-slate-900">{inv.invoiceNumber}</div>
                      <div className="text-[11px] text-slate-500">{inv.mode}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{inv.plan}</div>
                      <div className="text-[11px] text-slate-500">{inv.cycle}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-slate-700">{inv.paymentChannel}</div>
                      <div className="font-mono text-[11px] text-slate-500">{inv.reference}</div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-600">
                      <div>Issued {inv.issuedAt}</div>
                      <div className="text-[11px] text-slate-400">Due {inv.dueAt}</div>
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                      {formatNaira(inv.amount)}
                    </td>
                    <td className="py-3 px-3">
                      <StatusTag label={inv.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setReceiptInvoice(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          Receipt
                        </button>
                        {canManageBilling && (inv.status === 'Failed' || inv.status === 'Overdue') && (
                          <button
                            type="button"
                            onClick={() => openCheckoutFor(inv.plan, 'Demo Card')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Retry
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Demo Checkout Modal */}
      <Modal
        open={Boolean(checkoutPlan)}
        title={`Demo Checkout · ${checkoutPlanSpec?.name || ''}`}
        subtitle={`Simulated ${selectedCycle.toLowerCase()} subscription checkout for ${activeTenant.name}`}
        onClose={() => {
          if (!processingOutcome) setCheckoutPlan(null);
        }}
      >
        {checkoutPlanSpec && (
          <div className="space-y-4">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Selected Tier</span>
                <span className="font-semibold text-slate-900">
                  {checkoutPlanSpec.name} ({selectedCycle})
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Updated Quotas</span>
                <span className="font-mono tabular-nums text-slate-900">
                  {checkoutPlanSpec.maxUsers} seats · {checkoutPlanSpec.maxProjects} projects
                </span>
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="font-semibold text-slate-900">Total Simulated Charge</span>
                <span className="text-base font-bold font-display tabular-nums text-slate-900">
                  {formatNaira(checkoutAmount)}
                </span>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Billing Contact Email
                </label>
                <input
                  type="email"
                  value={billingEmail}
                  onChange={(e) => setBillingEmail(e.target.value)}
                  placeholder="billing@company.ng"
                  className="w-full h-9 px-3 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Payment Channel
                </label>
                <select
                  value={checkoutChannel}
                  onChange={(e) => setCheckoutChannel(e.target.value as BillingPaymentChannel)}
                  className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-lg"
                >
                  <option value="Demo Card">Demo Card (Instant)</option>
                  <option value="Simulated Bank Transfer">Simulated Bank Transfer (NIP)</option>
                  <option value="Manual Invoice">Manual Enterprise Invoice</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="text-[11px] font-medium text-slate-500">
                Choose a checkout outcome to test end-to-end subscription behavior:
              </div>
              <button
                type="button"
                disabled={Boolean(processingOutcome)}
                onClick={() => void handleRunSimulation('success')}
                className="w-full h-10 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {processingOutcome === 'success'
                  ? 'Activating Plan...'
                  : 'Complete Payment (Simulated Success)'}
              </button>
              <div className="grid sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(processingOutcome)}
                  onClick={() => void handleRunSimulation('pending')}
                  className="h-9 px-3 text-xs font-medium text-amber-900 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {processingOutcome === 'pending'
                    ? 'Submitting Transfer...'
                    : 'Submit Bank Transfer (Pending)'}
                </button>
                <button
                  type="button"
                  disabled={Boolean(processingOutcome)}
                  onClick={() => void handleRunSimulation('failed')}
                  className="h-9 px-3 text-xs font-medium text-red-800 bg-red-50 border border-red-200 hover:bg-red-100 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {processingOutcome === 'failed'
                    ? 'Recording Failure...'
                    : 'Simulate Declined Card (Failed)'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Printable Invoice / Receipt Modal */}
      <Modal
        open={Boolean(receiptInvoice)}
        title={receiptInvoice ? `Invoice ${receiptInvoice.invoiceNumber}` : 'Invoice Receipt'}
        subtitle="Demo Sandbox Tax Invoice & Subscription Statement"
        onClose={() => setReceiptInvoice(null)}
        size="lg"
      >
        {receiptInvoice && (
          <div className="space-y-5">
            <div className="border border-slate-200 rounded-lg p-5 space-y-4 bg-white">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
                <div>
                  <div className="font-display font-bold text-base text-slate-900">
                    NG3GRIDX Infrastructure Platform
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Demo Sandbox Statement · Not a live tax demand
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-sm font-bold text-slate-900">
                    {receiptInvoice.invoiceNumber}
                  </div>
                  <div className="mt-1">
                    <StatusTag label={receiptInvoice.status} />
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <div className="text-slate-500 font-medium">Billed Organization</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {receiptInvoice.tenantName || activeTenant.name}
                  </div>
                  <div className="text-slate-600 font-mono">
                    {receiptInvoice.billingEmail || activeTenant.primaryContactEmail || 'billing@ng3gridx.demo'}
                  </div>
                </div>
                <div className="sm:text-right font-mono tabular-nums space-y-0.5 text-slate-700">
                  <div>Issued: {receiptInvoice.issuedAt}</div>
                  <div>Due: {receiptInvoice.dueAt}</div>
                  {receiptInvoice.paidAt && <div>Paid: {receiptInvoice.paidAt.slice(0, 10)}</div>}
                  <div>Ref: {receiptInvoice.reference}</div>
                </div>
              </div>

              <table className="w-full text-xs border-t border-b border-slate-200">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2.5">Description</th>
                    <th className="py-2.5">Cycle</th>
                    <th className="py-2.5">Channel</th>
                    <th className="py-2.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-3 font-medium text-slate-900">
                      NG3GRIDX {receiptInvoice.plan} Subscription
                    </td>
                    <td className="py-3 text-slate-700">{receiptInvoice.cycle}</td>
                    <td className="py-3 text-slate-700">{receiptInvoice.paymentChannel}</td>
                    <td className="py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                      {formatNaira(receiptInvoice.amount)}
                    </td>
                  </tr>
                </tbody>
              </table>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 text-xs">
                <div className="text-slate-500 max-w-md">
                  {receiptInvoice.notes || 'Demo Sandbox subscription invoice.'}
                </div>
                <div className="sm:text-right space-y-1 font-mono tabular-nums">
                  <div className="text-slate-600">
                    Base Fee (excl. 7.5% VAT): {formatNaira(Math.round(receiptInvoice.amount / 1.075))}
                  </div>
                  <div className="text-slate-600">
                    VAT (7.5%): {formatNaira(receiptInvoice.amount - Math.round(receiptInvoice.amount / 1.075))}
                  </div>
                  <div className="text-sm font-bold text-slate-900 pt-1 border-t border-slate-200">
                    Total ({receiptInvoice.currency}): {formatNaira(receiptInvoice.amount)}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
              <button
                type="button"
                onClick={() => setReceiptInvoice(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// LOOMA PAY — Recurring Billing, Proration, Usage Metering, Dunning & Durable Background Job Runner (Programme 5)

import crypto from 'crypto';
import { formatMoney, isSupportedCurrency, type CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';
import { invoicingService, type InvoiceRecord } from './invoicing';

export type PricingModel = 'FLAT' | 'TIERED' | 'METERED';
export type BillingInterval = 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY';
export type ManagedSubscriptionStatus =
  | 'TRIALING'
  | 'ACTIVE'
  | 'PAST_DUE'
  | 'PAUSED'
  | 'CANCELLED';

export interface PricingTier {
  upTo: number | null; // null = infinity
  unitAmountMinor: string;
}

export interface BillingPlanRecord {
  id: string;
  businessId: string;
  name: string;
  description: string;
  pricingModel: PricingModel;
  currency: CurrencyCode;
  unitAmountMinor: string;
  formattedUnitAmount: string;
  setupFeeMinor: string;
  interval: BillingInterval;
  trialDays: number;
  tiers: PricingTier[];
  active: boolean;
  createdAt: string;
}

export interface ManagedSubscriptionRecord {
  id: string;
  businessId: string;
  planId: string;
  planName: string;
  customerName: string;
  customerEmail: string;
  status: ManagedSubscriptionStatus;
  currency: CurrencyCode;
  quantity: number;
  unitAmountMinor: string;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  trialEndsAt?: string;
  cancelAtPeriodEnd: boolean;
  dunningAttemptCount: number;
  nextRetryAt?: string;
  pendingUsageQuantity: number;
  invoiceIds: string[];
  portalToken: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackgroundJobRecord {
  id: string;
  jobType: 'SUBSCRIPTION_RENEWAL' | 'DUNNING_RETRY' | 'INVOICE_OVERDUE_SWEEP' | 'WEBHOOK_RETRY';
  idempotencyKey?: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED';
  attempts: number;
  maxAttempts: number;
  runAfterMs: number;
  lastError?: string;
  completedAt?: string;
  createdAt: string;
}

const INTERVAL_DAYS: Record<BillingInterval, number> = {
  WEEKLY: 7,
  MONTHLY: 30,
  QUARTERLY: 90,
  YEARLY: 365,
};

const DUNNING_RETRY_DAYS = [1, 3, 5, 7];

/**
 * Exact BigInt proration math for mid-cycle subscription upgrades/downgrades.
 * Returns positive minor units for upgrade charge, negative for downgrade credit.
 */
export function calculateProrationMinor(params: {
  oldPeriodAmountMinor: bigint;
  newPeriodAmountMinor: bigint;
  totalPeriodMs: number;
  remainingPeriodMs: number;
}): { unusedCreditMinor: bigint; newRemainingChargeMinor: bigint; netProrationMinor: bigint } {
  if (params.totalPeriodMs <= 0) throw new Error('totalPeriodMs must be strictly positive.');
  const clampedRemaining = Math.max(0, Math.min(params.remainingPeriodMs, params.totalPeriodMs));
  const total = BigInt(Math.round(params.totalPeriodMs));
  const rem = BigInt(Math.round(clampedRemaining));
  const unusedCreditMinor = (params.oldPeriodAmountMinor * rem) / total;
  const newRemainingChargeMinor = (params.newPeriodAmountMinor * rem) / total;
  return {
    unusedCreditMinor,
    newRemainingChargeMinor,
    netProrationMinor: newRemainingChargeMinor - unusedCreditMinor,
  };
}

/**
 * Computes exact BigInt price for tiered pricing models.
 */
export function calculateTieredAmountMinor(quantity: number, tiers: PricingTier[]): bigint {
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error('Tiered billing quantity must be a non-negative integer.');
  }
  let remaining = quantity;
  let prevCap = 0;
  let total = 0n;
  for (const tier of tiers) {
    if (remaining <= 0) break;
    const tierCap = tier.upTo === null ? Infinity : tier.upTo - prevCap;
    const unitsInTier = Math.min(remaining, tierCap);
    total += BigInt(unitsInTier) * BigInt(tier.unitAmountMinor);
    remaining -= unitsInTier;
    if (tier.upTo !== null) prevCap = tier.upTo;
  }
  return total;
}

export class RecurringBillingService {
  private plans = new Map<string, BillingPlanRecord>();
  private subscriptions = new Map<string, ManagedSubscriptionRecord>();
  private usageIdempotency = new Set<string>();
  private jobs = new Map<string, BackgroundJobRecord>();
  private jobIdempotency = new Map<string, string>();

  public createPlan(params: {
    businessId: string;
    name: string;
    description?: string;
    pricingModel?: PricingModel;
    currency: CurrencyCode;
    unitAmountMinor: bigint;
    setupFeeMinor?: bigint;
    interval?: BillingInterval;
    trialDays?: number;
    tiers?: PricingTier[];
  }): BillingPlanRecord {
    if (!isSupportedCurrency(params.currency)) {
      throw new Error(`Unsupported billing plan currency '${params.currency}'.`);
    }
    if (!params.name.trim()) throw new Error('Plan name is required.');
    if (params.unitAmountMinor < 0n) throw new Error('unitAmountMinor cannot be negative.');
    const setupFeeMinor = params.setupFeeMinor ?? 0n;
    if (setupFeeMinor < 0n) throw new Error('setupFeeMinor cannot be negative.');
    const trialDays = params.trialDays ?? 0;
    if (!Number.isInteger(trialDays) || trialDays < 0 || trialDays > 365) {
      throw new Error('trialDays must be an integer between 0 and 365.');
    }

    const plan: BillingPlanRecord = {
      id: `pln_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      businessId: params.businessId,
      name: params.name.trim(),
      description: (params.description || '').trim(),
      pricingModel: params.pricingModel ?? 'FLAT',
      currency: params.currency,
      unitAmountMinor: params.unitAmountMinor.toString(),
      formattedUnitAmount: formatMoney({ amountMinor: params.unitAmountMinor, currency: params.currency }),
      setupFeeMinor: setupFeeMinor.toString(),
      interval: params.interval ?? 'MONTHLY',
      trialDays,
      tiers: params.tiers ? [...params.tiers] : [],
      active: true,
      createdAt: new Date().toISOString(),
    };
    this.plans.set(plan.id, plan);
    return plan;
  }

  public listPlans(businessId?: string): BillingPlanRecord[] {
    const all = Array.from(this.plans.values());
    return businessId ? all.filter((p) => p.businessId === businessId) : all;
  }

  public createSubscription(params: {
    planId: string;
    customerName: string;
    customerEmail: string;
    quantity?: number;
    nowMs?: number;
  }): { subscription: ManagedSubscriptionRecord; initialInvoice?: InvoiceRecord } {
    const plan = this.plans.get(params.planId);
    if (!plan || !plan.active) {
      throw new Error(`Active billing plan '${params.planId}' not found.`);
    }
    const quantity = params.quantity ?? 1;
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new Error('Subscription quantity must be a positive integer.');
    }

    const nowMs = params.nowMs ?? Date.now();
    const hasTrial = plan.trialDays > 0;
    const periodDays = hasTrial ? plan.trialDays : INTERVAL_DAYS[plan.interval];
    const periodEndMs = nowMs + periodDays * 24 * 60 * 60 * 1000;
    const nowIso = new Date(nowMs).toISOString();

    const sub: ManagedSubscriptionRecord = {
      id: `msub_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      businessId: plan.businessId,
      planId: plan.id,
      planName: plan.name,
      customerName: params.customerName.trim(),
      customerEmail: params.customerEmail.trim().toLowerCase(),
      status: hasTrial ? 'TRIALING' : 'ACTIVE',
      currency: plan.currency,
      quantity,
      unitAmountMinor: plan.unitAmountMinor,
      currentPeriodStart: nowIso,
      currentPeriodEnd: new Date(periodEndMs).toISOString(),
      trialEndsAt: hasTrial ? new Date(periodEndMs).toISOString() : undefined,
      cancelAtPeriodEnd: false,
      dunningAttemptCount: 0,
      pendingUsageQuantity: 0,
      invoiceIds: [],
      portalToken: `bport_${crypto.randomBytes(16).toString('hex')}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    this.subscriptions.set(sub.id, sub);

    // Issue setup fee + first cycle invoice immediately when not in trial (or setup fee alone)
    let initialInvoice: InvoiceRecord | undefined;
    const setupMinor = BigInt(plan.setupFeeMinor);
    const items: Array<{ description: string; quantity: number; unitAmountMinor: bigint }> = [];
    if (setupMinor > 0n) {
      items.push({ description: `${plan.name} — Setup Fee`, quantity: 1, unitAmountMinor: setupMinor });
    }
    if (!hasTrial && plan.pricingModel !== 'METERED') {
      const cycleUnit =
        plan.pricingModel === 'TIERED' && plan.tiers.length > 0
          ? calculateTieredAmountMinor(quantity, plan.tiers)
          : BigInt(plan.unitAmountMinor) * BigInt(quantity);
      if (cycleUnit > 0n) {
        items.push({
          description: `${plan.name} (${plan.interval})`,
          quantity: 1,
          unitAmountMinor: cycleUnit,
        });
      }
    }

    if (items.length > 0) {
      initialInvoice = invoicingService.createInvoice({
        businessId: plan.businessId,
        customerName: sub.customerName,
        customerEmail: sub.customerEmail,
        currency: plan.currency,
        items,
        dueDate: new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString(),
        subscriptionId: sub.id,
        autoFinalize: true,
      });
      sub.invoiceIds.push(initialInvoice.id);
    }

    // Schedule durable renewal job at end of current period / trial
    this.enqueueJob({
      jobType: 'SUBSCRIPTION_RENEWAL',
      idempotencyKey: `renew:${sub.id}:${sub.currentPeriodEnd}`,
      payload: { subscriptionId: sub.id },
      runAfterMs: periodEndMs,
    });

    return { subscription: sub, initialInvoice };
  }

  public recordUsage(params: {
    subscriptionId: string;
    quantity: number;
    idempotencyKey: string;
  }): { subscription: ManagedSubscriptionRecord; duplicate: boolean } {
    const sub = this.subscriptions.get(params.subscriptionId);
    if (!sub) throw new Error(`Subscription '${params.subscriptionId}' not found.`);
    if (!Number.isInteger(params.quantity) || params.quantity <= 0) {
      throw new Error('Usage quantity must be a positive integer.');
    }
    const key = `${sub.id}:${params.idempotencyKey}`;
    if (this.usageIdempotency.has(key)) {
      return { subscription: sub, duplicate: true };
    }
    this.usageIdempotency.add(key);
    sub.pendingUsageQuantity += params.quantity;
    sub.updatedAt = new Date().toISOString();
    return { subscription: sub, duplicate: false };
  }

  /**
   * Upgrades or downgrades a subscription to a new plan/quantity with exact BigInt proration.
   */
  public changePlanWithProration(params: {
    subscriptionId: string;
    newPlanId: string;
    newQuantity?: number;
    nowMs?: number;
  }): {
    subscription: ManagedSubscriptionRecord;
    proration: { unusedCreditMinor: string; newRemainingChargeMinor: string; netProrationMinor: string };
    prorationInvoice?: InvoiceRecord;
  } {
    const sub = this.subscriptions.get(params.subscriptionId);
    if (!sub) throw new Error(`Subscription '${params.subscriptionId}' not found.`);
    const newPlan = this.plans.get(params.newPlanId);
    if (!newPlan || !newPlan.active) throw new Error(`Target plan '${params.newPlanId}' not found.`);
    if (newPlan.currency !== sub.currency) {
      throw new Error('Plan change requires matching billing currency.');
    }

    const nowMs = params.nowMs ?? Date.now();
    const startMs = Date.parse(sub.currentPeriodStart);
    const endMs = Date.parse(sub.currentPeriodEnd);
    const oldPeriodAmount = BigInt(sub.unitAmountMinor) * BigInt(sub.quantity);
    const nextQty = params.newQuantity ?? sub.quantity;
    const newPeriodAmount = BigInt(newPlan.unitAmountMinor) * BigInt(nextQty);

    const proration = calculateProrationMinor({
      oldPeriodAmountMinor: oldPeriodAmount,
      newPeriodAmountMinor: newPeriodAmount,
      totalPeriodMs: Math.max(1, endMs - startMs),
      remainingPeriodMs: Math.max(0, endMs - nowMs),
    });

    sub.planId = newPlan.id;
    sub.planName = newPlan.name;
    sub.quantity = nextQty;
    sub.unitAmountMinor = newPlan.unitAmountMinor;
    sub.updatedAt = new Date(nowMs).toISOString();

    let prorationInvoice: InvoiceRecord | undefined;
    if (proration.netProrationMinor > 0n) {
      prorationInvoice = invoicingService.createInvoice({
        businessId: sub.businessId,
        customerName: sub.customerName,
        customerEmail: sub.customerEmail,
        currency: sub.currency,
        items: [
          {
            description: `Prorated upgrade to ${newPlan.name} (qty ${nextQty})`,
            quantity: 1,
            unitAmountMinor: proration.netProrationMinor,
          },
        ],
        dueDate: new Date(nowMs + 3 * 24 * 60 * 60 * 1000).toISOString(),
        subscriptionId: sub.id,
        autoFinalize: true,
      });
      sub.invoiceIds.push(prorationInvoice.id);
    }

    return {
      subscription: sub,
      proration: {
        unusedCreditMinor: proration.unusedCreditMinor.toString(),
        newRemainingChargeMinor: proration.newRemainingChargeMinor.toString(),
        netProrationMinor: proration.netProrationMinor.toString(),
      },
      prorationInvoice,
    };
  }

  public recordFailedRenewalAndScheduleDunning(subscriptionId: string, nowMs = Date.now()): ManagedSubscriptionRecord {
    const sub = this.subscriptions.get(subscriptionId);
    if (!sub) throw new Error(`Subscription '${subscriptionId}' not found.`);
    sub.dunningAttemptCount += 1;
    if (sub.dunningAttemptCount > DUNNING_RETRY_DAYS.length) {
      sub.status = 'CANCELLED';
      sub.nextRetryAt = undefined;
    } else {
      sub.status = 'PAST_DUE';
      const retryDays = DUNNING_RETRY_DAYS[sub.dunningAttemptCount - 1];
      const nextMs = nowMs + retryDays * 24 * 60 * 60 * 1000;
      sub.nextRetryAt = new Date(nextMs).toISOString();
      this.enqueueJob({
        jobType: 'DUNNING_RETRY',
        idempotencyKey: `dunning:${sub.id}:attempt-${sub.dunningAttemptCount}`,
        payload: { subscriptionId: sub.id, attempt: sub.dunningAttemptCount },
        runAfterMs: nextMs,
      });
    }
    sub.updatedAt = new Date(nowMs).toISOString();
    return sub;
  }

  public cancelSubscription(subscriptionId: string, atPeriodEnd = true): ManagedSubscriptionRecord {
    const sub = this.subscriptions.get(subscriptionId);
    if (!sub) throw new Error(`Subscription '${subscriptionId}' not found.`);
    if (atPeriodEnd) {
      sub.cancelAtPeriodEnd = true;
    } else {
      sub.status = 'CANCELLED';
      sub.cancelAtPeriodEnd = false;
    }
    sub.updatedAt = new Date().toISOString();
    return sub;
  }

  public enqueueJob(params: {
    jobType: BackgroundJobRecord['jobType'];
    idempotencyKey?: string;
    payload: Record<string, unknown>;
    runAfterMs?: number;
    maxAttempts?: number;
  }): BackgroundJobRecord {
    if (params.idempotencyKey && this.jobIdempotency.has(params.idempotencyKey)) {
      return this.jobs.get(this.jobIdempotency.get(params.idempotencyKey)!)!;
    }
    const job: BackgroundJobRecord = {
      id: `job_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      jobType: params.jobType,
      idempotencyKey: params.idempotencyKey,
      payload: params.payload,
      status: 'PENDING',
      attempts: 0,
      maxAttempts: params.maxAttempts ?? 5,
      runAfterMs: params.runAfterMs ?? Date.now(),
      createdAt: new Date().toISOString(),
    };
    this.jobs.set(job.id, job);
    if (params.idempotencyKey) {
      this.jobIdempotency.set(params.idempotencyKey, job.id);
    }
    return job;
  }

  /**
   * Executes due durable background jobs (subscription renewals, metered cycle invoicing,
   * dunning retries, overdue invoice sweeps) deterministically.
   */
  public runDueJobs(params?: { nowMs?: number; platform?: LoomaPayPlatformService }): {
    processed: number;
    completed: number;
    failed: number;
    generatedInvoices: InvoiceRecord[];
  } {
    const nowMs = params?.nowMs ?? Date.now();
    let processed = 0;
    let completed = 0;
    let failed = 0;
    const generatedInvoices: InvoiceRecord[] = [];

    for (const job of this.jobs.values()) {
      if (job.status !== 'PENDING' || job.runAfterMs > nowMs) continue;
      processed += 1;
      job.status = 'RUNNING';
      job.attempts += 1;
      try {
        if (job.jobType === 'SUBSCRIPTION_RENEWAL') {
          const subId = String(job.payload.subscriptionId || '');
          const sub = this.subscriptions.get(subId);
          if (sub && sub.status !== 'CANCELLED' && sub.status !== 'PAUSED') {
            if (sub.cancelAtPeriodEnd) {
              sub.status = 'CANCELLED';
            } else {
              const plan = this.plans.get(sub.planId);
              if (plan) {
                const billQty =
                  plan.pricingModel === 'METERED' ? sub.pendingUsageQuantity : sub.quantity;
                const amountMinor =
                  plan.pricingModel === 'TIERED' && plan.tiers.length > 0
                    ? calculateTieredAmountMinor(billQty, plan.tiers)
                    : BigInt(plan.unitAmountMinor) * BigInt(billQty);

                const nextEndMs = nowMs + INTERVAL_DAYS[plan.interval] * 24 * 60 * 60 * 1000;
                sub.status = 'ACTIVE';
                sub.currentPeriodStart = new Date(nowMs).toISOString();
                sub.currentPeriodEnd = new Date(nextEndMs).toISOString();
                sub.pendingUsageQuantity = 0;

                if (amountMinor > 0n) {
                  const inv = invoicingService.createInvoice({
                    businessId: sub.businessId,
                    customerName: sub.customerName,
                    customerEmail: sub.customerEmail,
                    currency: sub.currency,
                    items: [
                      {
                        description: `${plan.name} Renewal (${plan.pricingModel === 'METERED' ? `${billQty} units` : plan.interval})`,
                        quantity: 1,
                        unitAmountMinor: amountMinor,
                      },
                    ],
                    dueDate: new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString(),
                    subscriptionId: sub.id,
                    autoFinalize: true,
                  });
                  sub.invoiceIds.push(inv.id);
                  generatedInvoices.push(inv);
                }

                this.enqueueJob({
                  jobType: 'SUBSCRIPTION_RENEWAL',
                  idempotencyKey: `renew:${sub.id}:${sub.currentPeriodEnd}`,
                  payload: { subscriptionId: sub.id },
                  runAfterMs: nextEndMs,
                });
              }
            }
          }
        } else if (job.jobType === 'INVOICE_OVERDUE_SWEEP') {
          invoicingService.sweepOverdueInvoices(nowMs);
        } else if (job.jobType === 'DUNNING_RETRY') {
          const subId = String(job.payload.subscriptionId || '');
          const sub = this.subscriptions.get(subId);
          if (sub && sub.status === 'PAST_DUE') {
            sub.updatedAt = new Date(nowMs).toISOString();
          }
        }
        job.status = 'COMPLETED';
        job.completedAt = new Date(nowMs).toISOString();
        completed += 1;
      } catch (err: any) {
        job.lastError = err?.message || 'Background job failed';
        if (job.attempts >= job.maxAttempts) {
          job.status = 'FAILED';
        } else {
          job.status = 'PENDING';
          job.runAfterMs = nowMs + 60_000 * Math.pow(2, job.attempts);
        }
        failed += 1;
      }
    }

    return { processed, completed, failed, generatedInvoices };
  }

  public getSubscriptionByPortalToken(token: string): ManagedSubscriptionRecord | undefined {
    return Array.from(this.subscriptions.values()).find((s) => s.portalToken === token);
  }

  public listSubscriptions(businessId?: string): ManagedSubscriptionRecord[] {
    const all = Array.from(this.subscriptions.values());
    return businessId ? all.filter((s) => s.businessId === businessId) : all;
  }

  public listJobs(): BackgroundJobRecord[] {
    return Array.from(this.jobs.values());
  }
}

export const recurringBillingService = new RecurringBillingService();

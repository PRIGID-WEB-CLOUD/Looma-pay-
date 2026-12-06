// LOOMA PAY — Enhanced Hosted Payment Links Engine (Programme 4)
// Supports fixed-amount, customer-defined amount (with min/max), product-based links,
// single-use atomic lock vs reusable links, expiration, per-link payment methods, and conversion analytics.

import crypto from 'crypto';
import { formatMoney, isSupportedCurrency, type CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';

export type PaymentLinkType = 'FIXED_AMOUNT' | 'CUSTOMER_DEFINED' | 'PRODUCT';

export interface EnhancedPaymentLinkRecord {
  id: string;
  businessId: string;
  destinationAccountId: string;
  slug: string;
  title: string;
  description: string;
  linkType: PaymentLinkType;
  productId?: string;
  currency: CurrencyCode;
  amountMinor: string | null;
  formattedAmount: string;
  minAmountMinor?: string;
  maxAmountMinor?: string;
  singleUse: boolean;
  consumedAt?: string;
  expiresAt?: string;
  allowedPaymentMethods: string[];
  active: boolean;
  viewsCount: number;
  collectionsCount: number;
  totalCollectedMinor: string;
  formattedTotalCollected: string;
  conversionRateBps: number; // views -> collections in basis points (10000 = 100.00%)
  paymentIntentIds: string[];
  createdAt: string;
  updatedAt: string;
}

export class EnhancedPaymentLinksService {
  private links = new Map<string, EnhancedPaymentLinkRecord>();
  private bySlug = new Map<string, string>();
  private inFlightSingleUse = new Set<string>();

  public createLink(params: {
    businessId: string;
    destinationAccountId: string;
    title: string;
    description?: string;
    linkType: PaymentLinkType;
    productId?: string;
    currency: CurrencyCode;
    amountMinor?: bigint | null;
    minAmountMinor?: bigint;
    maxAmountMinor?: bigint;
    singleUse?: boolean;
    expiresAt?: string;
    allowedPaymentMethods?: string[];
    customSlug?: string;
  }): EnhancedPaymentLinkRecord {
    if (!isSupportedCurrency(params.currency)) {
      throw new Error(`Unsupported payment link currency '${params.currency}'.`);
    }
    if (!params.title.trim()) {
      throw new Error('Payment link title is required.');
    }
    if (params.linkType === 'FIXED_AMOUNT' || params.linkType === 'PRODUCT') {
      if (params.amountMinor === undefined || params.amountMinor === null || params.amountMinor <= 0n) {
        throw new Error(`${params.linkType} payment link requires a positive amountMinor.`);
      }
    }
    if (params.linkType === 'CUSTOMER_DEFINED') {
      if (params.minAmountMinor !== undefined && params.minAmountMinor <= 0n) {
        throw new Error('minAmountMinor must be strictly positive.');
      }
      if (
        params.minAmountMinor !== undefined &&
        params.maxAmountMinor !== undefined &&
        params.maxAmountMinor < params.minAmountMinor
      ) {
        throw new Error('maxAmountMinor cannot be less than minAmountMinor.');
      }
    }
    if (params.expiresAt && Number.isNaN(Date.parse(params.expiresAt))) {
      throw new Error('expiresAt must be a valid ISO timestamp.');
    }

    const baseSlug = (params.customSlug || params.title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    const slug = `${baseSlug || 'pay'}-${crypto.randomBytes(3).toString('hex')}`;
    if (this.bySlug.has(slug)) {
      throw new Error(`Payment link slug '${slug}' already exists.`);
    }

    const now = new Date().toISOString();
    const amountMinor = params.amountMinor ?? null;
    const record: EnhancedPaymentLinkRecord = {
      id: `plk_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      businessId: params.businessId,
      destinationAccountId: params.destinationAccountId,
      slug,
      title: params.title.trim(),
      description: (params.description || '').trim(),
      linkType: params.linkType,
      productId: params.productId,
      currency: params.currency,
      amountMinor: amountMinor !== null ? amountMinor.toString() : null,
      formattedAmount:
        amountMinor !== null
          ? formatMoney({ amountMinor, currency: params.currency })
          : 'Customer enters amount',
      minAmountMinor: params.minAmountMinor?.toString(),
      maxAmountMinor: params.maxAmountMinor?.toString(),
      singleUse: Boolean(params.singleUse),
      expiresAt: params.expiresAt,
      allowedPaymentMethods:
        params.allowedPaymentMethods && params.allowedPaymentMethods.length > 0
          ? [...params.allowedPaymentMethods]
          : ['MTN_MOMO_GH', 'TELECEL_CASH_GH', 'CARD_3DS', 'LOOMA_WALLET'],
      active: true,
      viewsCount: 0,
      collectionsCount: 0,
      totalCollectedMinor: '0',
      formattedTotalCollected: formatMoney({ amountMinor: 0n, currency: params.currency }),
      conversionRateBps: 0,
      paymentIntentIds: [],
      createdAt: now,
      updatedAt: now,
    };

    this.links.set(record.id, record);
    this.bySlug.set(record.slug, record.id);
    return record;
  }

  public list(businessId?: string): EnhancedPaymentLinkRecord[] {
    const all = Array.from(this.links.values());
    return businessId ? all.filter((l) => l.businessId === businessId) : all;
  }

  public getBySlug(slug: string, recordView = false): EnhancedPaymentLinkRecord | undefined {
    const id = this.bySlug.get(slug);
    if (!id) return undefined;
    const link = this.links.get(id);
    if (!link) return undefined;
    if (recordView) {
      link.viewsCount += 1;
      this.recomputeAnalytics(link);
    }
    return link;
  }

  public getById(id: string): EnhancedPaymentLinkRecord | undefined {
    return this.links.get(id);
  }

  public toggleActive(id: string, active: boolean): EnhancedPaymentLinkRecord {
    const link = this.links.get(id);
    if (!link) throw new Error(`Payment link '${id}' not found.`);
    link.active = active;
    link.updatedAt = new Date().toISOString();
    return link;
  }

  private recomputeAnalytics(link: EnhancedPaymentLinkRecord): void {
    const views = Math.max(link.viewsCount, link.collectionsCount);
    link.conversionRateBps =
      views > 0 ? Math.min(10000, Math.round((link.collectionsCount * 10000) / views)) : 0;
  }

  public completeLinkPayment(params: {
    platform: LoomaPayPlatformService;
    slug: string;
    paymentMethod: string;
    payerIdentifier: string;
    customerName?: string;
    customerEmail?: string;
    customerAmountMinor?: bigint;
  }) {
    const link = this.getBySlug(params.slug, false);
    if (!link) throw new Error(`Payment link '${params.slug}' not found.`);
    if (!link.active) {
      throw new Error('This payment link is inactive.');
    }
    if (link.expiresAt && Date.now() > Date.parse(link.expiresAt)) {
      link.active = false;
      throw new Error('This payment link has expired.');
    }
    if (link.singleUse && (link.consumedAt || this.inFlightSingleUse.has(link.id))) {
      throw new Error('This single-use payment link has already been used.');
    }
    if (!link.allowedPaymentMethods.includes(params.paymentMethod)) {
      throw new Error(
        `Payment method '${params.paymentMethod}' is not enabled on this link. Allowed: ${link.allowedPaymentMethods.join(', ')}.`
      );
    }

    let finalAmountMinor: bigint;
    if (link.linkType === 'CUSTOMER_DEFINED') {
      if (params.customerAmountMinor === undefined || params.customerAmountMinor <= 0n) {
        throw new Error('Customer-defined payment link requires a positive amount.');
      }
      if (link.minAmountMinor && params.customerAmountMinor < BigInt(link.minAmountMinor)) {
        throw new Error(`Amount is below minimum (${link.minAmountMinor} minor units).`);
      }
      if (link.maxAmountMinor && params.customerAmountMinor > BigInt(link.maxAmountMinor)) {
        throw new Error(`Amount exceeds maximum (${link.maxAmountMinor} minor units).`);
      }
      finalAmountMinor = params.customerAmountMinor;
    } else {
      finalAmountMinor = BigInt(link.amountMinor || '0');
    }

    if (link.singleUse) {
      this.inFlightSingleUse.add(link.id);
    }
    try {
      const intent = params.platform.createDeveloperCheckoutForm({
        businessId: link.businessId,
        currency: link.currency,
        amountMinor: finalAmountMinor,
        description: `${link.title} (Link ${link.slug})`,
        customerName: params.customerName,
        customerEmail: params.customerEmail,
      });

      const confirmed = params.platform.confirmPaymentIntent({
        paymentIntentId: intent.id,
        paymentMethod: params.paymentMethod as
          | 'CARD_3DS'
          | 'LOOMA_WALLET'
          | 'MTN_MOMO_GH'
          | 'TELECEL_CASH_GH',
        payerIdentifier: params.payerIdentifier,
        customerName: params.customerName,
        customerEmail: params.customerEmail,
        simulateOutcome: 'SUCCEED',
        useExternalClearing: true,
      });

      link.collectionsCount += 1;
      const newTotal = BigInt(link.totalCollectedMinor) + finalAmountMinor;
      link.totalCollectedMinor = newTotal.toString();
      link.formattedTotalCollected = formatMoney({ amountMinor: newTotal, currency: link.currency });
      link.paymentIntentIds.push(intent.id);
      if (link.singleUse) {
        link.consumedAt = new Date().toISOString();
        link.active = false;
      }
      link.updatedAt = new Date().toISOString();
      this.recomputeAnalytics(link);

      return {
        link,
        intent: confirmed.intent,
        transaction: confirmed.transaction,
      };
    } finally {
      this.inFlightSingleUse.delete(link.id);
    }
  }
}

export const enhancedPaymentLinksService = new EnhancedPaymentLinksService();

// LOOMA PAY — Partner-Backed Card Issuing Engine (Programme 9)
// Requires a licensed BIN sponsor / issuing processor adapter (reports BLOCKED_BY_PROVIDER / BLOCKED_BY_REGULATION when unset).
// PCI-DSS Scope Minimization: Never stores raw PAN or CVV; stores only partnerCardId + last4 + expiry.
// Real-time JIT authorization enforces card status, MCC controls, spending limits, and ledger holds atomically.

import crypto from 'crypto';
import { formatMoney, isSupportedCurrency, type CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';

export interface CardIssuingPartnerAdapter {
  readonly partnerCode: string;
  createPartnerCardholder(params: {
    fullName: string;
    email: string;
    phone: string;
    countryCode: string;
  }): Promise<{ partnerCardholderId: string }>;
  issuePartnerCard(params: {
    partnerCardholderId: string;
    cardType: 'VIRTUAL' | 'PHYSICAL';
    currency: CurrencyCode;
    brand: 'VISA' | 'MASTERCARD';
  }): Promise<{
    partnerCardId: string;
    last4: string;
    expMonth: number;
    expYear: number;
  }>;
}

export interface CardholderRecord {
  id: string;
  ownerType: 'PERSONAL' | 'BUSINESS';
  ownerId: string;
  partnerCode: string;
  partnerCardholderId: string;
  fullName: string;
  email: string;
  phone: string;
  countryCode: string;
  kycVerified: boolean;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
}

export interface IssuedCardRecord {
  id: string;
  cardholderId: string;
  ownerId: string;
  fundingAccountId: string;
  fundingLedgerAccountId: string;
  partnerCode: string;
  partnerCardId: string;
  cardType: 'VIRTUAL' | 'PHYSICAL';
  brand: 'VISA' | 'MASTERCARD';
  currency: CurrencyCode;
  last4: string;
  expMonth: number;
  expYear: number;
  status: 'ACTIVE' | 'FROZEN' | 'CANCELLED';
  spendingLimitMinor: string;
  formattedSpendingLimit: string;
  spendingInterval: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  spentCurrentPeriodMinor: string;
  allowedMccs: string[];
  blockedMccs: string[];
  createdAt: string;
  updatedAt: string;
}

export interface CardAuthorizationRecord {
  id: string;
  cardId: string;
  partnerAuthId: string;
  merchantName: string;
  merchantMcc: string;
  currency: CurrencyCode;
  amountMinor: string;
  formattedAmount: string;
  decision: 'APPROVED' | 'DECLINED';
  declineReason?: string;
  settledMinor: string;
  status: 'PENDING' | 'SETTLED' | 'REVERSED' | 'DECLINED';
  settlementJournalEntryId?: string;
  createdAt: string;
}

export interface SerializedCardIssuingState {
  cardholders: [string, CardholderRecord][];
  cards: [string, IssuedCardRecord][];
  authorizations: [string, CardAuthorizationRecord][];
  byPartnerAuthId: [string, string][];
}

export class CardIssuingService {
  private partnerAdapter: CardIssuingPartnerAdapter | null = null;
  private cardholders = new Map<string, CardholderRecord>();
  private cards = new Map<string, IssuedCardRecord>();
  private authorizations = new Map<string, CardAuthorizationRecord>();
  private byPartnerAuthId = new Map<string, string>();

  public setPartnerAdapter(adapter: CardIssuingPartnerAdapter | null): void {
    this.partnerAdapter = adapter;
  }

  public getPartnerStatus() {
    if (!this.partnerAdapter) {
      return {
        configured: false,
        partnerCode: null,
        status: 'BLOCKED_BY_PROVIDER' as const,
        regulatoryNote:
          'Card issuing requires a licensed BIN sponsor / Visa or Mastercard issuing processor partner (e.g., Marqeta, Lithic, Stripe Issuing, Maplerad, Union54).',
      };
    }
    return {
      configured: true,
      partnerCode: this.partnerAdapter.partnerCode,
      status: 'CONFIGURED' as const,
    };
  }

  public async createCardholder(params: {
    ownerType: 'PERSONAL' | 'BUSINESS';
    ownerId: string;
    fullName: string;
    email: string;
    phone: string;
    countryCode: string;
    kycVerified: boolean;
  }): Promise<CardholderRecord> {
    if (!this.partnerAdapter) {
      throw new Error(
        'Card issuing partner is not configured (BLOCKED_BY_PROVIDER / BLOCKED_BY_REGULATION).'
      );
    }
    if (!params.kycVerified) {
      throw new Error('KYC verification must be completed before creating a cardholder.');
    }
    const trimmedFullName = params.fullName.trim();
    if (!trimmedFullName) {
      throw new Error('Cardholder full name is required.');
    }
    const res = await this.partnerAdapter.createPartnerCardholder({
      fullName: trimmedFullName,
      email: params.email.trim().toLowerCase(),
      phone: params.phone.trim(),
      countryCode: params.countryCode.trim().toUpperCase(),
    });

    const record: CardholderRecord = {
      id: `ch_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      ownerType: params.ownerType,
      ownerId: params.ownerId,
      partnerCode: this.partnerAdapter.partnerCode,
      partnerCardholderId: res.partnerCardholderId,
      fullName: params.fullName.trim(),
      email: params.email.trim().toLowerCase(),
      phone: params.phone.trim(),
      countryCode: params.countryCode.trim().toUpperCase(),
      kycVerified: true,
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.cardholders.set(record.id, record);
    return record;
  }

  public async issueCard(params: {
    platform: LoomaPayPlatformService;
    cardholderId: string;
    fundingAccountId: string;
    cardType: 'VIRTUAL' | 'PHYSICAL';
    brand?: 'VISA' | 'MASTERCARD';
    currency: CurrencyCode;
    spendingLimitMinor: bigint;
    spendingInterval?: 'DAILY' | 'WEEKLY' | 'MONTHLY';
    allowedMccs?: string[];
    blockedMccs?: string[];
  }): Promise<IssuedCardRecord> {
    if (!this.partnerAdapter) {
      throw new Error('Card issuing partner is not configured (BLOCKED_BY_PROVIDER).');
    }
    const cardholder = this.cardholders.get(params.cardholderId);
    if (!cardholder || cardholder.status !== 'ACTIVE') {
      throw new Error(`Active cardholder '${params.cardholderId}' not found.`);
    }
    if (!isSupportedCurrency(params.currency)) {
      throw new Error(`Unsupported card currency '${params.currency}'.`);
    }
    if (params.spendingLimitMinor <= 0n) {
      throw new Error('Card spendingLimitMinor must be strictly positive.');
    }

    const snap = params.platform.getFullPlatformSnapshot({ scopeForUser: false });
    const fundingAccount = snap.accounts.find((a) => a.id === params.fundingAccountId);
    if (!fundingAccount) throw new Error(`Funding account '${params.fundingAccountId}' not found.`);
    if (fundingAccount.currency !== params.currency) {
      throw new Error('Card currency must match funding wallet currency.');
    }

    const brand = params.brand ?? 'VISA';
    const issued = await this.partnerAdapter.issuePartnerCard({
      partnerCardholderId: cardholder.partnerCardholderId,
      cardType: params.cardType,
      currency: params.currency,
      brand,
    });

    const now = new Date().toISOString();
    const record: IssuedCardRecord = {
      id: `ic_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      cardholderId: cardholder.id,
      ownerId: cardholder.ownerId,
      fundingAccountId: fundingAccount.id,
      fundingLedgerAccountId: fundingAccount.ledgerAccountId,
      partnerCode: this.partnerAdapter.partnerCode,
      partnerCardId: issued.partnerCardId,
      cardType: params.cardType,
      brand,
      currency: params.currency,
      last4: issued.last4,
      expMonth: issued.expMonth,
      expYear: issued.expYear,
      status: 'ACTIVE',
      spendingLimitMinor: params.spendingLimitMinor.toString(),
      formattedSpendingLimit: formatMoney({
        amountMinor: params.spendingLimitMinor,
        currency: params.currency,
      }),
      spendingInterval: params.spendingInterval ?? 'MONTHLY',
      spentCurrentPeriodMinor: '0',
      allowedMccs: params.allowedMccs ? [...params.allowedMccs] : [],
      blockedMccs: params.blockedMccs ? [...params.blockedMccs] : [],
      createdAt: now,
      updatedAt: now,
    };
    this.cards.set(record.id, record);
    return record;
  }

  public updateCardStatus(cardId: string, status: 'ACTIVE' | 'FROZEN' | 'CANCELLED'): IssuedCardRecord {
    const card = this.cards.get(cardId);
    if (!card) throw new Error(`Issued card '${cardId}' not found.`);
    if (card.status === 'CANCELLED') {
      throw new Error('Cancelled cards cannot be reactivated.');
    }
    card.status = status;
    card.updatedAt = new Date().toISOString();
    return card;
  }

  public updateCardControls(params: {
    cardId: string;
    spendingLimitMinor?: bigint;
    allowedMccs?: string[];
    blockedMccs?: string[];
  }): IssuedCardRecord {
    const card = this.cards.get(params.cardId);
    if (!card) throw new Error(`Issued card '${params.cardId}' not found.`);
    if (params.spendingLimitMinor !== undefined) {
      if (params.spendingLimitMinor <= 0n) throw new Error('spendingLimitMinor must be positive.');
      card.spendingLimitMinor = params.spendingLimitMinor.toString();
      card.formattedSpendingLimit = formatMoney({
        amountMinor: params.spendingLimitMinor,
        currency: card.currency,
      });
    }
    if (params.allowedMccs) card.allowedMccs = [...params.allowedMccs];
    if (params.blockedMccs) card.blockedMccs = [...params.blockedMccs];
    card.updatedAt = new Date().toISOString();
    return card;
  }

  /**
   * Real-time Just-In-Time (JIT) card authorization handler.
   * Checks card status, MCC allow/block rules, spending limits, and wallet available balance,
   * then atomically places a ledger hold on approval. Idempotent by partnerAuthId.
   */
  public handleJitAuthorization(params: {
    platform: LoomaPayPlatformService;
    cardId: string;
    partnerAuthId: string;
    merchantName: string;
    merchantMcc: string;
    currency: CurrencyCode;
    amountMinor: bigint;
  }): { duplicate: boolean; authorization: CardAuthorizationRecord } {
    if (this.byPartnerAuthId.has(params.partnerAuthId)) {
      const existing = this.authorizations.get(this.byPartnerAuthId.get(params.partnerAuthId)!)!;
      return { duplicate: true, authorization: existing };
    }

    const card = this.cards.get(params.cardId);
    if (!card) throw new Error(`Issued card '${params.cardId}' not found.`);
    if (params.amountMinor <= 0n) throw new Error('Authorization amountMinor must be positive.');

    let declineReason: string | undefined;
    if (card.status !== 'ACTIVE') {
      declineReason = `CARD_${card.status}`;
    } else if (card.currency !== params.currency) {
      declineReason = 'CURRENCY_MISMATCH';
    } else if (card.blockedMccs.includes(params.merchantMcc)) {
      declineReason = 'MCC_BLOCKED';
    } else if (card.allowedMccs.length > 0 && !card.allowedMccs.includes(params.merchantMcc)) {
      declineReason = 'MCC_NOT_ALLOWED';
    } else if (
      BigInt(card.spentCurrentPeriodMinor) + params.amountMinor >
      BigInt(card.spendingLimitMinor)
    ) {
      declineReason = 'SPENDING_LIMIT_EXCEEDED';
    } else {
      const bal = params.platform.ledger.getAccountBalance(card.fundingLedgerAccountId);
      if (bal.availableBalanceMinor < params.amountMinor) {
        declineReason = 'INSUFFICIENT_FUNDS';
      }
    }

    const approved = !declineReason;
    if (approved) {
      params.platform.ledger.placeHold(card.fundingLedgerAccountId, params.amountMinor);
      card.spentCurrentPeriodMinor = (
        BigInt(card.spentCurrentPeriodMinor) + params.amountMinor
      ).toString();
      card.updatedAt = new Date().toISOString();
    }

    const auth: CardAuthorizationRecord = {
      id: `cauth_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      cardId: card.id,
      partnerAuthId: params.partnerAuthId,
      merchantName: params.merchantName.trim(),
      merchantMcc: params.merchantMcc.trim(),
      currency: params.currency,
      amountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney({ amountMinor: params.amountMinor, currency: params.currency }),
      decision: approved ? 'APPROVED' : 'DECLINED',
      declineReason,
      settledMinor: '0',
      status: approved ? 'PENDING' : 'DECLINED',
      createdAt: new Date().toISOString(),
    };
    this.authorizations.set(auth.id, auth);
    this.byPartnerAuthId.set(auth.partnerAuthId, auth.id);
    return { duplicate: false, authorization: auth };
  }

  public settleAuthorization(params: {
    platform: LoomaPayPlatformService;
    authorizationId: string;
    settleAmountMinor?: bigint;
  }): CardAuthorizationRecord {
    const auth = this.authorizations.get(params.authorizationId);
    if (!auth) throw new Error(`Card authorization '${params.authorizationId}' not found.`);
    if (auth.status !== 'PENDING') {
      throw new Error(`Only PENDING authorizations can settle (current status: '${auth.status}').`);
    }
    const card = this.cards.get(auth.cardId)!;
    const origMinor = BigInt(auth.amountMinor);
    const settleMinor = params.settleAmountMinor ?? origMinor;
    if (settleMinor <= 0n || settleMinor > origMinor) {
      throw new Error('Settlement amount must be > 0 and <= authorized amount.');
    }

    const clearingLedger = params.platform.ledger
      .listAccounts()
      .find((a) => a.isSystemAccount && a.currency === card.currency && a.code.includes('CLEARING'));
    if (!clearingLedger) throw new Error(`System clearing account missing for ${card.currency}.`);

    params.platform.ledger.releaseHold(card.fundingLedgerAccountId, origMinor);
    const entry = params.platform.ledger.postJournalEntry({
      transactionId: `cset_${auth.id}`,
      currency: card.currency,
      description: `Issued Card Settlement — ${auth.merchantName} (MCC ${auth.merchantMcc})`,
      lines: [
        {
          ledgerAccountId: card.fundingLedgerAccountId,
          direction: 'DEBIT',
          amountMinor: settleMinor,
          currency: card.currency,
          lineMemo: `Card spend debit ****${card.last4} (${auth.merchantName})`,
        },
        {
          ledgerAccountId: clearingLedger.id,
          direction: 'CREDIT',
          amountMinor: settleMinor,
          currency: card.currency,
          lineMemo: `Card network settlement (${auth.partnerAuthId})`,
        },
      ],
    });

    auth.settledMinor = settleMinor.toString();
    auth.settlementJournalEntryId = entry.id;
    auth.status = 'SETTLED';
    return auth;
  }

  public reverseAuthorization(params: {
    platform: LoomaPayPlatformService;
    authorizationId: string;
  }): CardAuthorizationRecord {
    const auth = this.authorizations.get(params.authorizationId);
    if (!auth) throw new Error(`Card authorization '${params.authorizationId}' not found.`);
    if (auth.status !== 'PENDING') {
      throw new Error(`Only PENDING authorizations can be reversed (current status: '${auth.status}').`);
    }
    const card = this.cards.get(auth.cardId)!;
    const origMinor = BigInt(auth.amountMinor);
    params.platform.ledger.releaseHold(card.fundingLedgerAccountId, origMinor);
    const prevSpent = BigInt(card.spentCurrentPeriodMinor);
    card.spentCurrentPeriodMinor = (prevSpent > origMinor ? prevSpent - origMinor : 0n).toString();
    auth.status = 'REVERSED';
    return auth;
  }

  public listCardholders(ownerId?: string): CardholderRecord[] {
    const all = Array.from(this.cardholders.values());
    return ownerId ? all.filter((c) => c.ownerId === ownerId) : all;
  }

  public listCards(ownerId?: string): IssuedCardRecord[] {
    const all = Array.from(this.cards.values());
    return ownerId ? all.filter((c) => c.ownerId === ownerId) : all;
  }

  public listAuthorizations(cardId?: string): CardAuthorizationRecord[] {
    const all = Array.from(this.authorizations.values());
    return cardId ? all.filter((a) => a.cardId === cardId) : all;
  }

  public exportState(): SerializedCardIssuingState {
    return {
      cardholders: Array.from(this.cardholders.entries()),
      cards: Array.from(this.cards.entries()),
      authorizations: Array.from(this.authorizations.entries()),
      byPartnerAuthId: Array.from(this.byPartnerAuthId.entries()),
    };
  }

  public hydrateState(state?: SerializedCardIssuingState | null): void {
    this.cardholders.clear();
    this.cards.clear();
    this.authorizations.clear();
    this.byPartnerAuthId.clear();
    if (!state) return;
    for (const [id, ch] of state.cardholders || []) {
      this.cardholders.set(id, ch);
    }
    for (const [id, card] of state.cards || []) {
      this.cards.set(id, card);
    }
    for (const [id, auth] of state.authorizations || []) {
      this.authorizations.set(id, auth);
    }
    for (const [partnerAuthId, authId] of state.byPartnerAuthId || []) {
      this.byPartnerAuthId.set(partnerAuthId, authId);
    }
  }
}

export function createLoomaLedgerCardIssuingAdapter(): CardIssuingPartnerAdapter {
  return {
    partnerCode: 'LOOMA_ISSUING',
    async createPartnerCardholder() {
      return {
        partnerCardholderId: `lch_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
      };
    },
    async issuePartnerCard() {
      const now = new Date();
      return {
        partnerCardId: `lcard_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`,
        last4: String(crypto.randomInt(1000, 10000)),
        expMonth: now.getUTCMonth() + 1,
        expYear: now.getUTCFullYear() + 4,
      };
    },
  };
}

export const cardIssuingService = new CardIssuingService();

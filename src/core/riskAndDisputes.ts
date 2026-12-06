// LOOMA PAY — Risk/AML Velocity Engine, Pluggable KYC/Sanctions Screening & Disputes/Chargebacks (Programme 10)
// Enforces immediate ledger hold ring-fencing on disputed funds and exact double-entry resolution on WON/LOST.

import crypto from 'crypto';
import { formatMoney, type CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';

export interface ComplianceScreeningResult {
  providerName: string;
  subjectId: string;
  sanctionsMatch: boolean;
  pepMatch: boolean;
  adverseMediaMatch: boolean;
  riskTier: 'LOW' | 'MEDIUM' | 'HIGH';
  checkedAt: string;
  evidenceRef: string;
}

export interface ComplianceScreeningProvider {
  readonly providerName: string;
  screenSubject(params: {
    subjectId: string;
    fullName: string;
    countryCode: string;
    dateOfBirth?: string;
    businessRegistrationNumber?: string;
  }): Promise<ComplianceScreeningResult>;
}

export interface AmlRuleRecord {
  id: string;
  code: string;
  name: string;
  ruleType: 'SINGLE_TX_THRESHOLD' | 'VELOCITY_COUNT' | 'VELOCITY_VOLUME';
  currency?: CurrencyCode;
  thresholdMinor?: string;
  windowSeconds?: number;
  maxCount?: number;
  action: 'FLAG' | 'BLOCK';
  enabled: boolean;
}

export interface RiskEvaluationResult {
  decision: 'ALLOW' | 'FLAG' | 'BLOCK';
  riskScore: number;
  matchedRules: Array<{ code: string; name: string; action: 'FLAG' | 'BLOCK'; detail: string }>;
}

export type DisputeStatus = 'NEEDS_RESPONSE' | 'UNDER_REVIEW' | 'WON' | 'LOST';

export interface DisputeEvidenceRecord {
  submittedAt: string;
  submittedBy: string;
  customerCommunication?: string;
  receiptReference?: string;
  deliveryProof?: string;
  serviceDescription?: string;
  notes?: string;
}

export interface DisputeRecord {
  id: string;
  businessId: string;
  paymentIntentId: string;
  merchantAccountId: string;
  merchantLedgerAccountId: string;
  providerDisputeId?: string;
  currency: CurrencyCode;
  amountMinor: string;
  formattedAmount: string;
  chargebackFeeMinor: string;
  reason: string;
  status: DisputeStatus;
  evidenceDueBy: string;
  evidence?: DisputeEvidenceRecord;
  resolutionJournalEntryId?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export class RiskComplianceDisputesService {
  private screeningProvider: ComplianceScreeningProvider | null = null;
  private rules = new Map<string, AmlRuleRecord>();
  private txHistoryBySubject = new Map<string, Array<{ atMs: number; amountMinor: bigint; currency: CurrencyCode }>>();
  private disputes = new Map<string, DisputeRecord>();

  constructor() {
    this.seedDefaultRules();
  }

  private seedDefaultRules(): void {
    const defaults: AmlRuleRecord[] = [
      {
        id: 'aml_high_val_ghs',
        code: 'AML_HIGH_VALUE_TX',
        name: 'High-Value Single Transaction Monitoring',
        ruleType: 'SINGLE_TX_THRESHOLD',
        thresholdMinor: '10000000', // 100,000.00 major units
        action: 'FLAG',
        enabled: true,
      },
      {
        id: 'aml_vel_count_5m',
        code: 'AML_VELOCITY_BURST',
        name: 'Rapid Transaction Velocity Burst (10 tx / 5 min)',
        ruleType: 'VELOCITY_COUNT',
        windowSeconds: 300,
        maxCount: 10,
        action: 'BLOCK',
        enabled: true,
      },
      {
        id: 'aml_vel_vol_24h',
        code: 'AML_24H_VOLUME_SPIKE',
        name: '24-Hour Cumulative Volume Limit',
        ruleType: 'VELOCITY_VOLUME',
        windowSeconds: 86400,
        thresholdMinor: '50000000', // 500,000.00 major units
        action: 'FLAG',
        enabled: true,
      },
    ];
    for (const r of defaults) {
      this.rules.set(r.id, r);
    }
  }

  public setScreeningProvider(provider: ComplianceScreeningProvider | null): void {
    this.screeningProvider = provider;
  }

  public getScreeningProviderStatus() {
    return this.screeningProvider
      ? { configured: true, providerName: this.screeningProvider.providerName, status: 'CONFIGURED' as const }
      : { configured: false, providerName: null, status: 'BLOCKED_BY_PROVIDER' as const };
  }

  public async runExternalComplianceScreen(params: {
    subjectId: string;
    fullName: string;
    countryCode: string;
    dateOfBirth?: string;
    businessRegistrationNumber?: string;
  }): Promise<ComplianceScreeningResult> {
    if (!this.screeningProvider) {
      throw new Error(
        'External KYC/KYB & Sanctions screening provider is not configured (BLOCKED_BY_PROVIDER).'
      );
    }
    return this.screeningProvider.screenSubject(params);
  }

  public listAmlRules(): AmlRuleRecord[] {
    return Array.from(this.rules.values());
  }

  public upsertAmlRule(rule: Omit<AmlRuleRecord, 'id'> & { id?: string }): AmlRuleRecord {
    const id = rule.id || `aml_${crypto.randomBytes(6).toString('hex')}`;
    const saved: AmlRuleRecord = { ...rule, id };
    this.rules.set(id, saved);
    return saved;
  }

  public evaluateTransactionRisk(params: {
    subjectId: string;
    amountMinor: bigint;
    currency: CurrencyCode;
    nowMs?: number;
    recordEvent?: boolean;
  }): RiskEvaluationResult {
    const nowMs = params.nowMs ?? Date.now();
    const history = this.txHistoryBySubject.get(params.subjectId) || [];
    const matchedRules: RiskEvaluationResult['matchedRules'] = [];
    let riskScore = 5;

    for (const rule of this.rules.values()) {
      if (!rule.enabled) continue;
      if (rule.currency && rule.currency !== params.currency) continue;

      if (rule.ruleType === 'SINGLE_TX_THRESHOLD' && rule.thresholdMinor) {
        const threshold = BigInt(rule.thresholdMinor);
        if (params.amountMinor >= threshold) {
          riskScore += rule.action === 'BLOCK' ? 70 : 40;
          matchedRules.push({
            code: rule.code,
            name: rule.name,
            action: rule.action,
            detail: `Amount ${params.amountMinor.toString()} >= threshold ${threshold.toString()}`,
          });
        }
      } else if (rule.ruleType === 'VELOCITY_COUNT' && rule.windowSeconds && rule.maxCount) {
        const cutoff = nowMs - rule.windowSeconds * 1000;
        const recentCount = history.filter((h) => h.atMs >= cutoff).length + 1;
        if (recentCount > rule.maxCount) {
          riskScore += rule.action === 'BLOCK' ? 80 : 35;
          matchedRules.push({
            code: rule.code,
            name: rule.name,
            action: rule.action,
            detail: `${recentCount} transactions in ${rule.windowSeconds}s exceeds max ${rule.maxCount}`,
          });
        }
      } else if (rule.ruleType === 'VELOCITY_VOLUME' && rule.windowSeconds && rule.thresholdMinor) {
        const cutoff = nowMs - rule.windowSeconds * 1000;
        const threshold = BigInt(rule.thresholdMinor);
        const recentSum =
          history
            .filter((h) => h.atMs >= cutoff && h.currency === params.currency)
            .reduce((s, h) => s + h.amountMinor, 0n) + params.amountMinor;
        if (recentSum >= threshold) {
          riskScore += rule.action === 'BLOCK' ? 75 : 40;
          matchedRules.push({
            code: rule.code,
            name: rule.name,
            action: rule.action,
            detail: `Cumulative ${params.currency} volume ${recentSum.toString()} >= ${threshold.toString()}`,
          });
        }
      }
    }

    if (params.recordEvent !== false) {
      history.push({ atMs: nowMs, amountMinor: params.amountMinor, currency: params.currency });
      // Trim events older than 24h to keep memory bounded
      const dayCutoff = nowMs - 86400 * 1000;
      this.txHistoryBySubject.set(
        params.subjectId,
        history.filter((h) => h.atMs >= dayCutoff)
      );
    }

    const hasBlock = matchedRules.some((m) => m.action === 'BLOCK');
    const hasFlag = matchedRules.some((m) => m.action === 'FLAG');
    return {
      decision: hasBlock ? 'BLOCK' : hasFlag ? 'FLAG' : 'ALLOW',
      riskScore: Math.min(100, riskScore),
      matchedRules,
    };
  }

  /**
   * Opens a payment dispute/chargeback and immediately places a ledger hold (`heldMinor`)
   * on the merchant settlement account so disputed funds cannot be paid out.
   */
  public openDispute(params: {
    platform: LoomaPayPlatformService;
    paymentIntentId: string;
    reason: string;
    amountMinor?: bigint;
    chargebackFeeMinor?: bigint;
    providerDisputeId?: string;
    evidenceDueDays?: number;
  }): DisputeRecord {
    const intent = params.platform.getPaymentIntentById(params.paymentIntentId);
    if (!intent) throw new Error(`Payment intent '${params.paymentIntentId}' not found.`);
    if (intent.status !== 'SUCCEEDED') {
      throw new Error(`Dispute can only be opened on a SUCCEEDED payment (status: '${intent.status}').`);
    }

    const snap = params.platform.getFullPlatformSnapshot({ scopeForUser: false });
    const merchantAccount = snap.accounts.find((a) => a.id === intent.merchantAccountId);
    if (!merchantAccount) throw new Error('Merchant settlement account not found for dispute.');

    const intentMinor = BigInt(intent.capturedMinor || intent.amountMinor || '0');
    const amountMinor = params.amountMinor ?? intentMinor;
    if (amountMinor <= 0n || amountMinor > intentMinor) {
      throw new Error('Dispute amount must be > 0 and <= settled payment amount.');
    }

    // Ring-fence disputed amount immediately in the double-entry ledger
    params.platform.ledger.placeHold(merchantAccount.ledgerAccountId, amountMinor);

    const now = Date.now();
    const dueDays = params.evidenceDueDays ?? 7;
    const record: DisputeRecord = {
      id: `dsp_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      businessId: intent.merchantBusinessId,
      paymentIntentId: intent.id,
      merchantAccountId: merchantAccount.id,
      merchantLedgerAccountId: merchantAccount.ledgerAccountId,
      providerDisputeId: params.providerDisputeId,
      currency: intent.currency,
      amountMinor: amountMinor.toString(),
      formattedAmount: formatMoney({ amountMinor, currency: intent.currency }),
      chargebackFeeMinor: (params.chargebackFeeMinor ?? 0n).toString(),
      reason: params.reason.trim() || 'FRAUDULENT',
      status: 'NEEDS_RESPONSE',
      evidenceDueBy: new Date(now + dueDays * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    };
    this.disputes.set(record.id, record);
    return record;
  }

  public submitEvidence(params: {
    disputeId: string;
    submittedBy: string;
    customerCommunication?: string;
    receiptReference?: string;
    deliveryProof?: string;
    serviceDescription?: string;
    notes?: string;
  }): DisputeRecord {
    const dispute = this.disputes.get(params.disputeId);
    if (!dispute) throw new Error(`Dispute '${params.disputeId}' not found.`);
    if (dispute.status !== 'NEEDS_RESPONSE' && dispute.status !== 'UNDER_REVIEW') {
      throw new Error(`Cannot submit evidence for resolved dispute '${dispute.id}' (${dispute.status}).`);
    }
    const now = new Date().toISOString();
    dispute.evidence = {
      submittedAt: now,
      submittedBy: params.submittedBy,
      customerCommunication: params.customerCommunication,
      receiptReference: params.receiptReference,
      deliveryProof: params.deliveryProof,
      serviceDescription: params.serviceDescription,
      notes: params.notes,
    };
    dispute.status = 'UNDER_REVIEW';
    dispute.updatedAt = now;
    return dispute;
  }

  public resolveDispute(params: {
    platform: LoomaPayPlatformService;
    disputeId: string;
    outcome: 'WON' | 'LOST';
  }): DisputeRecord {
    const dispute = this.disputes.get(params.disputeId);
    if (!dispute) throw new Error(`Dispute '${params.disputeId}' not found.`);
    if (dispute.status === 'WON' || dispute.status === 'LOST') {
      throw new Error(`Dispute '${dispute.id}' is already resolved (${dispute.status}).`);
    }

    const amountMinor = BigInt(dispute.amountMinor);
    const feeMinor = BigInt(dispute.chargebackFeeMinor);

    // Release ring-fenced hold in both outcomes
    params.platform.ledger.releaseHold(dispute.merchantLedgerAccountId, amountMinor);

    if (params.outcome === 'LOST') {
      const clearingLedger = params.platform.ledger
        .listAccounts()
        .find((a) => a.isSystemAccount && a.currency === dispute.currency && a.code.includes('CLEARING'));
      const feeLedger = params.platform.ledger
        .listAccounts()
        .find((a) => a.isSystemAccount && a.currency === dispute.currency && a.code.includes('FEE'));
      if (!clearingLedger) {
        throw new Error(`System clearing account missing for ${dispute.currency}.`);
      }

      const lines: Array<{
        ledgerAccountId: string;
        direction: 'DEBIT' | 'CREDIT';
        amountMinor: bigint;
        currency: CurrencyCode;
        lineMemo: string;
      }> = [
        {
          ledgerAccountId: dispute.merchantLedgerAccountId,
          direction: 'DEBIT',
          amountMinor: amountMinor + feeMinor,
          currency: dispute.currency,
          lineMemo: `Lost chargeback debit (${dispute.id})`,
        },
        {
          ledgerAccountId: clearingLedger.id,
          direction: 'CREDIT',
          amountMinor,
          currency: dispute.currency,
          lineMemo: `Chargeback settlement to acquirer/network (${dispute.id})`,
        },
      ];
      if (feeMinor > 0n && feeLedger) {
        lines.push({
          ledgerAccountId: feeLedger.id,
          direction: 'CREDIT',
          amountMinor: feeMinor,
          currency: dispute.currency,
          lineMemo: `Chargeback processing fee (${dispute.id})`,
        });
      }

      const entry = params.platform.ledger.postJournalEntry({
        transactionId: `chbk_${dispute.id}`,
        currency: dispute.currency,
        description: `Chargeback LOST resolution for dispute ${dispute.id} (${dispute.reason})`,
        lines,
      });
      dispute.resolutionJournalEntryId = entry.id;
    }

    const now = new Date().toISOString();
    dispute.status = params.outcome;
    dispute.resolvedAt = now;
    dispute.updatedAt = now;
    return dispute;
  }

  public listDisputes(businessId?: string): DisputeRecord[] {
    const all = Array.from(this.disputes.values());
    return businessId ? all.filter((d) => d.businessId === businessId) : all;
  }
}

export const riskComplianceDisputesService = new RiskComplianceDisputesService();

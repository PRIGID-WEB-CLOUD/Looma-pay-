// LOOMA PAY — Beneficiaries Registry (Mobile Money, Bank Accounts, International Wire, Looma Wallets)

import crypto from 'crypto';
import { isTransferCurrencySupported } from './currencies';

export type BeneficiaryRail = 'MOBILE_MONEY' | 'BANK_TRANSFER' | 'LOOMA_WALLET' | 'WIRE_SWIFT';

export interface BeneficiaryRecord {
  id: string;
  ownerType: 'PERSONAL' | 'BUSINESS';
  ownerId: string;
  name: string;
  rail: BeneficiaryRail;
  currency: string;
  countryCode: string;
  providerId?: string;
  destinationIdentifier: string;
  bankCode?: string;
  verified: boolean;
  verifiedAt?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export class BeneficiaryService {
  private beneficiaries = new Map<string, BeneficiaryRecord>();

  public create(params: {
    ownerType: 'PERSONAL' | 'BUSINESS';
    ownerId: string;
    name: string;
    rail: BeneficiaryRail;
    currency: string;
    countryCode: string;
    providerId?: string;
    destinationIdentifier: string;
    bankCode?: string;
    metadata?: Record<string, unknown>;
  }): BeneficiaryRecord {
    const currency = params.currency.trim().toUpperCase();
    const countryCode = params.countryCode.trim().toUpperCase();
    if (!isTransferCurrencySupported(currency)) {
      throw new Error(`Transfer currency '${currency}' is not supported.`);
    }
    if (!/^[A-Z]{2}$/.test(countryCode)) {
      throw new Error('Beneficiary countryCode must be a valid 2-letter ISO code.');
    }
    if (!params.name.trim() || !params.destinationIdentifier.trim()) {
      throw new Error('Beneficiary name and destinationIdentifier are required.');
    }

    const now = new Date().toISOString();
    const rec: BeneficiaryRecord = {
      id: `ben_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      ownerType: params.ownerType,
      ownerId: params.ownerId,
      name: params.name.trim(),
      rail: params.rail,
      currency,
      countryCode,
      providerId: params.providerId?.trim() || undefined,
      destinationIdentifier: params.destinationIdentifier.trim(),
      bankCode: params.bankCode?.trim() || undefined,
      verified: false,
      metadata: params.metadata,
      createdAt: now,
      updatedAt: now,
    };
    this.beneficiaries.set(rec.id, rec);
    return rec;
  }

  public list(ownerId?: string): BeneficiaryRecord[] {
    const all = Array.from(this.beneficiaries.values());
    return ownerId ? all.filter((b) => b.ownerId === ownerId) : all;
  }

  public get(id: string): BeneficiaryRecord | undefined {
    return this.beneficiaries.get(id);
  }

  public verify(id: string, ownerId?: string): BeneficiaryRecord {
    const rec = this.beneficiaries.get(id);
    if (!rec) throw new Error(`Beneficiary '${id}' not found.`);
    if (ownerId && rec.ownerId !== ownerId) throw new Error('Unauthorized beneficiary access.');
    rec.verified = true;
    rec.verifiedAt = new Date().toISOString();
    rec.updatedAt = rec.verifiedAt;
    return rec;
  }

  public delete(id: string, ownerId?: string): boolean {
    const rec = this.beneficiaries.get(id);
    if (!rec) return false;
    if (ownerId && rec.ownerId !== ownerId) throw new Error('Unauthorized beneficiary delete.');
    return this.beneficiaries.delete(id);
  }
}

export const beneficiaryService = new BeneficiaryService();

import {
  getBankProvider,
  getBankProviders,
  getMobileMoneyProviders,
  resolveMobileMoneyByPhone,
} from './directoryService.ts';
import type { ConnectorRegistry } from '../../packages/looma-pay-connect/packages/js-sdk/src/connector.js';

export interface ConnectorExecutionReceipt {
  executed: boolean;
  providerId: string | null;
  providerTransactionId?: string | null;
  status?: string;
  rawStatus?: string;
  checkoutUrl?: string | null;
}

const CHECKOUT_RAIL_TO_PROVIDER_ID: Record<string, string> = {
  MTN_MOMO_GH: 'gh-mtn-momo',
  TELECEL_CASH_GH: 'gh-telecel-cash',
  AT_MONEY_GH: 'gh-at-money',
  MPESA_KE: 'ke-mpesa',
  ORANGE_MONEY_CI: 'ci-orange-money',
  WAVE_SN: 'sn-wave',
};

function extractPhoneCandidate(raw: string): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const match = /(\+?[0-9][0-9\s\-()]{6,18}[0-9])/.exec(raw.trim());
  if (!match) return null;
  return match[1].replace(/[\s\-()]/g, '');
}

function extractBankAccountCandidate(raw: string): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  const trimmed = raw.trim();
  const accMatch = /Acc:\s*([A-Za-z0-9\-]+)/i.exec(trimmed);
  if (accMatch) {
    return accMatch[1].trim();
  }
  const firstSegment = trimmed.split('·')[0].trim();
  return firstSegment.replace(/[^A-Za-z0-9]/g, '');
}

export function resolveProviderIdForCheckout(input: {
  paymentMethod?: string | null;
  payerIdentifier?: string | null;
  explicitProviderId?: string | null;
}): string | null {
  if (typeof input.explicitProviderId === 'string' && input.explicitProviderId.trim()) {
    return input.explicitProviderId.trim().toLowerCase();
  }

  const method = typeof input.paymentMethod === 'string' ? input.paymentMethod.trim().toUpperCase() : '';
  if (method === 'CARD_3DS' || method === 'LOOMA_WALLET') {
    return null;
  }

  // First try resolving from phone number if payerIdentifier is an E.164 phone number
  if (typeof input.payerIdentifier === 'string' && input.payerIdentifier.trim()) {
    const phone = extractPhoneCandidate(input.payerIdentifier);
    if (phone && phone.startsWith('+')) {
      try {
        const resolved = resolveMobileMoneyByPhone(phone);
        if (resolved.matches.length > 0) {
          return resolved.matches[0].id;
        }
      } catch {
        // Fall back to rail mapping below
      }
    }
  }

  if (CHECKOUT_RAIL_TO_PROVIDER_ID[method]) {
    return CHECKOUT_RAIL_TO_PROVIDER_ID[method];
  }

  return null;
}

export function resolveProviderIdForTransferOrPayout(input: {
  channelOrType: string;
  recipientIdentifier?: string | null;
  recipientLabel?: string | null;
  destinationProvider?: string | null;
  explicitProviderId?: string | null;
}): string | null {
  if (typeof input.explicitProviderId === 'string' && input.explicitProviderId.trim()) {
    const rawId = input.explicitProviderId.trim().toLowerCase();
    const bankMatch = getBankProvider(rawId);
    if (bankMatch) return bankMatch.id;
    return rawId;
  }

  const kind = String(input.channelOrType || '').toUpperCase();
  const rawIdentifier = typeof input.recipientIdentifier === 'string' ? input.recipientIdentifier.trim() : '';
  const rawLabel = typeof input.recipientLabel === 'string' ? input.recipientLabel.trim() : '';
  const rawDestProvider = typeof input.destinationProvider === 'string' ? input.destinationProvider.trim() : '';

  if (kind === 'MOBILE_MONEY') {
    const phone = extractPhoneCandidate(rawIdentifier);
    if (phone) {
      try {
        const resolved = resolveMobileMoneyByPhone(phone);
        if (resolved.matches.length > 0) {
          return resolved.matches[0].id;
        }
      } catch {
        // Continue to provider name matching
      }
    }

    const searchContext = `${rawDestProvider} ${rawLabel} ${rawIdentifier}`.toLowerCase();
    const allMomo = getMobileMoneyProviders();
    const byName = allMomo.find(
      (p) =>
        searchContext.includes(p.id.toLowerCase()) ||
        (searchContext.includes(p.name.toLowerCase()) &&
          searchContext.includes(p.country_name.toLowerCase()))
    );
    if (byName) return byName.id;
    return null;
  }

  if (kind === 'BANK_TRANSFER' || kind === 'BANK_ACCOUNT') {
    const allBanks = getBankProviders();

    // Check if an explicit bank code/SWIFT is present in the formatted identifier or provider string
    const codeMatch = /Code\/SWIFT:\s*([A-Za-z0-9]+)/i.exec(rawIdentifier);
    const extractedCode = codeMatch ? codeMatch[1].trim().toLowerCase() : null;

    // Extract bank name from "Absa Bank Ghana · 030100 · Ghana" or "Kwame Mensah (Absa Bank Ghana)"
    const parenMatch = /\(([^)]+)\)/.exec(rawLabel);
    const candidateBankName = rawDestProvider
      ? rawDestProvider.split('·')[0].trim().toLowerCase()
      : parenMatch
        ? parenMatch[1].trim().toLowerCase()
        : '';

    if (candidateBankName) {
      const candidateBankSlug = candidateBankName
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const exactBank =
        allBanks.find(
          (b) =>
            b.name.toLowerCase() === candidateBankName ||
            b.short_name.toLowerCase() === candidateBankName ||
            b.slug.toLowerCase() === candidateBankName ||
            b.slug.toLowerCase() === candidateBankSlug ||
            b.id.toLowerCase() === candidateBankName ||
            b.id.toLowerCase() === candidateBankSlug
        ) ||
        allBanks.find(
          (b) =>
            b.name.toLowerCase().startsWith(candidateBankName) ||
            b.slug.toLowerCase().startsWith(candidateBankSlug)
        );
      if (exactBank) return exactBank.id;
    }

    if (extractedCode) {
      const byCode = allBanks.find(
        (b) =>
          b.code.toLowerCase() === extractedCode &&
          (!rawIdentifier ||
            rawIdentifier.toLowerCase().includes(b.country_name.toLowerCase()) ||
            rawDestProvider.toLowerCase().includes(b.country_name.toLowerCase()))
      );
      if (byCode) return byCode.id;
    }

    return null;
  }

  return null;
}

export async function executeConfiguredCheckoutCollect(params: {
  registry: ConnectorRegistry;
  providerId: string | null;
  amountNumber: number;
  currency: string;
  payerIdentifier: string;
  referenceId: string;
  description?: string;
  callbackUrl?: string;
  successUrl?: string;
  errorUrl?: string;
}): Promise<ConnectorExecutionReceipt> {
  const { registry, providerId } = params;
  if (!providerId || !registry.has(providerId)) {
    return { executed: false, providerId: providerId ?? null };
  }

  const connector = registry.get(providerId);
  if (!connector) {
    return { executed: false, providerId };
  }

  const isBank = /^[a-z]{2}-bank-/.test(providerId);
  const cleanPayer = isBank
    ? extractBankAccountCandidate(params.payerIdentifier)
    : extractPhoneCandidate(params.payerIdentifier) || params.payerIdentifier.trim();

  const collectResult = await connector.collect({
    amount: params.amountNumber,
    currency: params.currency,
    payerPhoneNumber: cleanPayer,
    ...(isBank ? { payerAccountNumber: cleanPayer } : {}),
    referenceId: params.referenceId,
    description: params.description || `Checkout ${params.referenceId}`,
    callbackUrl: params.callbackUrl,
    successUrl: params.successUrl,
    errorUrl: params.errorUrl,
  } as any);

  if (collectResult.status === 'failed' || collectResult.status === 'cancelled') {
    throw new Error(
      `Provider '${providerId}' rejected checkout collection (status: ${collectResult.rawStatus || collectResult.status}).`
    );
  }

  return {
    executed: true,
    providerId,
    providerTransactionId: collectResult.providerTransactionId,
    status: collectResult.status,
    rawStatus: collectResult.rawStatus,
    checkoutUrl: collectResult.checkoutUrl ?? null,
  };
}

export async function executeConfiguredDisbursement(params: {
  registry: ConnectorRegistry;
  providerId: string | null;
  amountNumber: number;
  currency: string;
  recipientIdentifier: string;
  recipientName?: string;
  referenceId: string;
  reason?: string;
}): Promise<ConnectorExecutionReceipt> {
  const { registry, providerId } = params;
  if (!providerId || !registry.has(providerId)) {
    return { executed: false, providerId: providerId ?? null };
  }

  const connector = registry.get(providerId);
  if (!connector) {
    return { executed: false, providerId };
  }

  const isBank = /^[a-z]{2}-bank-/.test(providerId);
  const cleanRecipient = isBank
    ? extractBankAccountCandidate(params.recipientIdentifier)
    : extractPhoneCandidate(params.recipientIdentifier) || params.recipientIdentifier.trim();

  const disburseResult = await connector.disburse({
    amount: params.amountNumber,
    currency: params.currency,
    recipientPhoneNumber: cleanRecipient,
    ...(isBank
      ? {
          recipientAccountNumber: cleanRecipient,
          recipientName: params.recipientName,
        }
      : {}),
    referenceId: params.referenceId,
    reason: params.reason || `Disbursement ${params.referenceId}`,
  } as any);

  if (disburseResult.status === 'failed' || disburseResult.status === 'cancelled') {
    throw new Error(
      `Provider '${providerId}' rejected disbursement (status: ${disburseResult.rawStatus || disburseResult.status}).`
    );
  }

  return {
    executed: true,
    providerId,
    providerTransactionId: disburseResult.providerTransactionId,
    status: disburseResult.status,
    rawStatus: disburseResult.rawStatus,
  };
}

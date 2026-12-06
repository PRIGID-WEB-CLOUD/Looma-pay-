export type CardNetwork = 'VISA' | 'MASTERCARD';
export type CardFormType = 'VIRTUAL' | 'PHYSICAL';
export type CardSpendInterval = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type IssuedCardStatus = 'ACTIVE' | 'FROZEN' | 'CANCELLED';

export interface PreviewCardholderInfo {
  id: string;
  fullName: string;
  email?: string;
}

export interface PreviewWalletInfo {
  id: string;
  currency: string;
  balance?: {
    formattedAvailable?: string;
  };
}

export interface PreviewIssuedCardInput {
  id: string;
  cardholderId: string;
  fundingAccountId: string;
  cardType: CardFormType;
  brand: CardNetwork;
  currency: string;
  last4: string;
  expMonth: number;
  expYear: number;
  status: IssuedCardStatus;
  formattedSpendingLimit: string;
  spendingInterval: CardSpendInterval;
}

export interface DraftCardPreviewInput {
  cardholderId: string;
  fundingWalletId: string;
  cardType: CardFormType;
  brand: CardNetwork;
  limitMajor: string;
  spendingInterval: CardSpendInterval;
  fallbackCardholderName?: string;
}

export interface CardPreviewModel {
  mode: 'DRAFT' | 'ISSUED';
  cardId: string | null;
  cardholderName: string;
  brand: CardNetwork;
  cardType: CardFormType;
  currency: string;
  maskedPan: string;
  last4: string | null;
  expiry: string;
  status: 'DRAFT' | IssuedCardStatus;
  spendingLimitDisplay: string;
  spendingInterval: CardSpendInterval;
  walletLabel: string | null;
  walletAvailableDisplay: string | null;
}

function formatWalletLabel(wallet: PreviewWalletInfo | undefined): string | null {
  if (!wallet) return null;
  const available = wallet.balance?.formattedAvailable?.trim();
  return available ? `${wallet.currency} Wallet (${available})` : `${wallet.currency} Wallet`;
}

function resolveWalletAvailableDisplay(wallet: PreviewWalletInfo | undefined): string | null {
  const available = wallet?.balance?.formattedAvailable?.trim();
  return available || null;
}

function resolveCardholderName(
  cardholderId: string,
  cardholders: readonly PreviewCardholderInfo[],
  fallbackName?: string
): string {
  const match = cardholders.find((ch) => ch.id === cardholderId);
  if (match) {
    const cleanName = match.fullName.trim();
    if (cleanName) return cleanName;
    const cleanEmail = match.email?.trim();
    if (cleanEmail) return cleanEmail;
  }
  const cleanFallback = fallbackName?.trim();
  return cleanFallback || 'Cardholder Name';
}

function formatDraftLimit(rawLimit: string, currency: string): string {
  const cleaned = rawLimit.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return 'No limit set';
  }
  const numeric = Number(cleaned);
  if (!Number.isFinite(numeric) || numeric <= 0) {
    return 'No limit set';
  }
  return `${currency} ${numeric.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCardExpiry(expMonth: number, expYear: number): string {
  const month = Math.min(12, Math.max(1, Math.trunc(expMonth)));
  const yearTwoDigits = String(Math.trunc(expYear)).slice(-2).padStart(2, '0');
  return `${String(month).padStart(2, '0')}/${yearTwoDigits}`;
}

export function sanitizeLast4(rawLast4: string): string {
  const digitsOnly = rawLast4.replace(/\D/g, '');
  if (digitsOnly.length >= 4) {
    return digitsOnly.slice(-4);
  }
  return digitsOnly.padStart(4, '•');
}

export function buildCardPreviewModel(params: {
  issuedCard?: PreviewIssuedCardInput | null;
  draft: DraftCardPreviewInput;
  cardholders: readonly PreviewCardholderInfo[];
  wallets: readonly PreviewWalletInfo[];
}): CardPreviewModel {
  const { issuedCard, draft, cardholders, wallets } = params;

  if (issuedCard) {
    const safeLast4 = sanitizeLast4(issuedCard.last4);
    const wallet = wallets.find((w) => w.id === issuedCard.fundingAccountId);
    return {
      mode: 'ISSUED',
      cardId: issuedCard.id,
      cardholderName: resolveCardholderName(issuedCard.cardholderId, cardholders, 'Cardholder'),
      brand: issuedCard.brand,
      cardType: issuedCard.cardType,
      currency: issuedCard.currency,
      maskedPan: `•••• •••• •••• ${safeLast4}`,
      last4: safeLast4,
      expiry: formatCardExpiry(issuedCard.expMonth, issuedCard.expYear),
      status: issuedCard.status,
      spendingLimitDisplay: issuedCard.formattedSpendingLimit,
      spendingInterval: issuedCard.spendingInterval,
      walletLabel: formatWalletLabel(wallet),
      walletAvailableDisplay: resolveWalletAvailableDisplay(wallet),
    };
  }

  const wallet = wallets.find((w) => w.id === draft.fundingWalletId);
  const currency = wallet?.currency || 'GHS';

  return {
    mode: 'DRAFT',
    cardId: null,
    cardholderName: resolveCardholderName(draft.cardholderId, cardholders, draft.fallbackCardholderName),
    brand: draft.brand,
    cardType: draft.cardType,
    currency,
    maskedPan: '•••• •••• •••• ••••',
    last4: null,
    expiry: 'MM/YY',
    status: 'DRAFT',
    spendingLimitDisplay: formatDraftLimit(draft.limitMajor, currency),
    spendingInterval: draft.spendingInterval,
    walletLabel: formatWalletLabel(wallet),
    walletAvailableDisplay: resolveWalletAvailableDisplay(wallet),
  };
}

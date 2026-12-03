export type BusinessSettlementMethodType = 'BANK_ACCOUNT' | 'MOBILE_MONEY';

export const BUSINESS_SETTLEMENT_METHOD_TYPES: readonly BusinessSettlementMethodType[] = [
  'BANK_ACCOUNT',
  'MOBILE_MONEY',
] as const;

export function isBusinessSettlementMethodType(
  methodType: string
): methodType is BusinessSettlementMethodType {
  return methodType === 'BANK_ACCOUNT' || methodType === 'MOBILE_MONEY';
}

export function filterBusinessSettlementMethods<T extends { methodType: string }>(
  methods: readonly T[]
): T[] {
  return methods.filter((m) => isBusinessSettlementMethodType(m.methodType));
}

export function validateBusinessSettlementMethodType(
  accountType: string | undefined,
  methodType: string
): string | null {
  if (accountType === 'BUSINESS' && !isBusinessSettlementMethodType(methodType)) {
    return 'Business settlement methods only support bank accounts and mobile money wallets.';
  }
  return null;
}

// LOOMA PAY — Backend Checkout Pricing & Amount Validation Engine
// All monetary calculations execute in exact integer minor units (BigInt).

import { CurrencyCode, createMoney, formatMoney, isSupportedCurrency } from './money';

export type CheckoutMode = 'FIXED_AMOUNT' | 'CUSTOMER_ENTERS_AMOUNT';
export type CheckoutPricingSource = 'MERCHANT_FIXED' | 'ORDER' | 'CART' | 'CUSTOMER_ENTERED';

export interface CheckoutLineItem {
  id: string;
  name: string;
  quantity: number;
  unitPriceMinor: string;
  lineTotalMinor: string;
  unitAmountMinor?: string;
  totalAmountMinor?: string;
  productId?: string;
  sku?: string;
}

export interface CartItemPricingInput {
  id?: string;
  name: string;
  quantity: number;
  unitPriceMinor: bigint;
  sku?: string;
}

export interface CalculatedCartPricing {
  currency: CurrencyCode;
  items: CheckoutLineItem[];
  subtotalMinor: bigint;
  taxMinor: bigint;
  discountMinor: bigint;
  feeMinor: bigint;
  totalMinor: bigint;
  formattedSubtotal: string;
  formattedTax: string;
  formattedDiscount: string;
  formattedFee: string;
  formattedTotal: string;
}

/**
 * Calculates exact cart subtotal, tax, discount, fees, and final payable total
 * on the backend in integer BigInt minor units. Never trusts frontend totals.
 */
export function calculateCartPricingMinor(params: {
  currency: CurrencyCode;
  items: CartItemPricingInput[];
  taxMinor?: bigint;
  taxRateBps?: number;
  discountMinor?: bigint;
  feeMinor?: bigint;
}): CalculatedCartPricing {
  if (!isSupportedCurrency(params.currency)) {
    throw new Error(`Unsupported checkout currency: ${params.currency}`);
  }
  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw new Error('Shopping cart must contain at least one item.');
  }

  let subtotalMinor = 0n;
  const normalizedItems: CheckoutLineItem[] = params.items.map((item, idx) => {
    const cleanedName = String(item.name || '').trim().slice(0, 120);
    if (!cleanedName) {
      throw new Error(`Cart item #${idx + 1} is missing a product name.`);
    }
    if (!Number.isInteger(item.quantity) || item.quantity <= 0 || item.quantity > 10000) {
      throw new Error(`Cart item "${cleanedName}" must have a positive whole-number quantity.`);
    }
    if (typeof item.unitPriceMinor !== 'bigint' || item.unitPriceMinor <= 0n) {
      throw new Error(`Cart item "${cleanedName}" must have a positive unit price.`);
    }

    const lineTotal = item.unitPriceMinor * BigInt(item.quantity);
    subtotalMinor += lineTotal;

    return {
      id: item.id?.trim() || `item_${idx + 1}`,
      name: cleanedName,
      quantity: item.quantity,
      unitPriceMinor: item.unitPriceMinor.toString(),
      lineTotalMinor: lineTotal.toString(),
      sku: item.sku?.trim() || undefined,
    };
  });

  let taxMinor = 0n;
  if (typeof params.taxMinor === 'bigint') {
    if (params.taxMinor < 0n) {
      throw new Error('Cart tax cannot be negative.');
    }
    taxMinor = params.taxMinor;
  } else if (params.taxRateBps !== undefined) {
    if (!Number.isInteger(params.taxRateBps) || params.taxRateBps < 0 || params.taxRateBps > 10000) {
      throw new Error('Tax rate basis points must be between 0 and 10000.');
    }
    taxMinor = (subtotalMinor * BigInt(params.taxRateBps) + 5000n) / 10000n;
  }

  const discountMinor = params.discountMinor ?? 0n;
  if (discountMinor < 0n) {
    throw new Error('Cart discount cannot be negative.');
  }

  const feeMinor = params.feeMinor ?? 0n;
  if (feeMinor < 0n) {
    throw new Error('Cart fees cannot be negative.');
  }

  const totalMinor = subtotalMinor + taxMinor - discountMinor + feeMinor;
  if (totalMinor <= 0n) {
    throw new Error('Calculated checkout total must be greater than zero after discounts.');
  }

  return {
    currency: params.currency,
    items: normalizedItems,
    subtotalMinor,
    taxMinor,
    discountMinor,
    feeMinor,
    totalMinor,
    formattedSubtotal: formatMoney(createMoney(subtotalMinor, params.currency)),
    formattedTax: formatMoney(createMoney(taxMinor, params.currency)),
    formattedDiscount: formatMoney(createMoney(discountMinor, params.currency)),
    formattedFee: formatMoney(createMoney(feeMinor, params.currency)),
    formattedTotal: formatMoney(createMoney(totalMinor, params.currency)),
  };
}

/**
 * Validates a customer-supplied payment amount for CUSTOMER_ENTERS_AMOUNT checkouts.
 */
export function validateCustomerEnteredAmount(params: {
  amountMinor: bigint;
  currency: CurrencyCode;
  minAmountMinor?: bigint;
  maxAmountMinor?: bigint;
}): void {
  if (!isSupportedCurrency(params.currency)) {
    throw new Error(`Unsupported checkout currency: ${params.currency}`);
  }
  if (typeof params.amountMinor !== 'bigint' || params.amountMinor <= 0n) {
    throw new Error('Payment amount must be greater than zero.');
  }
  if (params.minAmountMinor !== undefined && params.amountMinor < params.minAmountMinor) {
    throw new Error(
      `Minimum payment amount for this checkout is ${formatMoney(createMoney(params.minAmountMinor, params.currency))}.`
    );
  }
  if (params.maxAmountMinor !== undefined && params.amountMinor > params.maxAmountMinor) {
    throw new Error(
      `Maximum payment amount for this checkout is ${formatMoney(createMoney(params.maxAmountMinor, params.currency))}.`
    );
  }
}

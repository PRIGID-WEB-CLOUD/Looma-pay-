// LOOMA PAY — Unified Checkout Handoff & Customer Identity Validation
// Pure, decoupled validators for looma_commerce vs external_checkout sessions with strict fail-closed semantics.

import { sanitizeGatewayEmail } from './gateway';
import type { CheckoutLineItem } from './checkoutPricing';

export type CheckoutSource = 'looma_commerce' | 'external_checkout';
export type CustomerIdentityModel = 'looma_account' | 'guest_checkout';

export type CheckoutCustomerFieldCode =
  | 'FULL_NAME'
  | 'EMAIL'
  | 'PHONE'
  | 'DELIVERY_ADDRESS'
  | 'BILLING_ADDRESS'
  | 'COMPANY_TAX_ID'
  | 'ORDER_NOTE';

export const ALLOWED_CHECKOUT_CUSTOMER_FIELDS: readonly CheckoutCustomerFieldCode[] = [
  'FULL_NAME',
  'EMAIL',
  'PHONE',
  'DELIVERY_ADDRESS',
  'BILLING_ADDRESS',
  'COMPANY_TAX_ID',
  'ORDER_NOTE',
];

export const DEFAULT_EXTERNAL_CUSTOMER_FIELDS: readonly CheckoutCustomerFieldCode[] = [
  'FULL_NAME',
  'EMAIL',
];

export interface CheckoutAddress {
  name?: string;
  phone?: string;
  address: string;
  city: string;
  state?: string;
  postalCode?: string;
  country: string;
  countryCode?: string;
}

export interface CustomerIdentityRecord {
  model: CustomerIdentityModel;
  loomaUserId: string | null;
  customerId: string | null;
  businessProfileId: string | null;
}

export interface HandoffLineItemInput {
  id?: unknown;
  productId?: unknown;
  sku?: unknown;
  name?: unknown;
  quantity?: unknown;
  unitAmountMinor?: unknown;
  totalAmountMinor?: unknown;
  unitPriceMinor?: unknown;
  lineTotalMinor?: unknown;
}

export interface NormalizedCheckoutHandoff {
  checkoutSource: CheckoutSource;
  skipCustomerForm: boolean;
  checkoutCustomerFields: CheckoutCustomerFieldCode[];
  customerIdentity: CustomerIdentityRecord;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  shippingAddress?: CheckoutAddress;
  billingAddress?: CheckoutAddress;
  note?: string;
  lineItems?: CheckoutLineItem[];
  shippingMinor?: bigint;
  discountMinor?: bigint;
}

function parseNonNegativeMinorInt(raw: unknown, fieldName: string): bigint | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'bigint') {
    if (raw < 0n) throw new Error(`${fieldName} must be a non-negative integer in minor units.`);
    return raw;
  }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || !Number.isInteger(raw) || raw < 0) {
      throw new Error(`${fieldName} must be a non-negative integer in minor units.`);
    }
    return BigInt(raw);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    if (!/^\d+$/.test(trimmed)) {
      throw new Error(`${fieldName} must be a non-negative integer in minor units.`);
    }
    return BigInt(trimmed);
  }
  throw new Error(`${fieldName} must be a non-negative integer in minor units.`);
}

function sanitizeOptionalString(raw: unknown, fieldName: string, maxLen: number): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'string') {
    throw new Error(`${fieldName} must be a string.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function sanitizeNullableId(raw: unknown, fieldName: string, maxLen = 128): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new Error(`${fieldName} must be a string or null.`);
  }
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

export function sanitizeCheckoutAddress(
  raw: unknown,
  fieldName: 'shippingAddress' | 'billingAddress'
): CheckoutAddress | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(`${fieldName} must be a JSON object.`);
  }
  const obj = raw as Record<string, unknown>;
  const name = sanitizeOptionalString(obj.name, `${fieldName}.name`, 120);
  const phone = sanitizeOptionalString(obj.phone, `${fieldName}.phone`, 40);
  const address = sanitizeOptionalString(obj.address ?? obj.line1, `${fieldName}.address`, 240);
  const city = sanitizeOptionalString(obj.city, `${fieldName}.city`, 100);
  const state = sanitizeOptionalString(obj.state ?? obj.region, `${fieldName}.state`, 100);
  const postalCode = sanitizeOptionalString(
    obj.postalCode ?? obj.postal_code,
    `${fieldName}.postalCode`,
    32
  );
  const country = sanitizeOptionalString(obj.country, `${fieldName}.country`, 100);
  const countryCode = sanitizeOptionalString(
    obj.countryCode ?? obj.country_code,
    `${fieldName}.countryCode`,
    8
  )?.toUpperCase();

  if (!address || !city || !country) {
    throw new Error(`${fieldName} requires non-empty address, city, and country fields.`);
  }

  return {
    ...(name ? { name } : {}),
    ...(phone ? { phone } : {}),
    address,
    city,
    ...(state ? { state } : {}),
    ...(postalCode ? { postalCode } : {}),
    country,
    ...(countryCode ? { countryCode } : {}),
  };
}

export function sanitizeHandoffLineItems(raw: unknown): CheckoutLineItem[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    throw new Error('lineItems must be an array.');
  }
  if (raw.length === 0) return undefined;
  if (raw.length > 100) {
    throw new Error('lineItems supports at most 100 items per checkout session.');
  }

  return raw.map((entry, idx) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error(`lineItems[${idx}] must be an object.`);
    }
    const item = entry as HandoffLineItemInput;
    const name = sanitizeOptionalString(item.name, `lineItems[${idx}].name`, 140);
    if (!name) {
      throw new Error(`lineItems[${idx}].name is required.`);
    }
    const qty = Number(item.quantity);
    if (!Number.isInteger(qty) || qty <= 0 || qty > 10000) {
      throw new Error(`lineItems[${idx}].quantity must be a positive integer.`);
    }

    const rawUnit = item.unitAmountMinor ?? item.unitPriceMinor;
    const rawTotal = item.totalAmountMinor ?? item.lineTotalMinor;
    const unitMinor = parseNonNegativeMinorInt(rawUnit, `lineItems[${idx}].unitAmountMinor`);
    if (unitMinor === undefined) {
      throw new Error(`lineItems[${idx}].unitAmountMinor is required and must be a non-negative integer.`);
    }

    const expectedTotal = unitMinor * BigInt(qty);
    const providedTotal = parseNonNegativeMinorInt(rawTotal, `lineItems[${idx}].totalAmountMinor`);
    const totalMinor = providedTotal !== undefined ? providedTotal : expectedTotal;
    if (providedTotal !== undefined && providedTotal !== expectedTotal) {
      throw new Error(
        `lineItems[${idx}].totalAmountMinor (${providedTotal.toString()}) does not equal unitAmountMinor * quantity (${expectedTotal.toString()}).`
      );
    }

    const productId = sanitizeOptionalString(item.productId, `lineItems[${idx}].productId`, 96);
    const sku = sanitizeOptionalString(item.sku, `lineItems[${idx}].sku`, 64);
    const id =
      sanitizeOptionalString(item.id, `lineItems[${idx}].id`, 96) ||
      productId ||
      `li_${idx + 1}`;

    return {
      id,
      name,
      quantity: qty,
      unitPriceMinor: unitMinor.toString(),
      lineTotalMinor: totalMinor.toString(),
      unitAmountMinor: unitMinor.toString(),
      totalAmountMinor: totalMinor.toString(),
      ...(productId ? { productId } : {}),
      ...(sku ? { sku } : productId ? { sku: productId } : {}),
    };
  });
}

export function sanitizeCustomerIdentity(raw: unknown): CustomerIdentityRecord {
  if (raw === undefined || raw === null) {
    return {
      model: 'guest_checkout',
      loomaUserId: null,
      customerId: null,
      businessProfileId: null,
    };
  }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('customerIdentity must be a JSON object.');
  }
  const obj = raw as Record<string, unknown>;
  const model = obj.model;
  if (model !== 'looma_account' && model !== 'guest_checkout') {
    throw new Error('customerIdentity.model must be "looma_account" or "guest_checkout".');
  }
  const loomaUserId = sanitizeNullableId(
    obj.loomaUserId ?? obj.looma_user_id,
    'customerIdentity.loomaUserId'
  );
  const customerId = sanitizeNullableId(
    obj.customerId ?? obj.customer_id,
    'customerIdentity.customerId'
  );
  const businessProfileId = sanitizeNullableId(
    obj.businessProfileId ?? obj.business_profile_id,
    'customerIdentity.businessProfileId'
  );

  if (model === 'looma_account' && !loomaUserId) {
    throw new Error('customerIdentity.loomaUserId is required when customerIdentity.model is "looma_account".');
  }

  return {
    model,
    loomaUserId,
    customerId,
    businessProfileId,
  };
}

export function sanitizeCheckoutCustomerFieldsList(raw: unknown): CheckoutCustomerFieldCode[] {
  if (!Array.isArray(raw)) {
    throw new Error('checkoutCustomerFields must be an array of supported customer field codes.');
  }
  const allowed = new Set<string>(ALLOWED_CHECKOUT_CUSTOMER_FIELDS);
  const seen = new Set<CheckoutCustomerFieldCode>();
  const clean: CheckoutCustomerFieldCode[] = [];
  for (const item of raw) {
    if (typeof item !== 'string' || !allowed.has(item)) {
      throw new Error(
        `Unsupported checkoutCustomerFields entry "${String(item)}". Allowed fields: ${ALLOWED_CHECKOUT_CUSTOMER_FIELDS.join(', ')}.`
      );
    }
    const typed = item as CheckoutCustomerFieldCode;
    if (!seen.has(typed)) {
      seen.add(typed);
      clean.push(typed);
    }
  }
  return clean;
}

/**
 * Validates and normalizes checkout handoff inputs for POST /api/payments/initialize.
 * Enforces strict fail-closed rules:
 * - No silent fallbacks or placeholder names/emails.
 * - When checkoutSource === "looma_commerce" or skipCustomerForm === true:
 *   both customerName and customerEmail are strictly required (throws error -> HTTP 400).
 *   skipCustomerForm is true and checkoutCustomerFields is [].
 */
export function validateAndNormalizeCheckoutHandoff(params: {
  checkoutSource?: unknown;
  skipCustomerForm?: unknown;
  checkoutCustomerFields?: unknown;
  merchantDefaultCustomerFields?: CheckoutCustomerFieldCode[];
  customerIdentity?: unknown;
  customerName?: unknown;
  customerEmail?: unknown;
  email?: unknown;
  customerPhone?: unknown;
  shippingAddress?: unknown;
  billingAddress?: unknown;
  note?: unknown;
  lineItems?: unknown;
  shippingMinor?: unknown;
  discountMinor?: unknown;
}): NormalizedCheckoutHandoff {
  let checkoutSource: CheckoutSource = 'external_checkout';
  if (params.checkoutSource !== undefined && params.checkoutSource !== null && params.checkoutSource !== '') {
    if (params.checkoutSource !== 'looma_commerce' && params.checkoutSource !== 'external_checkout') {
      throw new Error('checkoutSource must be "looma_commerce" or "external_checkout".');
    }
    checkoutSource = params.checkoutSource;
  }

  if (params.skipCustomerForm !== undefined && params.skipCustomerForm !== null && typeof params.skipCustomerForm !== 'boolean') {
    throw new Error('skipCustomerForm must be a boolean.');
  }

  const skipCustomerForm =
    checkoutSource === 'looma_commerce' ? true : params.skipCustomerForm === true;

  const customerName = sanitizeOptionalString(params.customerName, 'customerName', 120);
  // Accept customerEmail first; also accept email when customerEmail is absent
  const rawEmailInput =
    params.customerEmail !== undefined && params.customerEmail !== null && String(params.customerEmail).trim() !== ''
      ? params.customerEmail
      : params.email;
  const customerEmail = sanitizeGatewayEmail(rawEmailInput);
  const customerPhone = sanitizeOptionalString(params.customerPhone, 'customerPhone', 40);

  if (checkoutSource === 'looma_commerce' || skipCustomerForm) {
    const missing: string[] = [];
    if (!customerName) missing.push('customerName');
    if (!customerEmail) missing.push('customerEmail');
    if (missing.length > 0) {
      throw new Error(
        `Missing required customer field${missing.length > 1 ? 's' : ''} (${missing.join(', ')}) for ${
          checkoutSource === 'looma_commerce' ? 'looma_commerce' : 'skipCustomerForm'
        } checkout session.`
      );
    }
  }

  const shippingAddress = sanitizeCheckoutAddress(params.shippingAddress, 'shippingAddress');
  const billingAddress = sanitizeCheckoutAddress(params.billingAddress, 'billingAddress');
  const note = sanitizeOptionalString(params.note, 'note', 500);
  const lineItems = sanitizeHandoffLineItems(params.lineItems);
  const shippingMinor = parseNonNegativeMinorInt(params.shippingMinor, 'shippingMinor');
  const discountMinor = parseNonNegativeMinorInt(params.discountMinor, 'discountMinor');
  const customerIdentity = sanitizeCustomerIdentity(params.customerIdentity);

  let checkoutCustomerFields: CheckoutCustomerFieldCode[];
  if (checkoutSource === 'looma_commerce' || skipCustomerForm) {
    checkoutCustomerFields = [];
  } else if (params.checkoutCustomerFields !== undefined) {
    checkoutCustomerFields = sanitizeCheckoutCustomerFieldsList(params.checkoutCustomerFields);
  } else if (params.merchantDefaultCustomerFields && params.merchantDefaultCustomerFields.length > 0) {
    checkoutCustomerFields = [...params.merchantDefaultCustomerFields];
  } else {
    checkoutCustomerFields = [...DEFAULT_EXTERNAL_CUSTOMER_FIELDS];
  }

  return {
    checkoutSource,
    skipCustomerForm,
    checkoutCustomerFields,
    customerIdentity,
    customerName,
    customerEmail,
    customerPhone,
    shippingAddress,
    billingAddress,
    note,
    lineItems,
    shippingMinor,
    discountMinor,
  };
}

/**
 * Pure helper used by HostedCheckoutPage & tests to resolve checkout customer UI state
 * with zero silent fallbacks.
 */
export function resolveHostedCheckoutCustomerMode(intent: {
  checkoutSource?: CheckoutSource;
  skipCustomerForm?: boolean;
  customerName?: string;
  customerEmail?: string;
  checkoutCustomerFields?: CheckoutCustomerFieldCode[];
}): {
  isSkipCustomerForm: boolean;
  missingRequiredCustomerError: string | null;
  renderedCustomerFields: CheckoutCustomerFieldCode[];
} {
  const isSkipCustomerForm =
    intent.checkoutSource === 'looma_commerce' || intent.skipCustomerForm === true;

  if (isSkipCustomerForm) {
    const missing: string[] = [];
    if (!intent.customerName || !intent.customerName.trim()) missing.push('customerName');
    if (!intent.customerEmail || !intent.customerEmail.trim()) missing.push('customerEmail');
    if (missing.length > 0) {
      return {
        isSkipCustomerForm: true,
        missingRequiredCustomerError: `Cannot open payment: this checkout session is missing required customer details (${missing.join(', ')}).`,
        renderedCustomerFields: [],
      };
    }
    return {
      isSkipCustomerForm: true,
      missingRequiredCustomerError: null,
      renderedCustomerFields: [],
    };
  }

  const fields = Array.isArray(intent.checkoutCustomerFields)
    ? intent.checkoutCustomerFields
    : [...DEFAULT_EXTERNAL_CUSTOMER_FIELDS];

  return {
    isSkipCustomerForm: false,
    missingRequiredCustomerError: null,
    renderedCustomerFields: fields,
  };
}

export function formatCheckoutAddressLine(addr?: CheckoutAddress | null): string {
  if (!addr) return '';
  return [addr.address, addr.city, addr.state, addr.postalCode, addr.country]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
    .join(', ');
}

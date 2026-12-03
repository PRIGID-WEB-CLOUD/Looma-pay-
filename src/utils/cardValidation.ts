// LOOMA PAY — Checkout Card Input Formatting & Validation (Card Number, Expiry Date, CVC)

export interface CheckoutCardValidationInput {
  cardNumber: string;
  cardExpiry: string;
  cardCvc: string;
  referenceDate?: Date;
}

export type CheckoutCardValidationResult =
  | {
      valid: true;
      sanitizedNumber: string;
      last4: string;
      expiryMonth: number;
      expiryYear: number;
      formattedExpiry: string;
      sanitizedCvc: string;
    }
  | {
      valid: false;
      error: string;
    };

export function formatCardNumberInput(raw: string): string {
  const digits = (raw || '').replace(/\D/g, '').slice(0, 19);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatCardExpiryInput(raw: string): string {
  const cleaned = (raw || '').replace(/[^\d/]/g, '');
  const digits = cleaned.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 0) return '';
  if (digits.length === 1) {
    // If first digit is 2-9, prefix with 0 (e.g. '4' -> '04/')
    if (Number(digits[0]) > 1) {
      return `0${digits[0]}/`;
    }
    return digits;
  }
  const monthPart = digits.slice(0, 2);
  const yearPart = digits.slice(2, 4);
  if (digits.length === 2) {
    return cleaned.includes('/') ? `${monthPart}/` : monthPart;
  }
  return `${monthPart}/${yearPart}`;
}

export function formatCardCvcInput(raw: string): string {
  return (raw || '').replace(/\D/g, '').slice(0, 4);
}

export function validateCheckoutCardInput(
  input: CheckoutCardValidationInput
): CheckoutCardValidationResult {
  const sanitizedNumber = (input.cardNumber || '').replace(/\D/g, '');
  if (!sanitizedNumber) {
    return { valid: false, error: 'Please enter a card number.' };
  }
  if (sanitizedNumber.length < 12 || sanitizedNumber.length > 19) {
    return { valid: false, error: 'Please enter a valid card number (12–19 digits).' };
  }

  const rawExpiry = (input.cardExpiry || '').trim();
  if (!rawExpiry) {
    return { valid: false, error: 'Please enter your card expiration date (MM/YY).' };
  }

  const expiryMatch = rawExpiry.match(/^(\d{1,2})\s*\/\s*(\d{2}|\d{4})$/);
  if (!expiryMatch) {
    return { valid: false, error: 'Card expiration date must be in MM/YY format.' };
  }

  const expiryMonth = Number(expiryMatch[1]);
  if (!Number.isInteger(expiryMonth) || expiryMonth < 1 || expiryMonth > 12) {
    return { valid: false, error: 'Card expiration month must be between 01 and 12.' };
  }

  const rawYear = expiryMatch[2];
  const expiryYear = rawYear.length === 2 ? 2000 + Number(rawYear) : Number(rawYear);

  const now = input.referenceDate ?? new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  if (expiryYear < currentYear || (expiryYear === currentYear && expiryMonth < currentMonth)) {
    return { valid: false, error: 'This card has expired. Please use a valid expiration date.' };
  }
  if (expiryYear > currentYear + 25) {
    return { valid: false, error: 'Please enter a valid card expiration year.' };
  }

  const sanitizedCvc = (input.cardCvc || '').trim();
  if (!sanitizedCvc) {
    return { valid: false, error: 'Please enter your card CVC / security code.' };
  }
  if (!/^\d{3,4}$/.test(sanitizedCvc)) {
    return { valid: false, error: 'Card CVC must be 3 or 4 digits.' };
  }

  const mm = String(expiryMonth).padStart(2, '0');
  const yy = String(expiryYear % 100).padStart(2, '0');

  return {
    valid: true,
    sanitizedNumber,
    last4: sanitizedNumber.slice(-4),
    expiryMonth,
    expiryYear,
    formattedExpiry: `${mm}/${yy}`,
    sanitizedCvc,
  };
}

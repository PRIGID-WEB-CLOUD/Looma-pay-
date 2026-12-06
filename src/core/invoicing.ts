// LOOMA PAY — Full Invoicing & Credit Notes Engine (Programme 6)
// Supports DRAFT, OPEN, PARTIALLY_PAID, PAID, OVERDUE, VOID, UNCOLLECTIBLE states,
// partial payment reconciliation, credit notes, overdue sweeps, and zero-dependency PDF 1.4 generation.

import crypto from 'crypto';
import { formatMoney, isSupportedCurrency, type CurrencyCode } from './money';
import type { LoomaPayPlatformService } from './platform';

export type InvoiceStatus =
  | 'DRAFT'
  | 'OPEN'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE'
  | 'VOID'
  | 'UNCOLLECTIBLE';

export interface InvoiceLineItemInput {
  description: string;
  quantity: number;
  unitAmountMinor: bigint;
  taxRateBps?: number;
}

export interface InvoiceLineItemRecord {
  id: string;
  description: string;
  quantity: number;
  unitAmountMinor: string;
  taxRateBps: number;
  lineSubtotalMinor: string;
  lineTaxMinor: string;
  lineTotalMinor: string;
}

export interface InvoicePaymentRecord {
  id: string;
  invoiceId: string;
  paymentIntentId?: string;
  transactionId?: string;
  amountMinor: string;
  formattedAmount: string;
  currency: CurrencyCode;
  paymentMethod: string;
  paidAt: string;
}

export interface CreditNoteRecord {
  id: string;
  invoiceId: string;
  businessId: string;
  creditNoteNumber: string;
  amountMinor: string;
  formattedAmount: string;
  currency: CurrencyCode;
  reason: string;
  status: 'ISSUED' | 'VOID';
  createdAt: string;
}

export interface InvoiceRecord {
  id: string;
  businessId: string;
  invoiceNumber: string;
  publicToken: string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  currency: CurrencyCode;
  items: InvoiceLineItemRecord[];
  subtotalMinor: string;
  taxMinor: string;
  discountMinor: string;
  totalMinor: string;
  amountPaidMinor: string;
  creditAppliedMinor: string;
  amountDueMinor: string;
  formattedTotal: string;
  formattedAmountPaid: string;
  formattedAmountDue: string;
  status: InvoiceStatus;
  dueDate: string;
  issuedAt?: string;
  paidAt?: string;
  voidedAt?: string;
  subscriptionId?: string;
  notes?: string;
  payments: InvoicePaymentRecord[];
  remindersSent: number;
  lastReminderAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceEmailTransport {
  sendInvoiceEmail(params: {
    to: string;
    subject: string;
    invoiceNumber: string;
    publicPayUrl: string;
    formattedAmountDue: string;
  }): Promise<{ delivered: boolean; messageId?: string }>;
}

function escapePdfText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)').replace(/[^\x20-\x7E]/g, ' ');
}

/**
 * Generates a valid, standards-compliant PDF 1.4 invoice document buffer with zero external dependencies.
 */
export function renderInvoicePdfBuffer(invoice: InvoiceRecord, merchantName = 'Looma Pay Merchant'): Buffer {
  const lines: string[] = [
    `LOOMA PAY INVOICE — ${invoice.invoiceNumber}`,
    `Merchant: ${merchantName}`,
    `Status: ${invoice.status}`,
    `Customer: ${invoice.customerName} (${invoice.customerEmail})`,
    `Issued: ${invoice.issuedAt || invoice.createdAt}   Due: ${invoice.dueDate}`,
    `Currency: ${invoice.currency}`,
    `----------------------------------------------------------------`,
    `LINE ITEMS:`,
    ...invoice.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.description}  x${item.quantity}  Unit: ${formatMoney(
          { amountMinor: BigInt(item.unitAmountMinor), currency: invoice.currency },
          false
        )}  Total: ${formatMoney({ amountMinor: BigInt(item.lineTotalMinor), currency: invoice.currency }, false)}`
    ),
    `----------------------------------------------------------------`,
    `Subtotal: ${formatMoney({ amountMinor: BigInt(invoice.subtotalMinor), currency: invoice.currency }, false)} ${invoice.currency}`,
    `Tax:      ${formatMoney({ amountMinor: BigInt(invoice.taxMinor), currency: invoice.currency }, false)} ${invoice.currency}`,
    `Discount: ${formatMoney({ amountMinor: BigInt(invoice.discountMinor), currency: invoice.currency }, false)} ${invoice.currency}`,
    `Total:    ${formatMoney({ amountMinor: BigInt(invoice.totalMinor), currency: invoice.currency }, false)} ${invoice.currency}`,
    `Paid:     ${formatMoney({ amountMinor: BigInt(invoice.amountPaidMinor), currency: invoice.currency }, false)} ${invoice.currency}`,
    `Due:      ${formatMoney({ amountMinor: BigInt(invoice.amountDueMinor), currency: invoice.currency }, false)} ${invoice.currency}`,
  ];
  if (invoice.notes) {
    lines.push(`Notes: ${invoice.notes}`);
  }

  let contentStream = 'BT\n/F1 11 Tf\n50 760 Td\n16 TL\n';
  for (let i = 0; i < lines.length; i++) {
    contentStream += `${i === 0 ? '' : 'T* '}(${escapePdfText(lines[i])}) Tj\n`;
  }
  contentStream += 'ET\n';

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, 'utf8')} >>\nstream\n${contentStream}endstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

export class InvoicingService {
  private invoices = new Map<string, InvoiceRecord>();
  private byToken = new Map<string, string>();
  private creditNotes = new Map<string, CreditNoteRecord>();
  private sequence = 1000;
  private emailTransport: InvoiceEmailTransport | null = null;

  public setEmailTransport(transport: InvoiceEmailTransport | null): void {
    this.emailTransport = transport;
  }

  public createInvoice(params: {
    businessId: string;
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    currency: CurrencyCode;
    items: InvoiceLineItemInput[];
    discountMinor?: bigint;
    dueDate: string;
    subscriptionId?: string;
    notes?: string;
    autoFinalize?: boolean;
  }): InvoiceRecord {
    if (!isSupportedCurrency(params.currency)) {
      throw new Error(`Unsupported invoice currency '${params.currency}'.`);
    }
    if (!params.customerName.trim() || !params.customerEmail.includes('@')) {
      throw new Error('Valid customerName and customerEmail are required.');
    }
    if (!Array.isArray(params.items) || params.items.length === 0) {
      throw new Error('Invoice requires at least one line item.');
    }
    if (Number.isNaN(Date.parse(params.dueDate))) {
      throw new Error('dueDate must be a valid ISO timestamp.');
    }

    let subtotalMinor = 0n;
    let taxMinor = 0n;
    const items: InvoiceLineItemRecord[] = params.items.map((item) => {
      if (!item.description.trim()) throw new Error('Line item description is required.');
      if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
        throw new Error('Line item quantity must be a positive integer.');
      }
      if (item.unitAmountMinor <= 0n) {
        throw new Error('Line item unitAmountMinor must be strictly positive.');
      }
      const taxRateBps = item.taxRateBps ?? 0;
      if (!Number.isInteger(taxRateBps) || taxRateBps < 0 || taxRateBps > 5000) {
        throw new Error('Line item taxRateBps must be an integer between 0 and 5000.');
      }
      const lineSub = item.unitAmountMinor * BigInt(item.quantity);
      const lineTax = (lineSub * BigInt(taxRateBps) + 5000n) / 10000n;
      const lineTot = lineSub + lineTax;
      subtotalMinor += lineSub;
      taxMinor += lineTax;
      return {
        id: `invli_${crypto.randomBytes(6).toString('hex')}`,
        description: item.description.trim(),
        quantity: item.quantity,
        unitAmountMinor: item.unitAmountMinor.toString(),
        taxRateBps,
        lineSubtotalMinor: lineSub.toString(),
        lineTaxMinor: lineTax.toString(),
        lineTotalMinor: lineTot.toString(),
      };
    });

    const discountMinor = params.discountMinor ?? 0n;
    if (discountMinor < 0n || discountMinor > subtotalMinor + taxMinor) {
      throw new Error('Invoice discount cannot be negative or exceed subtotal + tax.');
    }
    const totalMinor = subtotalMinor + taxMinor - discountMinor;
    if (totalMinor <= 0n) {
      throw new Error('Invoice total must be strictly positive.');
    }

    this.sequence += 1;
    const now = new Date().toISOString();
    const id = `inv_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const publicToken = `invtok_${crypto.randomBytes(16).toString('hex')}`;
    const invoiceNumber = `INV-${new Date().getUTCFullYear()}-${String(this.sequence).padStart(5, '0')}`;

    const record: InvoiceRecord = {
      id,
      businessId: params.businessId,
      invoiceNumber,
      publicToken,
      customerName: params.customerName.trim(),
      customerEmail: params.customerEmail.trim().toLowerCase(),
      customerPhone: params.customerPhone?.trim(),
      currency: params.currency,
      items,
      subtotalMinor: subtotalMinor.toString(),
      taxMinor: taxMinor.toString(),
      discountMinor: discountMinor.toString(),
      totalMinor: totalMinor.toString(),
      amountPaidMinor: '0',
      creditAppliedMinor: '0',
      amountDueMinor: totalMinor.toString(),
      formattedTotal: formatMoney({ amountMinor: totalMinor, currency: params.currency }),
      formattedAmountPaid: formatMoney({ amountMinor: 0n, currency: params.currency }),
      formattedAmountDue: formatMoney({ amountMinor: totalMinor, currency: params.currency }),
      status: params.autoFinalize ? 'OPEN' : 'DRAFT',
      dueDate: params.dueDate,
      issuedAt: params.autoFinalize ? now : undefined,
      subscriptionId: params.subscriptionId,
      notes: params.notes?.trim(),
      payments: [],
      remindersSent: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.invoices.set(record.id, record);
    this.byToken.set(record.publicToken, record.id);
    return record;
  }

  public async finalizeAndSend(
    invoiceId: string,
    publicBaseUrl = 'http://localhost:3000'
  ): Promise<{ invoice: InvoiceRecord; emailDelivered: boolean; publicPayUrl: string }> {
    const inv = this.invoices.get(invoiceId);
    if (!inv) throw new Error(`Invoice '${invoiceId}' not found.`);
    if (inv.status !== 'DRAFT' && inv.status !== 'OPEN' && inv.status !== 'OVERDUE') {
      throw new Error(`Invoice '${inv.id}' cannot be finalized/sent from status '${inv.status}'.`);
    }
    const now = new Date().toISOString();
    if (inv.status === 'DRAFT') {
      inv.status = 'OPEN';
      inv.issuedAt = now;
    }
    inv.updatedAt = now;
    const publicPayUrl = `${publicBaseUrl.replace(/\/$/, '')}/invoice/${inv.publicToken}`;

    let emailDelivered = false;
    if (this.emailTransport) {
      const res = await this.emailTransport.sendInvoiceEmail({
        to: inv.customerEmail,
        subject: `Invoice ${inv.invoiceNumber} — ${inv.formattedAmountDue} due`,
        invoiceNumber: inv.invoiceNumber,
        publicPayUrl,
        formattedAmountDue: inv.formattedAmountDue,
      });
      emailDelivered = res.delivered;
    }
    return { invoice: inv, emailDelivered, publicPayUrl };
  }

  /**
   * Pays an OPEN / PARTIALLY_PAID / OVERDUE invoice (supports partial payments)
   * and reconciles the payment directly through the Looma Pay double-entry ledger.
   */
  public payInvoice(params: {
    platform: LoomaPayPlatformService;
    invoiceIdOrToken: string;
    amountMinor?: bigint;
    paymentMethod: string;
    payerIdentifier: string;
  }): { invoice: InvoiceRecord; payment: InvoicePaymentRecord; transactionId?: string } {
    const id = this.byToken.get(params.invoiceIdOrToken) || params.invoiceIdOrToken;
    const inv = this.invoices.get(id);
    if (!inv) throw new Error(`Invoice '${params.invoiceIdOrToken}' not found.`);
    if (inv.status !== 'OPEN' && inv.status !== 'PARTIALLY_PAID' && inv.status !== 'OVERDUE') {
      throw new Error(`Invoice '${inv.invoiceNumber}' is not payable in status '${inv.status}'.`);
    }

    const dueMinor = BigInt(inv.amountDueMinor);
    const payMinor = params.amountMinor ?? dueMinor;
    if (payMinor <= 0n) throw new Error('Payment amount must be strictly positive.');
    if (payMinor > dueMinor) {
      throw new Error(
        `Payment amount (${payMinor.toString()}) exceeds invoice amount due (${dueMinor.toString()}).`
      );
    }

    const intent = params.platform.createDeveloperCheckoutForm({
      businessId: inv.businessId,
      currency: inv.currency,
      amountMinor: payMinor,
      description: `Invoice ${inv.invoiceNumber}`,
      customerName: inv.customerName,
      customerEmail: inv.customerEmail,
      linkedInvoiceNumber: inv.invoiceNumber,
    });
    const confirmed = params.platform.confirmPaymentIntent({
      paymentIntentId: intent.id,
      paymentMethod: params.paymentMethod as
        | 'CARD_3DS'
        | 'LOOMA_WALLET'
        | 'MTN_MOMO_GH'
        | 'TELECEL_CASH_GH',
      payerIdentifier: params.payerIdentifier,
      customerName: inv.customerName,
      customerEmail: inv.customerEmail,
      simulateOutcome: 'SUCCEED',
      useExternalClearing: true,
    });

    const now = new Date().toISOString();
    const payment: InvoicePaymentRecord = {
      id: `invp_${crypto.randomBytes(6).toString('hex')}`,
      invoiceId: inv.id,
      paymentIntentId: intent.id,
      transactionId: confirmed.transaction?.id,
      amountMinor: payMinor.toString(),
      formattedAmount: formatMoney({ amountMinor: payMinor, currency: inv.currency }),
      currency: inv.currency,
      paymentMethod: params.paymentMethod,
      paidAt: now,
    };
    inv.payments.push(payment);

    const newPaid = BigInt(inv.amountPaidMinor) + payMinor;
    const newDue = BigInt(inv.totalMinor) - newPaid - BigInt(inv.creditAppliedMinor);
    inv.amountPaidMinor = newPaid.toString();
    inv.amountDueMinor = (newDue > 0n ? newDue : 0n).toString();
    inv.formattedAmountPaid = formatMoney({ amountMinor: newPaid, currency: inv.currency });
    inv.formattedAmountDue = formatMoney({
      amountMinor: newDue > 0n ? newDue : 0n,
      currency: inv.currency,
    });
    inv.status = newDue <= 0n ? 'PAID' : 'PARTIALLY_PAID';
    if (inv.status === 'PAID') {
      inv.paidAt = now;
    }
    inv.updatedAt = now;

    return { invoice: inv, payment, transactionId: confirmed.transaction?.id };
  }

  public issueCreditNote(params: {
    invoiceId: string;
    amountMinor: bigint;
    reason: string;
  }): { invoice: InvoiceRecord; creditNote: CreditNoteRecord } {
    const inv = this.invoices.get(params.invoiceId);
    if (!inv) throw new Error(`Invoice '${params.invoiceId}' not found.`);
    if (inv.status === 'DRAFT' || inv.status === 'VOID') {
      throw new Error(`Cannot issue a credit note on a ${inv.status} invoice.`);
    }
    if (params.amountMinor <= 0n) {
      throw new Error('Credit note amount must be strictly positive.');
    }
    const maxCreditable = BigInt(inv.totalMinor) - BigInt(inv.creditAppliedMinor);
    if (params.amountMinor > maxCreditable) {
      throw new Error('Credit note amount exceeds remaining creditable invoice total.');
    }

    const now = new Date().toISOString();
    const cn: CreditNoteRecord = {
      id: `cn_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      invoiceId: inv.id,
      businessId: inv.businessId,
      creditNoteNumber: `CN-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      amountMinor: params.amountMinor.toString(),
      formattedAmount: formatMoney({ amountMinor: params.amountMinor, currency: inv.currency }),
      currency: inv.currency,
      reason: params.reason.trim() || 'Invoice adjustment',
      status: 'ISSUED',
      createdAt: now,
    };
    this.creditNotes.set(cn.id, cn);

    const newCredit = BigInt(inv.creditAppliedMinor) + params.amountMinor;
    inv.creditAppliedMinor = newCredit.toString();
    const newDue = BigInt(inv.totalMinor) - BigInt(inv.amountPaidMinor) - newCredit;
    inv.amountDueMinor = (newDue > 0n ? newDue : 0n).toString();
    inv.formattedAmountDue = formatMoney({
      amountMinor: newDue > 0n ? newDue : 0n,
      currency: inv.currency,
    });
    if (newDue <= 0n && inv.status !== 'PAID') {
      inv.status = 'PAID';
      inv.paidAt = now;
    }
    inv.updatedAt = now;
    return { invoice: inv, creditNote: cn };
  }

  public voidInvoice(invoiceId: string): InvoiceRecord {
    const inv = this.invoices.get(invoiceId);
    if (!inv) throw new Error(`Invoice '${invoiceId}' not found.`);
    if (BigInt(inv.amountPaidMinor) > 0n) {
      throw new Error('Cannot void an invoice that already has recorded payments; issue a credit note or refund.');
    }
    inv.status = 'VOID';
    inv.amountDueMinor = '0';
    inv.formattedAmountDue = formatMoney({ amountMinor: 0n, currency: inv.currency });
    inv.voidedAt = new Date().toISOString();
    inv.updatedAt = inv.voidedAt;
    return inv;
  }

  public markUncollectible(invoiceId: string): InvoiceRecord {
    const inv = this.invoices.get(invoiceId);
    if (!inv) throw new Error(`Invoice '${invoiceId}' not found.`);
    if (inv.status !== 'OPEN' && inv.status !== 'OVERDUE' && inv.status !== 'PARTIALLY_PAID') {
      throw new Error(`Cannot mark invoice '${inv.id}' uncollectible from status '${inv.status}'.`);
    }
    inv.status = 'UNCOLLECTIBLE';
    inv.updatedAt = new Date().toISOString();
    return inv;
  }

  public sweepOverdueInvoices(nowMs = Date.now()): InvoiceRecord[] {
    const transitioned: InvoiceRecord[] = [];
    for (const inv of this.invoices.values()) {
      if (
        (inv.status === 'OPEN' || inv.status === 'PARTIALLY_PAID') &&
        nowMs > Date.parse(inv.dueDate)
      ) {
        inv.status = 'OVERDUE';
        inv.remindersSent += 1;
        inv.lastReminderAt = new Date(nowMs).toISOString();
        inv.updatedAt = inv.lastReminderAt;
        transitioned.push(inv);
      }
    }
    return transitioned;
  }

  public getById(id: string): InvoiceRecord | undefined {
    return this.invoices.get(id);
  }

  public getByPublicToken(token: string): InvoiceRecord | undefined {
    const id = this.byToken.get(token);
    return id ? this.invoices.get(id) : undefined;
  }

  public list(businessId?: string): InvoiceRecord[] {
    const all = Array.from(this.invoices.values());
    return businessId ? all.filter((i) => i.businessId === businessId) : all;
  }

  public listCreditNotes(businessId?: string): CreditNoteRecord[] {
    const all = Array.from(this.creditNotes.values());
    return businessId ? all.filter((c) => c.businessId === businessId) : all;
  }
}

export const invoicingService = new InvoicingService();

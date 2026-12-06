import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import crypto from 'crypto';
import { LoomaPayPlatformService, loomaPayPlatform } from './platform';
import { LoomaTaxService } from './loomaTax';
import { RiskComplianceDisputesService } from './riskAndDisputes';
import { FxEngineService, parseRateStringToScaled } from './fx';
import {
  buildBusinessStatement,
  renderBusinessStatementCsv,
  renderBusinessStatementPdfBuffer,
  renderBusinessStatementXlsxBuffer,
  STATEMENT_TRANSACTION_CATEGORIES,
} from './businessStatements';
import { createLoomaPayApp } from '../app';

function buildTestPlatform() {
  const platform = new LoomaPayPlatformService({ seedDemoData: false });
  const regBiz = platform.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Ama Mensah',
    email: `ama.${Date.now()}.${Math.random().toString(16).slice(2)}@example.com`,
    password: 'StrongPassword#2026',
    phone: '+233240001122',
    countryCode: 'GH',
    defaultCurrency: 'USD',
    businessName: 'Looma Studio Ltd',
    industry: 'Retail & Commerce',
    annualRevenue: '$100,000–$499,999',
    employeeCount: '11–50',
  });

  const owner = regBiz.user;
  const biz = regBiz.business!;

  const { user: customer } = platform.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Kwame Boateng',
    email: `kwame.${Date.now()}.${Math.random().toString(16).slice(2)}@example.com`,
    password: 'StrongPassword#2026',
    phone: '+233249998877',
    countryCode: 'GH',
    defaultCurrency: 'USD',
  });

  const snap = platform.getFullPlatformSnapshot({ scopeForUser: false });
  const usdAcc = snap.accounts.find(
    (a) => a.ownerType === 'BUSINESS' && a.ownerId === biz.id && a.currency === 'USD'
  )!;

  const ghsAcc = platform.runAsUser(owner.id, () =>
    platform.createNewAccount({
      ownerType: 'BUSINESS',
      accountType: 'MERCHANT',
      currency: 'GHS',
      label: 'GHS Settlement Account',
    })
  );

  return { platform, owner, customer, biz, usdAcc, ghsAcc };
}

test('Business Statement derives Opening + Credits - Debits = Closing strictly from immutable ledger with FIFO payout reconciliation and multi-currency sections', async () => {
  const { platform, owner, biz, usdAcc, ghsAcc } = buildTestPlatform();
  const taxService = new LoomaTaxService();
  const disputesService = new RiskComplianceDisputesService();
  const fxService = new FxEngineService();

  platform.runAsUser(owner.id, () => {
    platform.updateBusinessSettings({
      businessId: biz.id,
      billingAddress: '14 Independence Avenue, Accra, Ghana',
    });
  });

  const now = new Date();
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const monthParam = `${year}-${month}`;

  const prevMonthDate = new Date(Date.UTC(year, now.getUTCMonth() - 1, 15, 10, 0, 0)).toISOString();
  const usdLedgerAccId = usdAcc.ledgerAccountId;
  const clearingUsd = platform.ledger
    .listAccounts()
    .find((a) => a.isSystemAccount && a.currency === 'USD' && a.code.includes('CLEARING'))!;
  const feeUsd = platform.ledger
    .listAccounts()
    .find((a) => a.isSystemAccount && a.currency === 'USD' && a.code.includes('FEE'))!;

  // 1. Pre-period inflow in USD (last month) to verify Opening Balance rolls forward cleanly
  const preIntent = platform.runAsUser(owner.id, () =>
    platform.createPaymentIntent({
      merchantBusinessId: biz.id,
      amountMinor: 10000n, // $100.00 gross -> $1.50 fee -> $98.50 net
      currency: 'USD',
      description: 'Pre-period SaaS License',
      customerName: 'Early Customer',
      customerEmail: 'early@example.com',
    })
  );
  const preConfirm = platform.confirmPaymentIntent({
    paymentIntentId: preIntent.id,
    paymentMethod: 'CARD_3DS',
    payerIdentifier: '4242',
  });

  // Backdate the pre-period transaction & journal entry to prior month in test fixture
  const exported = platform.exportState();
  for (const e of exported.ledger.entries) {
    if (e.id === preConfirm.transaction!.journalEntryId) {
      e.postedAt = prevMonthDate;
    }
  }
  for (const [, t] of exported.transactions) {
    if (t.id === preConfirm.transaction!.id) {
      t.createdAt = prevMonthDate;
      t.postedAt = prevMonthDate;
    }
  }
  platform.hydrateState(exported);

  // 2. Current-month checkout payment #1 ($200.00) with formula-injection customer name test
  const intent1 = platform.runAsUser(owner.id, () =>
    platform.createPaymentIntent({
      merchantBusinessId: biz.id,
      amountMinor: 20000n,
      currency: 'USD',
      description: 'Enterprise Retainer',
      customerName: '=CMD("calc")',
      customerEmail: 'enterprise@example.com',
    })
  );
  const pay1 = platform.confirmPaymentIntent({
    paymentIntentId: intent1.id,
    paymentMethod: 'CARD_3DS',
    payerIdentifier: '4111',
  });

  // 3. Current-month checkout payment #2 ($82.00) and PARTIAL REFUND ($22.00)
  const intent2 = platform.runAsUser(owner.id, () =>
    platform.createPaymentIntent({
      merchantBusinessId: biz.id,
      amountMinor: 8200n,
      currency: 'USD',
      description: 'API Add-on Pack',
      customerName: 'Nadia Osei',
      customerEmail: 'nadia@example.com',
    })
  );
  platform.confirmPaymentIntent({
    paymentIntentId: intent2.id,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '0240001234',
  });
  platform.issuePartialOrFullRefund({
    paymentIntentId: intent2.id,
    refundAmountMinor: 2200n,
    reason: 'Partial seat reduction',
    actorId: owner.id,
  });

  // 4. Open dispute & resolve LOST (Chargeback $15.00 + $5.00 chargeback fee)
  const intent3 = platform.runAsUser(owner.id, () =>
    platform.createPaymentIntent({
      merchantBusinessId: biz.id,
      amountMinor: 5000n,
      currency: 'USD',
      description: 'Disputed Order',
      customerName: 'Dispute Payer',
      customerEmail: 'dispute@example.com',
    })
  );
  platform.confirmPaymentIntent({
    paymentIntentId: intent3.id,
    paymentMethod: 'CARD_3DS',
    payerIdentifier: '5500',
  });
  const dispute = disputesService.openDispute({
    platform,
    paymentIntentId: intent3.id,
    reason: 'FRAUDULENT',
    amountMinor: 1500n,
    chargebackFeeMinor: 500n,
  });
  disputesService.resolveDispute({ platform, disputeId: dispute.id, outcome: 'LOST' });

  // 5. Execute FX Conversion (USD -> GHS) using mock FxRateProvider
  fxService.setRateProvider({
    providerName: 'Central Bank Reference Feed',
    async getRate() {
      return {
        providerName: 'Central Bank Reference Feed',
        sourceCurrency: 'USD',
        destinationCurrency: 'GHS',
        midMarketRateScaled: parseRateStringToScaled('15.5000'),
        rateTimestamp: new Date().toISOString(),
      };
    },
  });
  const fxQuote = await fxService.createQuote({
    ownerId: owner.id,
    sourceCurrency: 'USD',
    destinationCurrency: 'GHS',
    sourceAmountMinor: 4000n, // $40.00 USD -> GHS
  });
  fxService.lockQuote(fxQuote.id, owner.id);
  fxService.executeConversion({
    platform,
    quoteId: fxQuote.id,
    sourceAccountId: usdAcc.id,
    destinationAccountId: ghsAcc.id,
    ownerId: owner.id,
  });

  // 6. Initiate USD Payout ($150.00) and verify FIFO Payment-to-Payout attribution
  const payout = platform.runAsUser(owner.id, () =>
    platform.initiatePayout({
      sourceAccountId: usdAcc.id,
      destinationType: 'BANK_ACCOUNT',
      destinationProvider: 'Mercury Treasury',
      destinationAccountMasked: '****8841',
      destinationName: 'Looma Studio USD Operating',
      amountMinor: 15000n,
    })
  );

  // 7. Record Looma Tax rule & committed transaction for Tax Summary section
  taxService.upsertTaxRule({
    countryCode: 'GH',
    taxName: 'Ghana Standard VAT',
    taxType: 'VAT',
    rateBps: 1500,
    productCategory: 'GENERAL',
    taxAuthority: 'Ghana Revenue Authority',
    providerCode: 'MANUAL_RULE',
  });
  await taxService.commitTaxTransaction({
    reference: pay1.transaction!.reference,
    countryCode: 'GH',
    currency: 'GHS',
    amountMinor: 10000n,
    businessId: biz.id,
  });

  // 8. Post direct ledger adjustment and processing fee entries
  platform.ledger.postJournalEntry({
    transactionId: `adj_${crypto.randomBytes(4).toString('hex')}`,
    currency: 'USD',
    description: 'Manual Billing Adjustment Credit',
    lines: [
      { ledgerAccountId: clearingUsd.id, direction: 'DEBIT', amountMinor: 300n, currency: 'USD', lineMemo: 'Adjustment clearing' },
      { ledgerAccountId: usdLedgerAccId, direction: 'CREDIT', amountMinor: 300n, currency: 'USD', lineMemo: 'Credit adjustment' },
    ],
  });
  platform.ledger.postJournalEntry({
    transactionId: `fee_${crypto.randomBytes(4).toString('hex')}`,
    currency: 'USD',
    description: 'Monthly Platform Processing Fee',
    lines: [
      { ledgerAccountId: usdLedgerAccId, direction: 'DEBIT', amountMinor: 100n, currency: 'USD', lineMemo: 'Processing fee' },
      { ledgerAccountId: feeUsd.id, direction: 'CREDIT', amountMinor: 100n, currency: 'USD', lineMemo: 'Fee revenue' },
    ],
  });

  const statement = buildBusinessStatement({
    platform,
    businessId: biz.id,
    reportType: 'MONTHLY',
    month: monthParam,
    currency: 'ALL',
    disputesService,
    fxService,
    taxService,
  });

  // Verify A. Header completeness
  assert.equal(statement.header.businessId, biz.id);
  assert.equal(statement.header.businessName, 'Looma Studio Ltd');
  assert.equal(statement.header.billingAddress, '14 Independence Avenue, Accra, Ghana');
  assert.equal(statement.header.accountCurrency, 'MULTI_CURRENCY');
  assert.ok(statement.header.currenciesCovered.includes('USD'));
  assert.ok(statement.header.currenciesCovered.includes('GHS'));
  assert.equal(statement.supportedCategories.length, 15);
  for (const cat of STATEMENT_TRANSACTION_CATEGORIES) {
    assert.ok(statement.supportedCategories.includes(cat));
  }

  // Verify B. USD Opening + Credits - Debits = Closing reconciliation & exact ledger parity
  const usdSummary = statement.currencySummaries.find((s) => s.currency === 'USD')!;
  assert.ok(usdSummary);
  assert.equal(usdSummary.openingBalanceMinor, '9850');
  assert.equal(usdSummary.reconciliation.reconciled, true);
  assert.equal(usdSummary.reconciliation.discrepancyMinor, '0');
  const expectedBalFromLedger = platform.ledger.getAccountBalance(usdAcc.ledgerAccountId).postedBalanceMinor.toString();
  assert.equal(usdSummary.closingBalanceMinor, expectedBalFromLedger);

  // Verify GHS Opening + Credits - Debits = Closing
  const ghsSummary = statement.currencySummaries.find((s) => s.currency === 'GHS')!;
  assert.ok(ghsSummary);
  assert.equal(ghsSummary.reconciliation.reconciled, true);

  // Verify Running Balance progression on USD rows
  const usdRows = statement.transactions.filter((r) => r.currency === 'USD');
  let checkRunning = BigInt(usdSummary.openingBalanceMinor);
  for (const row of usdRows) {
    checkRunning += BigInt(row.netLedgerImpactMinor);
    assert.equal(row.balanceAfterMinor, checkRunning.toString());
  }
  assert.equal(checkRunning.toString(), usdSummary.closingBalanceMinor);

  // Verify categories detected
  assert.ok(usdRows.some((r) => r.category === 'PARTIAL_REFUND'));
  assert.ok(usdRows.some((r) => r.category === 'CHARGEBACK'));
  assert.ok(usdRows.some((r) => r.category === 'CURRENCY_CONVERSION'));
  assert.ok(usdRows.some((r) => r.category === 'PAYOUT'));
  assert.ok(usdRows.some((r) => r.category === 'PROCESSING_FEE'));
  assert.ok(usdRows.some((r) => r.category === 'ADJUSTMENT'));

  // Verify Payment-to-Payout FIFO attribution
  const payoutGroup = statement.payoutReconciliation.find((p) => p.payoutId === payout.id)!;
  assert.ok(payoutGroup);
  assert.equal(payoutGroup.reconciled, true);
  assert.equal(payoutGroup.allocatedTotalMinor, '15000');
  assert.ok(payoutGroup.contributingPayments.length >= 2);

  // Verify Tax Summary section
  assert.equal(statement.taxSummary.taxTransactionsCount, 1);
  assert.equal(statement.taxSummary.rows[0].jurisdictionCode, 'GH');

  // Verify CSV export + formula injection neutralization + 20 columns
  const csv = renderBusinessStatementCsv(statement);
  assert.ok(csv.includes('Transaction ID,Ledger Entry #,Reference,Category,Customer Name'));
  assert.ok(csv.includes('Balance After Transaction,Refund Status,Status,Metadata'));
  assert.ok(csv.includes("'=CMD"));

  // Verify PDF export (%PDF-1.4)
  const pdf = renderBusinessStatementPdfBuffer(statement);
  assert.equal(pdf.subarray(0, 8).toString('utf8'), '%PDF-1.4');
  assert.ok(pdf.toString('utf8').includes('LOOMA PAY - BUSINESS FINANCIAL STATEMENT'));
  assert.ok(pdf.toString('utf8').includes('PAYMENT-TO-PAYOUT RECONCILIATION'));

  // Verify XLSX export (PKZIP signature + 4 sheets)
  const xlsx = renderBusinessStatementXlsxBuffer(statement);
  assert.equal(xlsx[0], 0x50);
  assert.equal(xlsx[1], 0x4b);
  assert.equal(xlsx[2], 0x03);
  assert.equal(xlsx[3], 0x04);
  const xlsxAscii = xlsx.toString('latin1');
  assert.ok(xlsxAscii.includes('xl/workbook.xml'));
  assert.ok(xlsxAscii.includes('xl/worksheets/sheet4.xml'));
});

test('Business Statements HTTP API enforces auth/RBAC, validates inputs, and serves JSON/CSV/PDF/XLSX exports', async () => {
  const regBiz = loomaPayPlatform.registerAccount({
    accountType: 'BUSINESS',
    fullName: 'Statement HTTP Owner',
    email: `stmt.http.owner.${Date.now()}.${Math.random().toString(16).slice(2)}@example.com`,
    password: 'StrongPassword#2026',
    phone: '+233245550011',
    countryCode: 'GH',
    defaultCurrency: 'GHS',
    businessName: 'Atlantic Commerce GH',
    industry: 'Retail & Commerce',
    annualRevenue: '$100,000–$499,999',
    employeeCount: '11–50',
  });
  const owner = regBiz.user;
  const biz = regBiz.business!;

  const { user: outsider } = loomaPayPlatform.registerAccount({
    accountType: 'PERSONAL',
    fullName: 'Outsider User',
    email: `stmt.http.outsider.${Date.now()}.${Math.random().toString(16).slice(2)}@example.com`,
    password: 'StrongPassword#2026',
    phone: '+233245550022',
    countryCode: 'GH',
    defaultCurrency: 'GHS',
  });

  loomaPayPlatform.runAsUser(owner.id, () => {
    loomaPayPlatform.updateBusinessSettings({
      businessId: biz.id,
      billingAddress: '88 Oxford Street, Osu, Accra',
    });
  });

  const intent = loomaPayPlatform.runAsUser(owner.id, () =>
    loomaPayPlatform.createPaymentIntent({
      merchantBusinessId: biz.id,
      amountMinor: 15000n,
      currency: 'GHS',
      description: 'Wholesale Shipment',
      customerName: 'Akosua Baidoo',
      customerEmail: 'akosua@example.com',
    })
  );
  loomaPayPlatform.confirmPaymentIntent({
    paymentIntentId: intent.id,
    paymentMethod: 'MTN_MOMO_GH',
    payerIdentifier: '0241112233',
  });

  const ownerSession = loomaPayPlatform.createSessionForUser(owner.id);
  const outsiderSession = loomaPayPlatform.createSessionForUser(outsider.id);

  const app = createLoomaPayApp({ autoPersist: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    // 1. Unauthenticated -> 401
    const unauth = await fetch(`${baseUrl}/v1/businesses/${biz.id}/statements`);
    assert.equal(unauth.status, 401);

    // 2. Outsider -> 403
    const forbidden = await fetch(`${baseUrl}/v1/businesses/${biz.id}/statements`, {
      headers: { Authorization: `Bearer ${outsiderSession}` },
    });
    assert.equal(forbidden.status, 403);

    // 3. Invalid custom range (startDate > endDate) -> 400
    const badRange = await fetch(
      `${baseUrl}/v1/businesses/${biz.id}/statements?reportType=CUSTOM&startDate=2026-12-10&endDate=2026-12-01`,
      { headers: { Authorization: `Bearer ${ownerSession}` } }
    );
    assert.equal(badRange.status, 400);

    // 4. Owner fetches statement JSON -> 200
    const okRes = await fetch(`${baseUrl}/v1/businesses/${biz.id}/statements?reportType=MONTHLY`, {
      headers: { Authorization: `Bearer ${ownerSession}` },
    });
    assert.equal(okRes.status, 200);
    const { statement } = (await okRes.json()) as any;
    assert.equal(statement.header.billingAddress, '88 Oxford Street, Osu, Accra');
    assert.equal(statement.currencySummaries[0].reconciliation.reconciled, true);
    assert.equal(statement.transactions.length >= 1, true);

    // 5. Export CSV, PDF, and XLSX
    const csvRes = await fetch(`${baseUrl}/v1/businesses/${biz.id}/statements/export.csv`, {
      headers: { Authorization: `Bearer ${ownerSession}` },
    });
    assert.equal(csvRes.status, 200);
    assert.ok((csvRes.headers.get('content-type') || '').includes('text/csv'));
    const csvBody = await csvRes.text();
    assert.ok(csvBody.includes('Akosua Baidoo'));

    const pdfRes = await fetch(`${baseUrl}/v1/businesses/${biz.id}/statements/export.pdf`, {
      headers: { Authorization: `Bearer ${ownerSession}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.ok((pdfRes.headers.get('content-type') || '').includes('application/pdf'));
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 8).toString('utf8'), '%PDF-1.4');

    const xlsxRes = await fetch(`${baseUrl}/v1/businesses/${biz.id}/statements/export.xlsx`, {
      headers: { Authorization: `Bearer ${ownerSession}` },
    });
    assert.equal(xlsxRes.status, 200);
    assert.ok(
      (xlsxRes.headers.get('content-type') || '').includes(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      )
    );
    const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
    assert.equal(xlsxBuf[0], 0x50);
    assert.equal(xlsxBuf[1], 0x4b);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

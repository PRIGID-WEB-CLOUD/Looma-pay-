import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LoomaTaxService,
  LOOMA_TAX_MODULES,
  LOOMA_TAX_LEVEL_RESPONSIBILITIES,
  listSupportedTaxJurisdictions,
  renderTaxInvoicePdfBuffer,
  renderWhtCertificatePdfBuffer,
  type TaxEnginePartnerAdapter,
  type TaxFilingPartnerAdapter,
} from './loomaTax.ts';

test('architecture exposes 3 governance levels and all 12 core Looma Tax modules', () => {
  assert.equal(LOOMA_TAX_LEVEL_RESPONSIBILITIES.length, 3);
  assert.equal(LOOMA_TAX_MODULES.length, 12);
});

test('listSupportedTaxJurisdictions includes 54 African countries plus America (US) and Europe (EU, GB)', () => {
  const jurisdictions = listSupportedTaxJurisdictions();
  const africa = jurisdictions.filter((j) => j.regionGroup === 'AFRICA');
  const america = jurisdictions.filter((j) => j.code === 'US' && j.regionGroup === 'AMERICA');
  const europe = jurisdictions.filter((j) => j.regionGroup === 'EUROPE');

  assert.equal(africa.length, 54);
  assert.equal(america.length, 1);
  assert.ok(europe.some((j) => j.code === 'EU'));
  assert.ok(europe.some((j) => j.code === 'GB'));
});

test('calculateTax refuses unconfigured jurisdictions with zero silent fallback and records failed calculations & audit trail', async () => {
  const tax = new LoomaTaxService();
  await assert.rejects(
    () =>
      tax.calculateTax({
        countryCode: 'GH',
        currency: 'GHS',
        amountMinor: 10000n,
        businessId: 'biz_err_1',
      }),
    /TAX_JURISDICTION_NOT_CONFIGURED/
  );
  const failures = tax.listFailedCalculations('biz_err_1');
  assert.equal(failures.length, 1);
  assert.equal(failures[0].errorCode, 'TAX_JURISDICTION_NOT_CONFIGURED');
  assert.ok(tax.listAuditTrail().some((a) => a.eventType === 'CALCULATION_FAILED'));
});

test('Modules 1-3: Exclusive, inclusive, local subdivision, B2B reverse charge, and policy rounding modes work accurately', async () => {
  const tax = new LoomaTaxService();

  // Ghana VAT 15.00%
  tax.upsertTaxRule({
    countryCode: 'GH',
    taxName: 'Ghana Standard VAT',
    taxType: 'VAT',
    rateBps: 1500,
    productCategory: 'GENERAL',
    reverseChargeB2B: false,
    taxAuthority: 'Ghana Revenue Authority (GRA)',
  });

  // US California + San Francisco municipal SaaS tax
  tax.upsertTaxRule({
    countryCode: 'US',
    subdivisionCode: 'CA',
    localJurisdictionCode: 'SF',
    taxName: 'California + SF Local Sales Tax',
    taxType: 'SALES_TAX',
    rateBps: 863,
    productCategory: 'SAAS',
    reverseChargeB2B: false,
    taxAuthority: 'CDTFA',
  });

  // US California state-only SaaS tax 8.25%
  tax.upsertTaxRule({
    countryCode: 'US',
    subdivisionCode: 'CA',
    taxName: 'California State Sales Tax',
    taxType: 'SALES_TAX',
    rateBps: 825,
    productCategory: 'SAAS',
    reverseChargeB2B: false,
    taxAuthority: 'CDTFA',
  });

  // EU Cross-Border VAT 21.00% with B2B Reverse Charge
  tax.upsertTaxRule({
    countryCode: 'EU',
    taxName: 'EU VAT OSS',
    taxType: 'VAT',
    rateBps: 2100,
    productCategory: 'DIGITAL_SERVICES',
    reverseChargeB2B: true,
    taxAuthority: 'EU VAT OSS',
  });

  const ghCalc = await tax.calculateTax({
    countryCode: 'GH',
    currency: 'GHS',
    amountMinor: 10000n,
    taxBehavior: 'EXCLUSIVE',
  });
  assert.equal(ghCalc.taxMinor, '1500');
  assert.equal(ghCalc.totalMinor, '11500');

  const ghInclusive = await tax.calculateTax({
    countryCode: 'GH',
    currency: 'GHS',
    amountMinor: 11500n,
    taxBehavior: 'INCLUSIVE',
  });
  assert.equal(ghInclusive.subtotalMinor, '10000');
  assert.equal(ghInclusive.taxMinor, '1500');

  // Local jurisdiction override (SF) beats state-wide (CA)
  const usSfCalc = await tax.calculateTax({
    countryCode: 'US',
    subdivisionCode: 'CA',
    localJurisdictionCode: 'SF',
    currency: 'USD',
    amountMinor: 10000n,
    productCategory: 'SAAS',
  });
  assert.equal(usSfCalc.taxMinor, '863');

  // HALF_EVEN rounding mode policy test on 250 bps (2.5%) on 100 minor -> 2.5 -> rounds to 2 (even)
  tax.upsertTaxRule({
    countryCode: 'KE',
    taxName: 'Kenya Levy',
    taxType: 'LEVY',
    rateBps: 250,
    productCategory: 'GENERAL',
    taxAuthority: 'KRA',
  });
  tax.updatePolicy({ roundingMode: 'HALF_EVEN' }, 'dev_1', 'LEVEL_1_DEV');
  const keEven = await tax.calculateTax({
    countryCode: 'KE',
    currency: 'KES',
    amountMinor: 100n,
  });
  assert.equal(keEven.taxMinor, '2');

  // EU B2B Reverse Charge
  const euB2b = await tax.calculateTax({
    countryCode: 'EU',
    currency: 'EUR',
    amountMinor: 50000n,
    productCategory: 'DIGITAL_SERVICES',
    customerTaxId: 'DE123456789',
  });
  assert.equal(euB2b.reverseChargeApplied, true);
  assert.equal(euB2b.appliedRateBps, 0);
  assert.equal(euB2b.taxMinor, '0');
});

test('Modules 4, 5, 8, 9: Tax Invoices & Credit Notes + PDF, Period Reports + CSV, Exemptions, WHT Engine + PDF', async () => {
  const tax = new LoomaTaxService();
  tax.upsertTaxRule({
    countryCode: 'GH',
    taxName: 'Ghana VAT',
    taxType: 'VAT',
    rateBps: 1500,
    productCategory: 'GENERAL',
    taxAuthority: 'GRA',
  });

  // Module 4: Issue multi-line Tax Invoice & render PDF
  const inv = await tax.createTaxInvoice({
    businessId: 'biz_1',
    issuerName: 'Accra Cloud Ltd',
    issuerTaxId: 'TIN99887766',
    customerName: 'Kumasi Logistics',
    customerEmail: 'ap@kumasi.example',
    countryCode: 'GH',
    currency: 'GHS',
    items: [{ description: 'Platform Settlement Fee', quantity: 2, unitAmountMinor: 5000n }],
    actorUserId: 'usr_1',
  });
  assert.equal(inv.subtotalMinor, '10000');
  assert.equal(inv.taxMinor, '1500');
  assert.equal(inv.totalMinor, '11500');

  const invPdf = renderTaxInvoicePdfBuffer(inv);
  assert.ok(invPdf.toString('utf8').startsWith('%PDF-1.4'));
  assert.ok(invPdf.toString('utf8').includes(inv.invoiceNumber));

  // Issue Credit Note -> credits invoice & reverses linked tax transaction
  const cn = tax.issueTaxCreditNote({ invoiceId: inv.id, businessId: 'biz_1', reason: 'Duplicate billing' });
  assert.equal(cn.taxCreditedMinor, '1500');
  assert.equal(tax.getTaxInvoice(inv.id)?.status, 'CREDITED');
  assert.equal(tax.listTransactions('biz_1')[0].status, 'REVERSED');

  // Module 8: Tax Exemption submission & approval overrides tax rate to 0%
  const ex = tax.submitExemption({
    businessId: 'biz_1',
    countryCode: 'GH',
    exemptionReason: 'Export Zero-Rated Services',
    certificateNumber: 'GRA-EX-2026-01',
    evidenceReference: 'doc_gra_export_99',
    expiresAt: '2099-12-31',
    submittedByUserId: 'usr_1',
  });
  // Before approval, tax is still 15%
  const beforeApproval = await tax.calculateTax({
    businessId: 'biz_1',
    countryCode: 'GH',
    currency: 'GHS',
    amountMinor: 10000n,
  });
  assert.equal(beforeApproval.appliedRateBps, 1500);

  tax.reviewExemption({ exemptionId: ex.id, decision: 'APPROVED', reviewedByUserId: 'admin_1' });
  const afterApproval = await tax.calculateTax({
    businessId: 'biz_1',
    countryCode: 'GH',
    currency: 'GHS',
    amountMinor: 10000n,
  });
  assert.equal(afterApproval.exemptionApplied, true);
  assert.equal(afterApproval.appliedRateBps, 0);
  assert.equal(afterApproval.taxMinor, '0');

  // Module 9: WHT refuses when unconfigured, computes & generates PDF when configured
  assert.throws(
    () =>
      tax.calculateAndIssueWhtCertificate({
        businessId: 'biz_1',
        vendorName: 'Osei Consulting',
        vendorTaxId: 'P009988776',
        countryCode: 'GH',
        incomeType: 'CONSULTING',
        currency: 'GHS',
        grossAmountMinor: 100000n,
      }),
    /WHT_RULE_NOT_CONFIGURED/
  );

  tax.upsertWhtRule({
    countryCode: 'GH',
    incomeType: 'CONSULTING',
    taxName: 'Ghana Resident Services WHT',
    rateBps: 750,
    taxAuthority: 'GRA',
  });
  const cert = tax.calculateAndIssueWhtCertificate({
    businessId: 'biz_1',
    vendorName: 'Osei Consulting',
    vendorTaxId: 'P009988776',
    countryCode: 'GH',
    incomeType: 'CONSULTING',
    currency: 'GHS',
    grossAmountMinor: 100000n,
    paymentReference: 'PAY-CON-1',
  });
  assert.equal(cert.whtAmountMinor, '7500');
  assert.equal(cert.netPayableMinor, '92500');

  const whtPdf = renderWhtCertificatePdfBuffer(cert);
  assert.ok(whtPdf.toString('utf8').startsWith('%PDF-1.4'));
  assert.ok(whtPdf.toString('utf8').includes(cert.certificateNumber));

  // Module 5: Quarterly report & formula-safe CSV export
  const qReport = tax.getPeriodTaxReport({ businessId: 'biz_1', period: 'QUARTERLY' });
  assert.ok(qReport.rows.length >= 1);
  const csv = tax.exportTaxReportCsv('biz_1', 'QUARTERLY');
  assert.ok(csv.includes('PERIOD_SUMMARY'));
  assert.ok(csv.includes('TAX_TRANSACTION'));
});

test('Modules 6, 7, 10, 11, 12: Provider env-var bindings, Reconciliation, Calendar alerts, Electronic Filing, and State Round-Trip', async () => {
  const tax = new LoomaTaxService();
  tax.upsertTaxRule({
    countryCode: 'GB',
    taxName: 'UK VAT',
    taxType: 'VAT',
    rateBps: 2000,
    taxAuthority: 'HMRC',
  });

  // Module 6: Provider env-var binding (SSRF & raw secret guardrails)
  assert.throws(
    () =>
      tax.configureProviderIntegration({
        providerCode: 'GRA_EVAT',
        displayName: 'GRA E-VAT',
        environment: 'SANDBOX',
        endpointUrl: 'http://127.0.0.1:9000/tax',
        credentialEnvVarName: 'GRA_EVAT_KEY',
      }),
    /https:\/\//
  );
  assert.throws(
    () =>
      tax.configureProviderIntegration({
        providerCode: 'GRA_EVAT',
        displayName: 'GRA E-VAT',
        environment: 'SANDBOX',
        endpointUrl: 'https://evat.gra.gov.gh/api',
        credentialEnvVarName: 'sk_live_secret_value_not_env_name',
      }),
    /uppercase environment variable/
  );

  tax.configureProviderIntegration({
    providerCode: 'GRA_EVAT',
    displayName: 'GRA E-VAT API',
    environment: 'SANDBOX',
    endpointUrl: 'https://evat.gra.gov.gh/api',
    credentialEnvVarName: 'GRA_EVAT_API_KEY',
  });
  assert.throws(() => tax.verifyProviderIntegration('GRA_EVAT', {}), /BLOCKED_BY_PROVIDER/);
  const verified = tax.verifyProviderIntegration('GRA_EVAT', { GRA_EVAT_API_KEY: 'configured_ref' });
  assert.equal(verified.lastCheckStatus, 'VERIFIED');

  // Level 1 Tax Webhook registration
  const wh = tax.configureTaxWebhook({
    url: 'https://hooks.merchant.example/looma-tax',
    subscribedEvents: ['tax.committed', 'tax.filing_submitted'],
    secretEnvVarName: 'TAX_WEBHOOK_SECRET',
    actorUserId: 'dev_1',
  });
  assert.equal(wh.active, true);

  // Module 10: Reconciliation detects UNCOMMITTED_TAX variance vs MATCHED
  await tax.commitTaxTransaction({
    businessId: 'biz_rec',
    countryCode: 'GB',
    currency: 'GBP',
    amountMinor: 10000n,
    reference: 'PAY-REC-MATCH',
  });
  const recRun = tax.runTaxReconciliation({
    businessId: 'biz_rec',
    paymentIntents: [
      { id: 'pi_1', reference: 'PAY-REC-MATCH', merchantBusinessId: 'biz_rec', status: 'SUCCEEDED', amountMinor: '12000', currency: 'GBP' },
      { id: 'pi_2', reference: 'PAY-REC-MISSING', merchantBusinessId: 'biz_rec', status: 'SUCCEEDED', amountMinor: '5000', currency: 'GBP' },
    ],
  });
  assert.equal(recRun.matchedCount, 1);
  assert.equal(recRun.varianceCount, 1);
  assert.equal(recRun.status, 'VARIANCES_FOUND');

  // Module 11: Calendar & Notifications
  tax.upsertCalendarDeadline({
    countryCode: 'GB',
    filingType: 'MONTHLY_VAT_RETURN',
    frequency: 'MONTHLY',
    dueDate: '2026-12-10',
    authority: 'HMRC',
  });
  tax.upsertCalendarDeadline({
    countryCode: 'GB',
    filingType: 'QUARTERLY_WHT_REMITTANCE',
    frequency: 'QUARTERLY',
    dueDate: '2026-11-30',
    authority: 'HMRC',
  });
  const alerts = tax.evaluateCalendarNotifications({ asOfDate: '2026-12-05', warnWithinDays: 10 });
  assert.equal(alerts[0].severity, 'OVERDUE');
  assert.equal(alerts[1].severity, 'DUE_SOON');

  // Module 12: Electronic Filing blocks explicitly without adapter, submits cleanly when mounted
  await assert.rejects(
    () =>
      tax.submitElectronicFiling({
        businessId: 'biz_rec',
        countryCode: 'GB',
        filingType: 'MONTHLY_VAT_RETURN',
        periodLabel: '2026-12',
        taxAuthority: 'HMRC',
        currency: 'GBP',
        submittedByUserId: 'admin_1',
      }),
    /BLOCKED_BY_PROVIDER/
  );

  const mockFilingAdapter: TaxFilingPartnerAdapter = {
    providerCode: 'AVALARA',
    async submitFiling() {
      return { externalFilingId: 'hmrc_vat_901', acceptedAt: '2026-12-06T00:00:00Z' };
    },
  };
  tax.setFilingAdapter(mockFilingAdapter);
  const filed = await tax.submitElectronicFiling({
    businessId: 'biz_rec',
    countryCode: 'GB',
    filingType: 'MONTHLY_VAT_RETURN',
    periodLabel: '2026-12',
    taxAuthority: 'HMRC',
    currency: 'GBP',
    submittedByUserId: 'admin_1',
  });
  assert.equal(filed.status, 'SUBMITTED');
  assert.equal(filed.externalFilingId, 'hmrc_vat_901');

  // Full exportState / hydrateState round-trip across all 12 modules
  const exported = tax.exportState();
  const restored = new LoomaTaxService();
  restored.hydrateState(exported);
  assert.equal(restored.listTaxRules().length, 1);
  assert.equal(restored.listProviderIntegrations().length, 1);
  assert.equal(restored.listTaxWebhooks().length, 1);
  assert.equal(restored.listCalendarDeadlines().length, 2);
  assert.equal(restored.listFilingSubmissions().length, 2);
  assert.equal(restored.listReconciliationRuns().length, 1);
  assert.ok(restored.listAuditTrail().length >= 5);
});

test('external TaxEnginePartnerAdapter integrates cleanly when configured', async () => {
  const tax = new LoomaTaxService();
  const mockAdapter: TaxEnginePartnerAdapter = {
    providerCode: 'STRIPE_TAX',
    async calculateTax() {
      return {
        taxName: 'New York City + State Sales Tax',
        taxType: 'SALES_TAX',
        rateBps: 888,
        taxAuthority: 'NY DTF',
        reverseChargeApplied: false,
        externalReference: 'stx_calc_9001',
      };
    },
  };
  tax.setPartnerAdapter(mockAdapter);
  assert.equal(tax.getProviderStatus().mode, 'EXTERNAL_ADAPTER_ACTIVE');

  const result = await tax.calculateTax({
    countryCode: 'US',
    subdivisionCode: 'NY',
    currency: 'USD',
    amountMinor: 10000n,
  });
  assert.equal(result.providerCode, 'STRIPE_TAX');
  assert.equal(result.taxMinor, '888');
  assert.equal(result.externalReference, 'stx_calc_9001');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { loomaPayPlatform } from './platform';
import { createLoomaPayApp } from '../app';
import { loomaTaxService } from './loomaTax';
import { settlementAccountsService } from './settlementAccounts';

async function readJson(res: globalThis.Response) {
  return (await res.json()) as any;
}

test('HTTP API: Looma Tax & Settlement Accounts end-to-end RBAC, zero-fallback errors, and persistence round-trip', async () => {
  const prevPlatform = loomaPayPlatform.exportState();
  const prevTax = loomaTaxService.exportState();
  const prevSettlement = settlementAccountsService.exportState();

  loomaTaxService.hydrateState({ rules: [], transactions: [] });
  settlementAccountsService.hydrateState({ accounts: [], routes: [] });
  loomaTaxService.setPartnerAdapter(null);
  settlementAccountsService.setPartnerAdapter(null);

  const app = createLoomaPayApp({ autoPersist: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Register Business user (adminRole: NONE) and an Admin user (promoted in state for RBAC testing)
    const bizRegRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'BUSINESS',
        fullName: 'Kofi Tax Merchant',
        email: `kofi.tax.${Date.now()}@example.com`,
        password: 'StrongPassword2026!',
        defaultCurrency: 'GHS',
        countryCode: 'GH',
        businessName: 'Accra Tax Retail Ltd',
        industry: 'Retail & Commerce',
        annualRevenue: '$50,000–$99,999',
        employeeCount: '2–5',
      }),
    });
    assert.equal(bizRegRes.status, 201);
    const bizReg = await readJson(bizRegRes);
    const bizToken: string = bizReg.token;

    const adminEmail = `admin.treasury.${Date.now()}@looma.com`;
    const adminRegRes = await fetch(`${baseUrl}/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        accountType: 'BUSINESS',
        fullName: 'Ama Treasury Admin',
        email: adminEmail,
        password: 'StrongPassword2026!',
        defaultCurrency: 'USD',
        countryCode: 'US',
        businessName: 'Looma Treasury Ops',
        industry: 'Software & SaaS',
        annualRevenue: '$100,000–$499,999',
        employeeCount: '11–50',
      }),
    });
    assert.equal(adminRegRes.status, 201);
    const adminReg = await readJson(adminRegRes);
    const adminUserId: string = adminReg.user.id;

    // Grant adminRole in platform state for this admin fixture
    const exported = loomaPayPlatform.exportState();
    const adminEntry = exported.users.find(([id]) => id === adminUserId);
    assert.ok(adminEntry);
    adminEntry[1].adminRole = 'SUPER_AUDITOR';
    loomaPayPlatform.hydrateState(exported);

    const adminLoginRes = await fetch(`${baseUrl}/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: 'StrongPassword2026!' }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminLogin = await readJson(adminLoginRes);
    const adminToken: string = adminLogin.token;

    const bizHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${bizToken}`,
    };
    const adminHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    };

    // 2. Tax jurisdictions list covers 54 Africa + US + EU + GB
    const jurRes = await fetch(`${baseUrl}/v1/tax/jurisdictions`);
    assert.equal(jurRes.status, 200);
    const jurData = await readJson(jurRes);
    assert.ok(jurData.count >= 56);
    assert.ok(jurData.jurisdictions.some((j: any) => j.code === 'GH' && j.regionGroup === 'AFRICA'));
    assert.ok(jurData.jurisdictions.some((j: any) => j.code === 'US' && j.regionGroup === 'AMERICA'));
    assert.ok(jurData.jurisdictions.some((j: any) => j.code === 'EU' && j.regionGroup === 'EUROPE'));

    // 3. RBAC: Business user cannot configure tax rules or access Settlement Accounts
    const bizRuleAttempt = await fetch(`${baseUrl}/v1/tax/rules`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        taxName: 'Ghana VAT',
        taxType: 'VAT',
        rateBps: 1500,
        taxAuthority: 'GRA',
      }),
    });
    assert.equal(bizRuleAttempt.status, 403);

    const bizSettlementAttempt = await fetch(`${baseUrl}/v1/settlement-accounts`, {
      headers: { Authorization: `Bearer ${bizToken}` },
    });
    assert.equal(bizSettlementAttempt.status, 403);

    // 4. Unconfigured tax calculation fails explicitly with 422 TAX_JURISDICTION_NOT_CONFIGURED
    const unconfiguredCalc = await fetch(`${baseUrl}/v1/tax/calculate`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        countryCode: 'NG',
        currency: 'NGN',
        amountMinor: '10000',
      }),
    });
    assert.equal(unconfiguredCalc.status, 422);
    const unconfiguredCalcBody = await readJson(unconfiguredCalc);
    assert.match(unconfiguredCalcBody.error, /TAX_JURISDICTION_NOT_CONFIGURED/);

    // 5. Admin creates Ghana VAT rule (15%) & US-CA Sales Tax (8.25%)
    const ghRuleRes = await fetch(`${baseUrl}/v1/tax/rules`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        taxName: 'Ghana Standard VAT',
        taxType: 'VAT',
        rateBps: 1500,
        productCategory: 'GENERAL',
        taxAuthority: 'Ghana Revenue Authority',
        providerCode: 'GRA_EVAT',
      }),
    });
    assert.equal(ghRuleRes.status, 201);
    const ghRule = (await readJson(ghRuleRes)).rule;

    const usCaRuleRes = await fetch(`${baseUrl}/v1/tax/rules`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        countryCode: 'US',
        subdivisionCode: 'CA',
        taxName: 'California Sales Tax',
        taxType: 'SALES_TAX',
        rateBps: 825,
        productCategory: 'DIGITAL_SERVICES',
        taxAuthority: 'CDTFA',
        providerCode: 'STRIPE_TAX',
      }),
    });
    assert.equal(usCaRuleRes.status, 201);

    // 6. Business calculates, commits, reports, and reverses a tax transaction
    const calcRes = await fetch(`${baseUrl}/v1/tax/calculate`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        currency: 'GHS',
        amountMinor: '20000',
        taxBehavior: 'EXCLUSIVE',
      }),
    });
    assert.equal(calcRes.status, 200);
    const calcBody = await readJson(calcRes);
    assert.equal(calcBody.calculation.subtotalMinor, '20000');
    assert.equal(calcBody.calculation.taxMinor, '3000');
    assert.equal(calcBody.calculation.totalMinor, '23000');

    const commitRes = await fetch(`${baseUrl}/v1/tax/transactions`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        currency: 'GHS',
        amountMinor: '20000',
        reference: 'ORD-TAX-HTTP-01',
      }),
    });
    assert.equal(commitRes.status, 201);
    const committedTx = (await readJson(commitRes)).transaction;
    assert.equal(committedTx.status, 'COMMITTED');

    const reportRes = await fetch(`${baseUrl}/v1/tax/reports/liability`, {
      headers: { Authorization: `Bearer ${bizToken}` },
    });
    assert.equal(reportRes.status, 200);
    const reportBody = await readJson(reportRes);
    assert.equal(reportBody.jurisdictions.length, 1);
    assert.equal(reportBody.jurisdictions[0].netTaxLiabilityMinor, '3000');

    const reverseRes = await fetch(`${baseUrl}/v1/tax/transactions/${committedTx.id}/reverse`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({ reason: 'Order refunded' }),
    });
    assert.equal(reverseRes.status, 200);
    const reversedBody = await readJson(reverseRes);
    assert.equal(reversedBody.transaction.status, 'REVERSED');

    const toggleRuleRes = await fetch(`${baseUrl}/v1/tax/rules/${ghRule.id}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ active: false }),
    });
    assert.equal(toggleRuleRes.status, 200);
    assert.equal((await readJson(toggleRuleRes)).rule.active, false);

    // Reactivate Ghana VAT rule for invoice & exemption tests
    await fetch(`${baseUrl}/v1/tax/rules/${ghRule.id}/status`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ active: true }),
    });

    // 6b. Level 1 Developer config: policies, provider env-var binding, verify 503 block, tax webhook
    const policyPatch = await fetch(`${baseUrl}/v1/tax/policies`, {
      method: 'PATCH',
      headers: bizHeaders,
      body: JSON.stringify({ roundingMode: 'HALF_EVEN' }),
    });
    assert.equal(policyPatch.status, 200);
    assert.equal((await readJson(policyPatch)).policy.roundingMode, 'HALF_EVEN');

    const devProvRes = await fetch(`${baseUrl}/v1/tax/providers`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        providerCode: 'GRA_EVAT',
        displayName: 'GRA E-VAT',
        environment: 'SANDBOX',
        endpointUrl: 'https://evat.gra.gov.gh/api',
        credentialEnvVarName: 'GRA_EVAT_MISSING_KEY',
      }),
    });
    assert.equal(devProvRes.status, 201);

    const verifyProvRes = await fetch(`${baseUrl}/v1/tax/providers/GRA_EVAT/verify`, {
      method: 'POST',
      headers: bizHeaders,
    });
    assert.equal(verifyProvRes.status, 503);
    assert.match((await readJson(verifyProvRes)).error, /BLOCKED_BY_PROVIDER/);

    const whRes = await fetch(`${baseUrl}/v1/tax/webhooks`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        url: 'https://hooks.accra.example/tax',
        subscribedEvents: ['tax.committed', 'tax.invoice_issued'],
        secretEnvVarName: 'LOOMA_TAX_WH_SECRET',
      }),
    });
    assert.equal(whRes.status, 201);

    // 6c. Level 3 Tax Invoice + PDF + Credit Note + Period Summary & CSV
    const invRes = await fetch(`${baseUrl}/v1/tax/invoices`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        customerName: 'Kumasi Retail Co',
        countryCode: 'GH',
        currency: 'GHS',
        items: [{ description: 'SaaS Terminal', quantity: 1, unitAmountMinor: '10000' }],
      }),
    });
    assert.equal(invRes.status, 201);
    const createdInv = (await readJson(invRes)).invoice;
    assert.equal(createdInv.taxMinor, '1500');

    const invPdfRes = await fetch(`${baseUrl}/v1/tax/invoices/${createdInv.id}/pdf`, {
      headers: { Authorization: `Bearer ${bizToken}` },
    });
    assert.equal(invPdfRes.status, 200);
    assert.match(invPdfRes.headers.get('content-type') || '', /application\/pdf/);
    const invPdfBytes = await invPdfRes.text();
    assert.ok(invPdfBytes.startsWith('%PDF-1.4'));

    const cnRes = await fetch(`${baseUrl}/v1/tax/invoices/${createdInv.id}/credit-notes`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({ reason: 'Returned terminal' }),
    });
    assert.equal(cnRes.status, 201);

    const periodRes = await fetch(`${baseUrl}/v1/tax/reports/summary?period=QUARTERLY`, {
      headers: { Authorization: `Bearer ${bizToken}` },
    });
    assert.equal(periodRes.status, 200);

    const csvRes = await fetch(`${baseUrl}/v1/tax/reports/export.csv?period=QUARTERLY`, {
      headers: { Authorization: `Bearer ${bizToken}` },
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/);

    // 6d. Exemptions (Business submits -> 403 for Business self-approve -> Admin approves -> 0% calc)
    const exSubmit = await fetch(`${baseUrl}/v1/tax/exemptions`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        exemptionReason: 'Diplomatic Export Exemption',
        certificateNumber: 'GRA-DIP-2026',
        evidenceReference: 'doc_dip_01',
      }),
    });
    assert.equal(exSubmit.status, 201);
    const exemptionId = (await readJson(exSubmit)).exemption.id;

    const bizApproveAttempt = await fetch(`${baseUrl}/v1/tax/exemptions/${exemptionId}/review`, {
      method: 'PATCH',
      headers: bizHeaders,
      body: JSON.stringify({ decision: 'APPROVED' }),
    });
    assert.equal(bizApproveAttempt.status, 403);

    const adminApproveEx = await fetch(`${baseUrl}/v1/tax/exemptions/${exemptionId}/review`, {
      method: 'PATCH',
      headers: adminHeaders,
      body: JSON.stringify({ decision: 'APPROVED' }),
    });
    assert.equal(adminApproveEx.status, 200);

    const exemptCalcRes = await fetch(`${baseUrl}/v1/tax/calculate`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        currency: 'GHS',
        amountMinor: '10000',
      }),
    });
    assert.equal(exemptCalcRes.status, 200);
    const exemptCalc = (await readJson(exemptCalcRes)).calculation;
    assert.equal(exemptCalc.exemptionApplied, true);
    assert.equal(exemptCalc.taxMinor, '0');

    // 6e. WHT Engine (422 unconfigured -> Admin rule -> Business WHT certificate + PDF)
    const unconfWht = await fetch(`${baseUrl}/v1/tax/wht/certificates`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        vendorName: 'Accra Advisory',
        vendorTaxId: 'P00112233',
        countryCode: 'GH',
        incomeType: 'SERVICES',
        currency: 'GHS',
        grossAmountMinor: '50000',
      }),
    });
    assert.equal(unconfWht.status, 422);

    const whtRuleRes = await fetch(`${baseUrl}/v1/tax/wht/rules`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        incomeType: 'SERVICES',
        taxName: 'Ghana Services WHT',
        rateBps: 750,
        taxAuthority: 'GRA',
      }),
    });
    assert.equal(whtRuleRes.status, 201);

    const whtCertRes = await fetch(`${baseUrl}/v1/tax/wht/certificates`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        vendorName: 'Accra Advisory',
        vendorTaxId: 'P00112233',
        countryCode: 'GH',
        incomeType: 'SERVICES',
        currency: 'GHS',
        grossAmountMinor: '50000',
      }),
    });
    assert.equal(whtCertRes.status, 201);
    const whtCert = (await readJson(whtCertRes)).certificate;
    assert.equal(whtCert.whtAmountMinor, '3750');

    const whtPdfRes = await fetch(`${baseUrl}/v1/tax/wht/certificates/${whtCert.id}/pdf`, {
      headers: { Authorization: `Bearer ${bizToken}` },
    });
    assert.equal(whtPdfRes.status, 200);
    assert.ok((await whtPdfRes.text()).startsWith('%PDF-1.4'));

    // 6f. Reconciliation, Calendar, Electronic Filing 503 block, Failed Calcs & Audit Trail
    const recRunRes = await fetch(`${baseUrl}/v1/tax/reconciliations/run`, {
      method: 'POST',
      headers: bizHeaders,
    });
    assert.equal(recRunRes.status, 201);

    const calRes = await fetch(`${baseUrl}/v1/tax/calendar`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        filingType: 'MONTHLY_VAT_RETURN',
        frequency: 'MONTHLY',
        dueDate: '2026-12-15',
        authority: 'GRA',
      }),
    });
    assert.equal(calRes.status, 201);

    const notifRes = await fetch(`${baseUrl}/v1/tax/calendar/notifications?asOfDate=2026-12-05`, {
      headers: { Authorization: `Bearer ${bizToken}` },
    });
    assert.equal(notifRes.status, 200);
    assert.equal((await readJson(notifRes)).notifications.length, 1);

    const filingAttempt = await fetch(`${baseUrl}/v1/tax/filings`, {
      method: 'POST',
      headers: bizHeaders,
      body: JSON.stringify({
        countryCode: 'GH',
        filingType: 'MONTHLY_VAT_RETURN',
        periodLabel: '2026-12',
        taxAuthority: 'GRA',
        currency: 'GHS',
      }),
    });
    assert.equal(filingAttempt.status, 503);
    assert.match((await readJson(filingAttempt)).error, /BLOCKED_BY_PROVIDER/);

    const failedCalcsRes = await fetch(`${baseUrl}/v1/tax/failed-calculations`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(failedCalcsRes.status, 200);
    assert.ok((await readJson(failedCalcsRes)).failures.length >= 1);

    const auditRes = await fetch(`${baseUrl}/v1/tax/audit-trail`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditRes.status, 200);
    assert.ok((await readJson(auditRes)).events.length >= 5);

    // 7. Settlement Accounts: Markets, Pool registration (6 currency pools), strict unconfigured resolve -> 422, partner sync -> 503
    const marketsRes = await fetch(`${baseUrl}/v1/settlement-accounts/markets`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(marketsRes.status, 200);
    const marketsData = await readJson(marketsRes);
    assert.ok(marketsData.count >= 56);

    const poolsToRegister = [
      {
        poolCode: 'POOL_AFR_GHS',
        poolName: 'Ghana Safeguarded Clearing Pool',
        regionGroup: 'AFRICA',
        currency: 'GHS',
        safeguardingModel: 'LOCAL_PSP_POOL',
        railType: 'LOCAL_INSTANT',
        partnerBankName: 'Ecobank Ghana',
        accountIdentifier: '004192837465',
        routingOrIban: 'ECOCGHAC',
      },
      {
        poolCode: 'POOL_AFR_NGN',
        poolName: 'Nigeria NGN Pool',
        regionGroup: 'AFRICA',
        currency: 'NGN',
        safeguardingModel: 'LOCAL_PSP_POOL',
        railType: 'LOCAL_INSTANT',
        partnerBankName: 'Access Bank Nigeria',
        accountIdentifier: '1122334455',
      },
      {
        poolCode: 'POOL_AFR_KES',
        poolName: 'Kenya KES Pool',
        regionGroup: 'AFRICA',
        currency: 'KES',
        safeguardingModel: 'LOCAL_PSP_POOL',
        railType: 'LOCAL_INSTANT',
        partnerBankName: 'KCB Kenya',
        accountIdentifier: '9988776655',
      },
      {
        poolCode: 'POOL_US_USD',
        poolName: 'America USD FBO Pool',
        regionGroup: 'AMERICA',
        currency: 'USD',
        safeguardingModel: 'FBO_TRUST',
        railType: 'ACH',
        partnerBankName: 'Cross River Bank',
        accountIdentifier: '445566778899',
        routingOrIban: '021214891',
      },
      {
        poolCode: 'POOL_EU_EUR',
        poolName: 'Europe SEPA Safeguarding Pool',
        regionGroup: 'EUROPE',
        currency: 'EUR',
        safeguardingModel: 'FCA_EU_SAFEGUARDING',
        railType: 'SEPA',
        partnerBankName: 'Banking Circle SA',
        accountIdentifier: 'LU280019400644750000',
      },
      {
        poolCode: 'POOL_GB_GBP',
        poolName: 'UK FPS Safeguarding Pool',
        regionGroup: 'EUROPE',
        currency: 'GBP',
        safeguardingModel: 'FCA_EU_SAFEGUARDING',
        railType: 'FASTER_PAYMENTS',
        partnerBankName: 'ClearBank UK',
        accountIdentifier: 'GB29CLRB04060012345678',
      },
    ];

    const createdPools: Record<string, any> = {};
    for (const payload of poolsToRegister) {
      const r = await fetch(`${baseUrl}/v1/settlement-accounts`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify(payload),
      });
      assert.equal(r.status, 201);
      const created = (await readJson(r)).account;
      assert.ok(created.accountIdentifierMasked.includes('•'));
      createdPools[payload.poolCode] = created;
    }

    // Partner bank balance sync fails explicitly with 503 BLOCKED_BY_PROVIDER when unset
    const syncRes = await fetch(
      `${baseUrl}/v1/settlement-accounts/${createdPools.POOL_AFR_GHS.id}/sync-balance`,
      {
        method: 'POST',
        headers: adminHeaders,
      }
    );
    assert.equal(syncRes.status, 503);
    assert.match((await readJson(syncRes)).error, /BLOCKED_BY_PROVIDER/);

    // Route resolution for unconfigured country fails explicitly with 422
    const unconfiguredRouteRes = await fetch(
      `${baseUrl}/v1/settlement-accounts/routes/resolve?countryCode=KE&currency=KES`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(unconfiguredRouteRes.status, 422);

    // Assign routes for GH, US, EU
    for (const routeBody of [
      {
        countryCode: 'GH',
        currency: 'GHS',
        settlementAccountId: createdPools.POOL_AFR_GHS.id,
        railName: 'GhIPSS Instant Pay',
        settlementSchedule: 'T+0',
      },
      {
        countryCode: 'US',
        currency: 'USD',
        settlementAccountId: createdPools.POOL_US_USD.id,
        railName: 'ACH / Fedwire',
        settlementSchedule: 'T+1',
      },
      {
        countryCode: 'EU',
        currency: 'EUR',
        settlementAccountId: createdPools.POOL_EU_EUR.id,
        railName: 'SEPA Instant',
        settlementSchedule: 'T+0',
      },
    ]) {
      const routeRes = await fetch(`${baseUrl}/v1/settlement-accounts/routes`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify(routeBody),
      });
      assert.equal(routeRes.status, 201);
    }

    const resolveGhRes = await fetch(
      `${baseUrl}/v1/settlement-accounts/routes/resolve?countryCode=GH&currency=GHS`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    assert.equal(resolveGhRes.status, 200);
    assert.equal((await readJson(resolveGhRes)).settlementAccount.poolCode, 'POOL_AFR_GHS');

    // Record bank statement balance snapshot & verify parity endpoint
    const balRes = await fetch(
      `${baseUrl}/v1/settlement-accounts/${createdPools.POOL_US_USD.id}/balance`,
      {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          reportedBankBalanceMinor: '500000',
          statementReference: 'STMT-CRB-2026-12-05',
        }),
      }
    );
    assert.equal(balRes.status, 200);

    const parityRes = await fetch(`${baseUrl}/v1/settlement-accounts/parity`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(parityRes.status, 200);
    const parityData = await readJson(parityRes);
    const usdRow = parityData.rows.find((r: any) => r.currency === 'USD');
    assert.ok(usdRow);
    assert.equal(usdRow.reportedBankBalanceMinor, '500000');

    // 8. Export & re-hydrate persistence round-trip
    const savedTax = loomaTaxService.exportState();
    const savedSettlement = settlementAccountsService.exportState();
    loomaTaxService.hydrateState({ rules: [], transactions: [] });
    settlementAccountsService.hydrateState({ accounts: [], routes: [] });
    assert.equal(loomaTaxService.listTaxRules().length, 0);
    assert.equal(settlementAccountsService.listSettlementAccounts().length, 0);

    loomaTaxService.hydrateState(savedTax);
    settlementAccountsService.hydrateState(savedSettlement);
    assert.equal(loomaTaxService.listTaxRules().length, 2);
    assert.equal(loomaTaxService.listTransactions().length, 2);
    assert.equal(settlementAccountsService.listSettlementAccounts().length, 6);
    assert.equal(settlementAccountsService.listCountryRoutes().length, 3);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    loomaPayPlatform.hydrateState(prevPlatform);
    loomaTaxService.hydrateState(prevTax);
    settlementAccountsService.hydrateState(prevSettlement);
  }
});

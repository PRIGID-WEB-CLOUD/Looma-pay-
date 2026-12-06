import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SettlementAccountsService,
  listSettlementMarkets,
} from './settlementAccounts.ts';
import { LoomaPayPlatformService } from './platform.ts';

test('listSettlementMarkets derives 54 African countries plus America (US) and Europe (EU, GB)', () => {
  const markets = listSettlementMarkets();
  assert.equal(markets.filter((m) => m.regionGroup === 'AFRICA').length, 54);
  assert.ok(markets.some((m) => m.countryCode === 'US' && m.regionGroup === 'AMERICA'));
  assert.ok(markets.some((m) => m.countryCode === 'EU' && m.regionGroup === 'EUROPE'));
  assert.ok(markets.some((m) => m.countryCode === 'GB' && m.regionGroup === 'EUROPE'));
});

test('SettlementAccountsService registers 6 safeguarded pools, routes Africa/America/Europe, and rejects unconfigured routes', () => {
  const svc = new SettlementAccountsService();

  const poolDefs = [
    {
      poolCode: 'POOL_AFR_GHS',
      poolName: 'Africa Ghana Safeguard Pool',
      regionGroup: 'AFRICA' as const,
      currency: 'GHS',
      safeguardingModel: 'LOCAL_PSP_POOL' as const,
      railType: 'LOCAL_INSTANT' as const,
      partnerBankName: 'Ecobank Ghana Partner Custody',
      accountIdentifier: '14410023994821',
      routingOrIban: 'GHIPSS-ECO-01',
    },
    {
      poolCode: 'POOL_AFR_NGN',
      poolName: 'Africa Nigeria Safeguard Pool',
      regionGroup: 'AFRICA' as const,
      currency: 'NGN',
      safeguardingModel: 'LOCAL_PSP_POOL' as const,
      railType: 'LOCAL_INSTANT' as const,
      partnerBankName: 'Providus Bank Nigeria Settlement',
      accountIdentifier: '9981204501',
    },
    {
      poolCode: 'POOL_AFR_KES',
      poolName: 'Africa Kenya Safeguard Pool',
      regionGroup: 'AFRICA' as const,
      currency: 'KES',
      safeguardingModel: 'LOCAL_PSP_POOL' as const,
      railType: 'LOCAL_INSTANT' as const,
      partnerBankName: 'Stanbic Bank Kenya Custody',
      accountIdentifier: '010094827162',
    },
    {
      poolCode: 'POOL_US_USD',
      poolName: 'America USD FBO Trust Pool',
      regionGroup: 'AMERICA' as const,
      currency: 'USD',
      safeguardingModel: 'FBO_TRUST' as const,
      railType: 'ACH' as const,
      partnerBankName: 'Cross River Bank FBO',
      accountIdentifier: '440091827361',
      routingOrIban: '021214891',
    },
    {
      poolCode: 'POOL_EU_EUR',
      poolName: 'Europe EUR Safeguarding Pool',
      regionGroup: 'EUROPE' as const,
      currency: 'EUR',
      safeguardingModel: 'FCA_EU_SAFEGUARDING' as const,
      railType: 'SEPA' as const,
      partnerBankName: 'Banking Circle S.A.',
      accountIdentifier: 'LU897010000000918273',
      routingOrIban: 'BCIRLULL',
    },
    {
      poolCode: 'POOL_UK_GBP',
      poolName: 'Europe UK GBP Safeguarding Pool',
      regionGroup: 'EUROPE' as const,
      currency: 'GBP',
      safeguardingModel: 'FCA_EU_SAFEGUARDING' as const,
      railType: 'FASTER_PAYMENTS' as const,
      partnerBankName: 'ClearBank UK Safeguarding',
      accountIdentifier: '91827364',
      routingOrIban: '040060',
    },
  ];

  const created = poolDefs.map((p) => svc.registerSettlementAccount(p));
  assert.equal(created.length, 6);
  // Identifiers are always masked
  assert.equal(created[0].accountIdentifierMasked.endsWith('4821'), true);
  assert.equal(created[0].accountIdentifierMasked.includes('144100'), false);

  svc.upsertCountrySettlementRoute({
    countryCode: 'GH',
    currency: 'GHS',
    settlementAccountId: created[0].id,
    railName: 'GhIPSS Instant Pay',
    settlementSchedule: 'T+1',
  });
  svc.upsertCountrySettlementRoute({
    countryCode: 'US',
    currency: 'USD',
    settlementAccountId: created[3].id,
    railName: 'ACH / Fedwire',
    settlementSchedule: 'T+1',
  });
  svc.upsertCountrySettlementRoute({
    countryCode: 'EU',
    currency: 'EUR',
    settlementAccountId: created[4].id,
    railName: 'SEPA Instant',
    settlementSchedule: 'T+0',
  });

  const ghRoute = svc.resolveSettlementRoute({ countryCode: 'GH', currency: 'GHS' });
  assert.equal(ghRoute.settlementAccount.poolCode, 'POOL_AFR_GHS');
  assert.equal(ghRoute.route.railName, 'GhIPSS Instant Pay');

  // Unconfigured country strictly throws with zero silent fallback
  assert.throws(
    () => svc.resolveSettlementRoute({ countryCode: 'ZW', currency: 'USD' }),
    /SETTLEMENT_ROUTE_UNCONFIGURED/
  );

  // Pausing a pool blocks route resolution immediately
  svc.updateSettlementAccountStatus(created[3].id, 'PAUSED');
  assert.throws(
    () => svc.resolveSettlementRoute({ countryCode: 'US', currency: 'USD' }),
    /NO_ACTIVE_SETTLEMENT_POOL/
  );
});

test('evaluateSafeguardingParity detects MATCHED, SURPLUS, DEFICIT, and UNREPORTED against platform ledger', () => {
  const platform = new LoomaPayPlatformService({ seedDemoData: true });
  const svc = new SettlementAccountsService();

  const pool = svc.registerSettlementAccount({
    poolCode: 'POOL_GHS_PARITY',
    poolName: 'Ghana Custody Pool',
    regionGroup: 'AFRICA',
    currency: 'GHS',
    safeguardingModel: 'LOCAL_PSP_POOL',
    railType: 'LOCAL_INSTANT',
    partnerBankName: 'Test Partner Bank',
    accountIdentifier: '0011223344',
  });

  // Before any bank balance snapshot is recorded -> UNREPORTED
  let parity = svc.evaluateSafeguardingParity(platform);
  const ghsInitial = parity.rows.find((r) => r.currency === 'GHS');
  assert.equal(ghsInitial?.parityStatus, 'UNREPORTED');

  const expectedLiability = BigInt(ghsInitial!.ledgerLiabilityPlusPayableMinor);
  assert.ok(expectedLiability > 0n);

  // Record exact matching balance
  svc.recordBankBalanceSnapshot({
    accountId: pool.id,
    reportedBankBalanceMinor: expectedLiability,
    statementReference: 'STMT-MATCH-001',
  });
  assert.equal(svc.evaluateSafeguardingParity(platform).rows.find((r) => r.currency === 'GHS')?.parityStatus, 'MATCHED');

  // Record surplus
  svc.recordBankBalanceSnapshot({
    accountId: pool.id,
    reportedBankBalanceMinor: expectedLiability + 500n,
    statementReference: 'STMT-SURPLUS-002',
  });
  assert.equal(svc.evaluateSafeguardingParity(platform).rows.find((r) => r.currency === 'GHS')?.parityStatus, 'SURPLUS');

  // Record deficit
  svc.recordBankBalanceSnapshot({
    accountId: pool.id,
    reportedBankBalanceMinor: expectedLiability - 500n,
    statementReference: 'STMT-DEFICIT-003',
  });
  assert.equal(svc.evaluateSafeguardingParity(platform).rows.find((r) => r.currency === 'GHS')?.parityStatus, 'DEFICIT');

  // Persistence export / hydrate round-trip
  const restored = new SettlementAccountsService();
  restored.hydrateState(svc.exportState());
  assert.equal(restored.listSettlementAccounts().length, 1);
  assert.equal(restored.listSettlementAccounts()[0].bankStatementReference, 'STMT-DEFICIT-003');
});

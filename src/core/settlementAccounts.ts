// LOOMA PAY — Safeguarded Settlement Accounts & Global Cross-Border Routing Engine
// Orchestrates pooled/FBO/safeguarding settlement accounts across 54 African countries, America (US), and Europe (EU/GB),
// plus 1-to-1 safeguarding parity verification against the PostgreSQL double-entry ledger.
// Strict Zero-Fallback & Zero-Hardcoded-Bank Policy: All bank pools & country routes must be explicitly registered
// or supplied by a configured SettlementBankPartnerAdapter; unconfigured countries/pools fail explicitly.

import crypto from 'crypto';
import {
  formatExtendedMoney,
  isTransferCurrencySupported,
  SETTLEMENT_SUPPORTED_CURRENCIES,
} from './currencies.ts';
import { getSupportedCountries } from '../connect/directoryService.ts';
import type { LoomaPayPlatformService } from './platform.ts';
import { settlementsTreasuryService } from './settlements.ts';

export type SettlementRegionGroup = 'AFRICA' | 'AMERICA' | 'EUROPE';
export type SafeguardingModel = 'FBO_TRUST' | 'FCA_EU_SAFEGUARDING' | 'LOCAL_PSP_POOL';
export type SettlementRailType =
  | 'LOCAL_INSTANT'
  | 'ACH'
  | 'FEDWIRE'
  | 'SEPA'
  | 'FASTER_PAYMENTS'
  | 'SWIFT';
export type SettlementAccountStatus = 'ACTIVE' | 'PAUSED' | 'CLOSED';
export type SettlementSchedule = 'T+0' | 'T+1' | 'T+2' | 'WEEKLY';

export interface SettlementMarketEntry {
  countryCode: string;
  countryName: string;
  regionGroup: SettlementRegionGroup;
  defaultCurrency: string;
}

export interface SafeguardedSettlementAccountRecord {
  id: string;
  poolCode: string;
  poolName: string;
  regionGroup: SettlementRegionGroup;
  currency: string;
  safeguardingModel: SafeguardingModel;
  railType: SettlementRailType;
  partnerBankName: string;
  accountIdentifierMasked: string;
  routingOrIbanMasked: string | null;
  status: SettlementAccountStatus;
  reportedBankBalanceMinor: string | null;
  formattedReportedBankBalance: string | null;
  bankStatementReference: string | null;
  bankBalanceReportedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CountrySettlementRouteRecord {
  id: string;
  countryCode: string;
  countryName: string;
  regionGroup: SettlementRegionGroup;
  currency: string;
  settlementAccountId: string;
  railName: string;
  settlementSchedule: SettlementSchedule;
  active: boolean;
  updatedAt: string;
}

export interface SafeguardingParityRow {
  currency: string;
  poolCount: number;
  activePoolNames: string[];
  reportedBankBalanceMinor: string | null;
  formattedReportedBankBalance: string | null;
  ledgerLiabilityPlusPayableMinor: string;
  formattedLedgerLiabilityPlusPayable: string;
  deltaMinor: string | null;
  formattedDelta: string | null;
  parityStatus: 'MATCHED' | 'SURPLUS' | 'DEFICIT' | 'UNREPORTED';
}

export interface SettlementBankPartnerAdapter {
  readonly partnerCode: string;
  fetchPoolBalance(params: { poolCode: string; currency: string }): Promise<{
    balanceMinor: bigint;
    statementReference: string;
    reportedAt: string;
  }>;
}

export interface SerializedSettlementAccountsState {
  accounts: [string, SafeguardedSettlementAccountRecord][];
  routes: [string, CountrySettlementRouteRecord][];
}

const GLOBAL_CROSS_BORDER_MARKETS: readonly SettlementMarketEntry[] = [
  { countryCode: 'US', countryName: 'United States (America)', regionGroup: 'AMERICA', defaultCurrency: 'USD' },
  { countryCode: 'EU', countryName: 'European Union (Europe)', regionGroup: 'EUROPE', defaultCurrency: 'EUR' },
  { countryCode: 'GB', countryName: 'United Kingdom (Europe)', regionGroup: 'EUROPE', defaultCurrency: 'GBP' },
];

export function listSettlementMarkets(): SettlementMarketEntry[] {
  const africa: SettlementMarketEntry[] = getSupportedCountries().map((c) => ({
    countryCode: c.code,
    countryName: c.name,
    regionGroup: 'AFRICA',
    defaultCurrency: c.currency,
  }));
  const seen = new Set(africa.map((m) => m.countryCode));
  const combined = [...africa];
  for (const g of GLOBAL_CROSS_BORDER_MARKETS) {
    if (!seen.has(g.countryCode)) {
      combined.push(g);
      seen.add(g.countryCode);
    }
  }
  return combined.sort((a, b) => a.countryName.localeCompare(b.countryName));
}

function maskSensitiveIdentifier(raw: string): string {
  const cleaned = raw.trim();
  if (cleaned.length <= 4) return '••••';
  return `${'•'.repeat(Math.min(12, cleaned.length - 4))}${cleaned.slice(-4)}`;
}

export class SettlementAccountsService {
  private partnerAdapter: SettlementBankPartnerAdapter | null = null;
  private accounts = new Map<string, SafeguardedSettlementAccountRecord>();
  private routes = new Map<string, CountrySettlementRouteRecord>(); // key: `${countryCode}:${currency}`

  public setPartnerAdapter(adapter: SettlementBankPartnerAdapter | null): void {
    this.partnerAdapter = adapter;
  }

  public getStatusSummary() {
    const accounts = this.listSettlementAccounts();
    const activeAccounts = accounts.filter((a) => a.status === 'ACTIVE');
    const markets = listSettlementMarkets();
    const routedCountries = new Set(
      this.listCountryRoutes()
        .filter((r) => r.active)
        .map((r) => r.countryCode)
    );
    return {
      externalAdapterConfigured: Boolean(this.partnerAdapter),
      externalPartnerCode: this.partnerAdapter?.partnerCode || null,
      totalSettlementPools: accounts.length,
      activeSettlementPools: activeAccounts.length,
      supportedSettlementCurrencies: [...SETTLEMENT_SUPPORTED_CURRENCIES],
      totalMarkets: markets.length,
      africaMarketCount: markets.filter((m) => m.regionGroup === 'AFRICA').length,
      globalCrossBorderCount: markets.filter((m) => m.regionGroup !== 'AFRICA').length,
      configuredCountriesCount: routedCountries.size,
      poolsByRegion: {
        AFRICA: activeAccounts.filter((a) => a.regionGroup === 'AFRICA').length,
        AMERICA: activeAccounts.filter((a) => a.regionGroup === 'AMERICA').length,
        EUROPE: activeAccounts.filter((a) => a.regionGroup === 'EUROPE').length,
      },
    };
  }

  public registerSettlementAccount(params: {
    poolCode: string;
    poolName: string;
    regionGroup: SettlementRegionGroup;
    currency: string;
    safeguardingModel: SafeguardingModel;
    railType: SettlementRailType;
    partnerBankName: string;
    accountIdentifier: string;
    routingOrIban?: string;
  }): SafeguardedSettlementAccountRecord {
    const poolCode = params.poolCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
    if (poolCode.length < 3) {
      throw new Error('poolCode must be at least 3 alphanumeric characters.');
    }
    for (const existing of this.accounts.values()) {
      if (existing.poolCode === poolCode) {
        throw new Error(`Settlement pool code '${poolCode}' already exists.`);
      }
    }

    const poolName = params.poolName.trim();
    if (!poolName) throw new Error('poolName is required.');

    const currency = params.currency.trim().toUpperCase();
    if (!isTransferCurrencySupported(currency)) {
      throw new Error(`Unsupported settlement currency '${params.currency}'.`);
    }

    const partnerBankName = params.partnerBankName.trim();
    if (!partnerBankName) throw new Error('partnerBankName is required.');

    const accountIdentifier = params.accountIdentifier.trim();
    if (accountIdentifier.length < 4) {
      throw new Error('accountIdentifier must be at least 4 characters.');
    }

    const routingClean = params.routingOrIban?.trim();
    const now = new Date().toISOString();
    const record: SafeguardedSettlementAccountRecord = {
      id: `stla_${crypto.randomBytes(6).toString('hex')}`,
      poolCode,
      poolName,
      regionGroup: params.regionGroup,
      currency,
      safeguardingModel: params.safeguardingModel,
      railType: params.railType,
      partnerBankName,
      accountIdentifierMasked: maskSensitiveIdentifier(accountIdentifier),
      routingOrIbanMasked: routingClean ? maskSensitiveIdentifier(routingClean) : null,
      status: 'ACTIVE',
      reportedBankBalanceMinor: null,
      formattedReportedBankBalance: null,
      bankStatementReference: null,
      bankBalanceReportedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.accounts.set(record.id, record);
    return record;
  }

  public updateSettlementAccountStatus(
    accountId: string,
    status: SettlementAccountStatus
  ): SafeguardedSettlementAccountRecord {
    const account = this.accounts.get(accountId);
    if (!account) throw new Error(`Settlement account '${accountId}' not found.`);
    if (account.status === 'CLOSED' && status !== 'CLOSED') {
      throw new Error('Closed settlement accounts cannot be reopened.');
    }
    account.status = status;
    account.updatedAt = new Date().toISOString();
    return account;
  }

  public recordBankBalanceSnapshot(params: {
    accountId: string;
    reportedBankBalanceMinor: bigint;
    statementReference: string;
  }): SafeguardedSettlementAccountRecord {
    const account = this.accounts.get(params.accountId);
    if (!account) throw new Error(`Settlement account '${params.accountId}' not found.`);
    if (params.reportedBankBalanceMinor < 0n) {
      throw new Error('reportedBankBalanceMinor cannot be negative.');
    }
    const ref = params.statementReference.trim();
    if (!ref) throw new Error('statementReference is required.');

    const now = new Date().toISOString();
    account.reportedBankBalanceMinor = params.reportedBankBalanceMinor.toString();
    account.formattedReportedBankBalance = formatExtendedMoney(
      params.reportedBankBalanceMinor,
      account.currency
    );
    account.bankStatementReference = ref;
    account.bankBalanceReportedAt = now;
    account.updatedAt = now;
    return account;
  }

  public async syncPoolBalanceFromPartner(accountId: string): Promise<SafeguardedSettlementAccountRecord> {
    if (!this.partnerAdapter) {
      throw new Error(
        'BLOCKED_BY_PROVIDER: No SettlementBankPartnerAdapter is configured to pull live partner bank balances.'
      );
    }
    const account = this.accounts.get(accountId);
    if (!account) throw new Error(`Settlement account '${accountId}' not found.`);

    const res = await this.partnerAdapter.fetchPoolBalance({
      poolCode: account.poolCode,
      currency: account.currency,
    });
    return this.recordBankBalanceSnapshot({
      accountId: account.id,
      reportedBankBalanceMinor: res.balanceMinor,
      statementReference: res.statementReference,
    });
  }

  public listSettlementAccounts(): SafeguardedSettlementAccountRecord[] {
    return Array.from(this.accounts.values()).sort((a, b) =>
      `${a.regionGroup}:${a.currency}:${a.poolCode}`.localeCompare(
        `${b.regionGroup}:${b.currency}:${b.poolCode}`
      )
    );
  }

  public upsertCountrySettlementRoute(params: {
    countryCode: string;
    currency: string;
    settlementAccountId: string;
    railName: string;
    settlementSchedule?: SettlementSchedule;
    active?: boolean;
  }): CountrySettlementRouteRecord {
    const countryCode = params.countryCode.trim().toUpperCase();
    const markets = listSettlementMarkets();
    const market = markets.find((m) => m.countryCode === countryCode);
    if (!market) {
      throw new Error(
        `Country '${params.countryCode}' is outside supported settlement markets (54 African countries, America US, Europe EU/GB).`
      );
    }

    const currency = params.currency.trim().toUpperCase();
    if (!isTransferCurrencySupported(currency)) {
      throw new Error(`Unsupported settlement currency '${params.currency}'.`);
    }

    const pool = this.accounts.get(params.settlementAccountId);
    if (!pool) {
      throw new Error(`Settlement account '${params.settlementAccountId}' not found.`);
    }
    if (pool.status !== 'ACTIVE') {
      throw new Error(`Settlement account '${pool.poolCode}' is ${pool.status} and cannot accept active routes.`);
    }
    if (pool.currency !== currency) {
      throw new Error(
        `Currency mismatch: route currency (${currency}) must match settlement pool currency (${pool.currency}).`
      );
    }

    const railName = params.railName.trim();
    if (!railName) throw new Error('railName is required (e.g. GhIPSS, ACH, SEPA, NIP).');

    const key = `${countryCode}:${currency}`;
    const existing = this.routes.get(key);
    const record: CountrySettlementRouteRecord = {
      id: existing?.id || `strt_${crypto.randomBytes(6).toString('hex')}`,
      countryCode,
      countryName: market.countryName,
      regionGroup: market.regionGroup,
      currency,
      settlementAccountId: pool.id,
      railName,
      settlementSchedule: params.settlementSchedule || 'T+1',
      active: params.active !== false,
      updatedAt: new Date().toISOString(),
    };
    this.routes.set(key, record);
    return record;
  }

  public resolveSettlementRoute(params: {
    countryCode: string;
    currency: string;
  }): {
    route: CountrySettlementRouteRecord;
    settlementAccount: SafeguardedSettlementAccountRecord;
  } {
    const countryCode = params.countryCode.trim().toUpperCase();
    const currency = params.currency.trim().toUpperCase();
    const route = this.routes.get(`${countryCode}:${currency}`);
    if (!route || !route.active) {
      throw new Error(
        `SETTLEMENT_ROUTE_UNCONFIGURED: No active safeguarded settlement route configured for ${countryCode} (${currency}).`
      );
    }
    const pool = this.accounts.get(route.settlementAccountId);
    if (!pool || pool.status !== 'ACTIVE') {
      throw new Error(
        `NO_ACTIVE_SETTLEMENT_POOL: Routed settlement account '${route.settlementAccountId}' is missing or ${pool?.status || 'UNAVAILABLE'}.`
      );
    }
    return { route, settlementAccount: pool };
  }

  public listCountryRoutes(): CountrySettlementRouteRecord[] {
    return Array.from(this.routes.values()).sort((a, b) =>
      `${a.countryName}:${a.currency}`.localeCompare(`${b.countryName}:${b.currency}`)
    );
  }

  public listCountrySettlementCoverage() {
    const routesByCountry = new Map<string, CountrySettlementRouteRecord[]>();
    for (const r of this.routes.values()) {
      if (!r.active) continue;
      const list = routesByCountry.get(r.countryCode) || [];
      list.push(r);
      routesByCountry.set(r.countryCode, list);
    }

    return listSettlementMarkets().map((m) => {
      const routes = routesByCountry.get(m.countryCode) || [];
      return {
        ...m,
        configured: routes.length > 0,
        routes: routes.map((r) => {
          const pool = this.accounts.get(r.settlementAccountId);
          return {
            id: r.id,
            currency: r.currency,
            railName: r.railName,
            settlementSchedule: r.settlementSchedule,
            settlementAccountId: r.settlementAccountId,
            poolCode: pool?.poolCode || null,
            poolName: pool?.poolName || null,
            partnerBankName: pool?.partnerBankName || null,
          };
        }),
      };
    });
  }

  public evaluateSafeguardingParity(platform: LoomaPayPlatformService): {
    generatedAt: string;
    rows: SafeguardingParityRow[];
  } {
    const treasury = settlementsTreasuryService.getTreasuryLiquiditySummary(platform);
    const ledgerByCurrency = new Map<string, bigint>();
    for (const row of treasury.currencies) {
      const total = BigInt(row.customerLiabilityMinor) + BigInt(row.settlementPayableMinor);
      ledgerByCurrency.set(row.currency, total);
    }

    const activeByCurrency = new Map<string, SafeguardedSettlementAccountRecord[]>();
    for (const acc of this.accounts.values()) {
      if (acc.status === 'CLOSED') continue;
      const list = activeByCurrency.get(acc.currency) || [];
      list.push(acc);
      activeByCurrency.set(acc.currency, list);
    }

    const currencies = Array.from(
      new Set([...ledgerByCurrency.keys(), ...activeByCurrency.keys()])
    ).sort();

    const rows: SafeguardingParityRow[] = currencies.map((currency) => {
      const pools = activeByCurrency.get(currency) || [];
      const ledgerTotal = ledgerByCurrency.get(currency) || 0n;
      const poolsWithReports = pools.filter((p) => p.reportedBankBalanceMinor !== null);

      let reportedSum: bigint | null = null;
      let delta: bigint | null = null;
      let parityStatus: SafeguardingParityRow['parityStatus'] = 'UNREPORTED';

      if (poolsWithReports.length > 0) {
        reportedSum = poolsWithReports.reduce(
          (acc, p) => acc + BigInt(p.reportedBankBalanceMinor!),
          0n
        );
        delta = reportedSum - ledgerTotal;
        if (delta === 0n) parityStatus = 'MATCHED';
        else if (delta > 0n) parityStatus = 'SURPLUS';
        else parityStatus = 'DEFICIT';
      }

      return {
        currency,
        poolCount: pools.length,
        activePoolNames: pools.map((p) => p.poolName),
        reportedBankBalanceMinor: reportedSum !== null ? reportedSum.toString() : null,
        formattedReportedBankBalance:
          reportedSum !== null ? formatExtendedMoney(reportedSum, currency) : null,
        ledgerLiabilityPlusPayableMinor: ledgerTotal.toString(),
        formattedLedgerLiabilityPlusPayable: formatExtendedMoney(ledgerTotal, currency),
        deltaMinor: delta !== null ? delta.toString() : null,
        formattedDelta: delta !== null ? formatExtendedMoney(delta, currency) : null,
        parityStatus,
      };
    });

    return {
      generatedAt: new Date().toISOString(),
      rows,
    };
  }

  public exportState(): SerializedSettlementAccountsState {
    return {
      accounts: Array.from(this.accounts.entries()),
      routes: Array.from(this.routes.entries()),
    };
  }

  public hydrateState(state: SerializedSettlementAccountsState | undefined): void {
    this.accounts = new Map(state?.accounts || []);
    this.routes = new Map(state?.routes || []);
  }
}

export const settlementAccountsService = new SettlementAccountsService();

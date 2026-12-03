import { GENERATED_CONNECT_DIRECTORY_DATA } from './generatedDirectoryData.ts';
import {
  registerDirectoryDataset,
  getSupportedCountries,
  getCountryMetadata,
  hasBanksDataset,
  getBanksByCountry,
  getBanksByCountryWithLogos,
  enrichBankWithLogo,
  getBankProviderId,
  getBankProvider,
  getBankProviders,
  getAllBrands,
  getBrandsIndex,
  getMobileMoney,
  getMobileMoneyProvider,
  getMobileMoneyProviders,
  resolveMobileMoneyByPhone,
  extractDomain,
  buildBrandfetchLogoUrl,
  resolveBrandDomain,
  getBankLogoUrl,
  getBrandLogoUrl,
  MOBILE_MONEY_CATEGORIES,
  INTEGRATION_STATUSES,
  SUPPORTED_OPERATIONS,
  type BankRecord,
  type BankProviderRecord,
  type BankProviderQueryOptions,
  type BrandRecord,
  type CountryIndexEntry,
  type CountryMetadata,
  type MobileMoneyFile,
  type MobileMoneyProvider,
  type MobileMoneyQueryOptions,
  type PhoneResolutionResult,
} from '../../packages/looma-pay-connect/packages/js-sdk/src/index.js';

let datasetRegistered = false;

export function ensureConnectDirectoryRegistered(): void {
  if (!datasetRegistered) {
    registerDirectoryDataset(GENERATED_CONNECT_DIRECTORY_DATA);
    datasetRegistered = true;
  }
}

// Register immediately at module initialization so all SDK & connector calls work
// identically on Node.js and Cloudflare Workers without runtime filesystem reads.
ensureConnectDirectoryRegistered();

export function normalizeConnectCountryCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(trimmed)) return null;
  return trimmed;
}

export function isSupportedConnectCountry(code: string): boolean {
  ensureConnectDirectoryRegistered();
  return getSupportedCountries().some((country) => country.code === code);
}

export {
  getSupportedCountries,
  getCountryMetadata,
  hasBanksDataset,
  getBanksByCountry,
  getBanksByCountryWithLogos,
  enrichBankWithLogo,
  getBankProviderId,
  getBankProvider,
  getBankProviders,
  getAllBrands,
  getBrandsIndex,
  getMobileMoney,
  getMobileMoneyProvider,
  getMobileMoneyProviders,
  resolveMobileMoneyByPhone,
  extractDomain,
  buildBrandfetchLogoUrl,
  resolveBrandDomain,
  getBankLogoUrl,
  getBrandLogoUrl,
  MOBILE_MONEY_CATEGORIES,
  INTEGRATION_STATUSES,
  SUPPORTED_OPERATIONS,
};

export type {
  BankRecord,
  BankProviderRecord,
  BankProviderQueryOptions,
  BrandRecord,
  CountryIndexEntry,
  CountryMetadata,
  MobileMoneyFile,
  MobileMoneyProvider,
  MobileMoneyQueryOptions,
  PhoneResolutionResult,
};

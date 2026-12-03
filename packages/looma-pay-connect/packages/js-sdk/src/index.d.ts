import type {
  ProviderCategory,
  IntegrationStatus,
  SupportedOperation,
} from "./connector.js";

export * from "./connector.js";

export interface CountryIndexEntry {
  code: string;
  name: string;
  calling_code: string | null;
  currency: string;
  currencies: string[];
  banks_available: boolean;
  bank_count: number;
  mobile_money_available: boolean;
  mobile_money_provider_count: number;
  verified_mobile_money_provider_count: number;
  mobile_money_research_status: "verified" | "partial" | "requires_further_research";
  mobile_money_providers: string[];
}

export interface CountryMetadata {
  country: string;
  country_name: string;
  calling_code?: string;
  currency: string;
  currencies?: string[];
  central_bank: string;
  last_updated: string;
  banks_available?: boolean;
  mobile_money?: {
    available: boolean;
    provider_count: number;
    verified_provider_count: number;
    last_verified_at: string | null;
    research_status: "verified" | "partial" | "requires_further_research";
  };
}

export interface BankRecord {
  name: string;
  code: string;
  slug: string;
  short_name: string;
  brand_slug?: string;
  type: "commercial" | "microfinance" | "development" | "mortgage" | "islamic";
  website?: string;
  support_email?: string;
  ussd?: string;
  aliases?: string[];
}

export interface BrandRecord {
  slug: string;
  name: string;
  domain: string;
}

export interface MobileMoneyCapabilities {
  collect: boolean | null;
  disburse: boolean | null;
  balance_inquiry: boolean | null;
  transaction_status: boolean | null;
  refund: boolean | null;
}

export interface ProviderVerification {
  source_url: string | null;
  source_type:
    | "official_website"
    | "central_bank"
    | "telecom_regulator"
    | "gsma_report"
    | "official_api_docs"
    | "payment_directory"
    | null;
  last_verified_at: string | null;
  confidence: "verified" | "high" | "medium" | "low" | "unverified";
}

export interface MobileMoneyProvider {
  id: string;
  name: string;
  brand: string;
  operator: string;
  country: string;
  country_name: string;
  category: ProviderCategory;
  currency: string;
  supported_currencies?: string[];
  msisdn_prefixes?: string[];
  ussd_code?: string | null;
  website: string | null;
  api_documentation_url: string | null;
  integration_status: IntegrationStatus;
  supported_operations: SupportedOperation[];
  capabilities: MobileMoneyCapabilities;
  verification: ProviderVerification;
  notes?: string;
}

export interface PhoneResolutionResult {
  country: string;
  country_name: string;
  calling_code: string | null;
  normalized_phone: string;
  national_number: string;
  matched_prefix: string | null;
  confidence: "prefix_match" | "no_match";
  mobile_number_portability_note: string;
  matches: MobileMoneyProvider[];
}

export interface MobileMoneyFile {
  $schema?: string;
  country: string;
  country_name: string;
  currencies: string[];
  mobile_money_available: boolean;
  research_status: "verified" | "partial" | "requires_further_research";
  last_verified_at: string | null;
  notes?: string;
  providers: MobileMoneyProvider[];
}

export interface MobileMoneyQueryOptions {
  country?: string | null;
  category?: ProviderCategory | null;
  integration_status?: IntegrationStatus | null;
  verified_only?: boolean;
  search?: string | null;
}

export declare const MOBILE_MONEY_CATEGORIES: readonly ProviderCategory[];
export declare const INTEGRATION_STATUSES: readonly IntegrationStatus[];
export declare const SUPPORTED_OPERATIONS: readonly SupportedOperation[];

export declare function registerDirectoryDataset(dataset: {
  countries: CountryIndexEntry[];
  brands: BrandRecord[];
  metadataByCountry: Record<string, CountryMetadata>;
  banksByCountry: Record<string, BankRecord[]>;
  mobileMoneyByCountry: Record<string, MobileMoneyFile>;
} | null): void;
export declare function getSupportedCountries(): CountryIndexEntry[];
export declare function getCountryMetadata(countryCode: string): CountryMetadata;
export declare function hasBanksDataset(countryCode: string): boolean;
export declare function getBanksByCountry(countryCode: string): BankRecord[];
export declare function getBanks(countryCode: string): BankRecord[];
export declare function getAllBrands(): BrandRecord[];
export declare function getBrands(): BrandRecord[];
export declare function getBrandsIndex(): Map<string, BrandRecord>;
export declare function enrichBankWithLogo(
  bank: BankRecord,
  options?: { clientId?: string | null; brandsBySlug?: Map<string, BrandRecord> }
): BankRecord & {
  brand_domain: string | null;
  logo_url: string | null;
  brand: (BrandRecord & { logo_url: string | null }) | null;
};
export declare function getBanksByCountryWithLogos(
  countryCode: string,
  options?: { clientId?: string | null; brandsBySlug?: Map<string, BrandRecord> }
): Array<ReturnType<typeof enrichBankWithLogo>>;

export interface BankProviderRecord {
  id: string;
  provider_type: "bank";
  name: string;
  short_name: string;
  slug: string;
  code: string;
  country: string;
  country_name: string;
  currency: string;
  supported_currencies: string[];
  type: "commercial" | "microfinance" | "development" | "mortgage" | "islamic";
  brand_slug: string | null;
  brand_domain: string | null;
  website: string | null;
  ussd: string | null;
  aliases: string[];
  integration_status: IntegrationStatus;
}

export interface BankProviderQueryOptions {
  country?: string | null;
  brand_slug?: string | null;
  type?: string | null;
  search?: string | null;
}

export declare function getBankProviderId(
  countryCode: string,
  bankOrSlug: string | Pick<BankRecord, "slug">
): string;

export declare function getBankProviders(
  options?: BankProviderQueryOptions
): BankProviderRecord[];

export declare function getBankProvider(
  countryOrBankId: string,
  bankIdOrSlugOrCode?: string | null
): BankProviderRecord | null;

export declare function getMobileMoney(countryCode: string): MobileMoneyFile;
export declare function getMobileMoneyProvider(
  countryCode: string,
  providerId: string
): MobileMoneyProvider | null;
export declare function getMobileMoneyProviders(
  options?: MobileMoneyQueryOptions
): MobileMoneyProvider[];
export declare function resolveMobileMoneyByPhone(
  phoneNumber: string,
  countryCode?: string | null
): PhoneResolutionResult;

export declare function extractDomain(url: string): string | null;
export declare function buildBrandfetchLogoUrl(
  domain: string | null,
  options?: { clientId?: string | null; width?: number; height?: number; theme?: string }
): string | null;
export declare function resolveBrandDomain(
  bank: BankRecord,
  brandsBySlug?: Map<string, BrandRecord>
): string | null;
export declare function getBrandLogoUrl(
  brand: BrandRecord | null | undefined,
  options?: { clientId?: string | null; width?: number; height?: number; theme?: string }
): string | null;
export declare function getBankLogoUrl(
  bank: BankRecord,
  options?: {
    clientId?: string | null;
    brandsBySlug?: Map<string, BrandRecord>;
    width?: number;
    height?: number;
    theme?: string;
  }
): string | null;

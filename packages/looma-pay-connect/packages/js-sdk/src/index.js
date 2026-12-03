import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildBrandfetchLogoUrl,
  extractDomain,
  getBankLogoUrl,
  getBrandLogoUrl,
  resolveBrandDomain,
} from "./logos.js";
import {
  ConnectorNotImplementedError,
  ConnectorUnsupportedOperationError,
  createConnectorRegistry,
} from "./connector.js";

export const MOBILE_MONEY_CATEGORIES = Object.freeze([
  "mobile_money",
  "digital_wallet",
  "telecom_wallet",
  "bank_wallet",
  "payment_service",
]);

export const INTEGRATION_STATUSES = Object.freeze([
  "directory_only",
  "api_available",
  "connector_built",
  "sandbox_verified",
  "production_verified",
  "inactive",
  "deprecated",
]);

export const SUPPORTED_OPERATIONS = Object.freeze([
  "collect",
  "disburse",
  "balance_inquiry",
  "transaction_status",
  "refund",
]);

const packageDataRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../data"
);

function getDataRoot() {
  if (process.env.AFRICA_BANK_DATA_ROOT) {
    return path.resolve(process.env.AFRICA_BANK_DATA_ROOT);
  }

  if (fs.existsSync(packageDataRoot)) {
    return packageDataRoot;
  }

  const cwdData = path.resolve(process.cwd(), "data");
  if (fs.existsSync(cwdData)) {
    return cwdData;
  }

  return packageDataRoot;
}

const root = getDataRoot();

function createDirectoryError(code, message) {
  const err = new Error(message);
  err.code = code;
  return err;
}

function resolveDataPath(...segments) {
  const resolved = path.resolve(root, ...segments);
  const normalizedRoot = path.resolve(root);
  if (
    resolved !== normalizedRoot &&
    !resolved.startsWith(normalizedRoot + path.sep)
  ) {
    throw createDirectoryError("INVALID_PATH", "Resolved data path escapes dataset root");
  }
  return resolved;
}

function readJson(...segments) {
  const target = resolveDataPath(...segments);
  return JSON.parse(fs.readFileSync(target, "utf8"));
}

function normalizeCountryCode(countryCode) {
  if (typeof countryCode !== "string") {
    throw createDirectoryError("INVALID_COUNTRY_CODE", "Country code must be a 2-letter ISO code");
  }
  const normalized = countryCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) {
    throw createDirectoryError(
      "INVALID_COUNTRY_CODE",
      `Invalid country code '${countryCode}'. Expected ISO 3166-1 alpha-2 format.`
    );
  }
  return normalized;
}

function assertSupportedCountry(countryCode) {
  const code = normalizeCountryCode(countryCode);
  const countries = getSupportedCountries();
  const entry = countries.find((c) => c.code === code);
  if (!entry) {
    throw createDirectoryError(
      "COUNTRY_NOT_FOUND",
      `Country '${code}' is not supported in the African directory.`
    );
  }
  return entry;
}

export function getBrandsIndex() {
  const brands = readJson("brands.json").brands;
  return new Map(brands.map((brand) => [brand.slug, brand]));
}

export function getAllBrands() {
  return readJson("brands.json").brands;
}

export function getBrands() {
  return getAllBrands();
}

export function getSupportedCountries() {
  return readJson("index.json").countries;
}

export function getCountryMetadata(countryCode) {
  const entry = assertSupportedCountry(countryCode);
  return readJson(entry.code, "metadata.json");
}

export function hasBanksDataset(countryCode) {
  const entry = assertSupportedCountry(countryCode);
  const banksPath = resolveDataPath(entry.code, "banks.json");
  return fs.existsSync(banksPath);
}

export function getBanksByCountry(countryCode) {
  const entry = assertSupportedCountry(countryCode);
  const banksPath = resolveDataPath(entry.code, "banks.json");
  if (!fs.existsSync(banksPath)) {
    return [];
  }
  return readJson(entry.code, "banks.json").banks;
}

export function getBanks(countryCode) {
  return getBanksByCountry(countryCode);
}

export function enrichBankWithLogo(bank, options = {}) {
  const brandsBySlug = options.brandsBySlug ?? getBrandsIndex();
  const brand = bank.brand_slug ? brandsBySlug.get(bank.brand_slug) ?? null : null;
  const brandDomain = resolveBrandDomain(bank, brandsBySlug);
  const logoUrl = getBankLogoUrl(bank, { ...options, brandsBySlug });

  return {
    ...bank,
    brand_domain: brandDomain,
    logo_url: logoUrl,
    brand: brand
      ? {
          slug: brand.slug,
          name: brand.name,
          domain: brand.domain,
          logo_url: getBrandLogoUrl(brand, options),
        }
      : null,
  };
}

export function getBanksByCountryWithLogos(countryCode, options = {}) {
  const brandsBySlug = options.brandsBySlug ?? getBrandsIndex();
  return getBanksByCountry(countryCode).map((bank) =>
    enrichBankWithLogo(bank, { ...options, brandsBySlug })
  );
}

/**
 * Returns the full mobile-money directory file for a supported African country.
 */
export function getMobileMoney(countryCode) {
  const entry = assertSupportedCountry(countryCode);
  return readJson(entry.code, "mobile-money.json");
}

/**
 * Returns a single mobile-money provider record by country code and provider ID,
 * or null if the provider does not exist in that country.
 */
export function getMobileMoneyProvider(countryCode, providerId) {
  if (typeof providerId !== "string" || !providerId.trim()) {
    throw createDirectoryError("INVALID_PROVIDER_ID", "Provider ID must be a non-empty string");
  }
  const normalizedId = providerId.trim().toLowerCase();
  const directory = getMobileMoney(countryCode);
  return directory.providers.find((provider) => provider.id === normalizedId) ?? null;
}

/**
 * Queries mobile-money providers across one country or all 54 African countries.
 * Supports filtering by country, category, integration_status, verified_only, and search.
 */
export function getMobileMoneyProviders(options = {}) {
  const {
    country = null,
    category = null,
    integration_status = null,
    verified_only = false,
    search = null,
  } = options;

  if (category !== null && !MOBILE_MONEY_CATEGORIES.includes(category)) {
    throw createDirectoryError(
      "INVALID_CATEGORY",
      `Invalid category '${category}'. Allowed values: ${MOBILE_MONEY_CATEGORIES.join(", ")}`
    );
  }

  if (integration_status !== null && !INTEGRATION_STATUSES.includes(integration_status)) {
    throw createDirectoryError(
      "INVALID_INTEGRATION_STATUS",
      `Invalid integration_status '${integration_status}'. Allowed values: ${INTEGRATION_STATUSES.join(", ")}`
    );
  }

  let providers = [];
  if (country !== null) {
    providers = [...getMobileMoney(country).providers];
  } else {
    for (const entry of getSupportedCountries()) {
      const countryData = readJson(entry.code, "mobile-money.json");
      if (Array.isArray(countryData.providers)) {
        providers.push(...countryData.providers);
      }
    }
  }

  if (category !== null) {
    providers = providers.filter((p) => p.category === category);
  }

  if (integration_status !== null) {
    providers = providers.filter((p) => p.integration_status === integration_status);
  }

  if (verified_only) {
    providers = providers.filter(
      (p) => p.verification?.confidence === "verified" || p.verification?.confidence === "high"
    );
  }

  if (typeof search === "string" && search.trim()) {
    const q = search.trim().toLowerCase();
    providers = providers.filter(
      (p) =>
        p.id.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.operator.toLowerCase().includes(q)
    );
  }

  return providers;
}

/**
 * Resolves likely mobile-money provider(s) for a phone number using country calling codes
 * from data/index.json and verified msisdn_prefixes from data/<ISO>/mobile-money.json.
 * Zero prefixes or calling codes are hardcoded in source code.
 */
export function resolveMobileMoneyByPhone(phoneNumber, countryCode = null) {
  if (typeof phoneNumber !== "string" || !phoneNumber.trim()) {
    throw createDirectoryError("INVALID_PHONE_NUMBER", "Phone number must be a non-empty string.");
  }

  const trimmed = phoneNumber.trim();
  const compact = trimmed.replace(/[\s\-().]/g, "");
  if (!/^\+?[0-9]+$/.test(compact)) {
    throw createDirectoryError(
      "INVALID_PHONE_NUMBER",
      "Phone number may contain only digits, optional leading '+', spaces, hyphens, or parentheses."
    );
  }

  const countries = getSupportedCountries();
  const byCallingCodeDesc = countries
    .filter((c) => typeof c.calling_code === "string" && /^\+[0-9]{1,3}$/.test(c.calling_code))
    .sort((a, b) => b.calling_code.length - a.calling_code.length);

  let entry = null;
  let rawNational = null;

  const isExplicitIntl = compact.startsWith("+") || compact.startsWith("00");
  const rawDigits = compact.startsWith("+")
    ? compact.slice(1)
    : compact.startsWith("00")
      ? compact.slice(2)
      : compact;

  if (isExplicitIntl) {
    entry = byCallingCodeDesc.find((c) => rawDigits.startsWith(c.calling_code.slice(1))) ?? null;
    if (!entry) {
      throw createDirectoryError(
        "COUNTRY_NOT_FOUND",
        "Phone number calling code does not match any of the 54 supported African countries."
      );
    }
    if (countryCode !== null) {
      const expected = assertSupportedCountry(countryCode);
      if (expected.code !== entry.code) {
        throw createDirectoryError(
          "COUNTRY_PHONE_MISMATCH",
          `Phone number calling code (${entry.calling_code}, ${entry.code}) does not match requested country '${expected.code}'.`
        );
      }
    }
    rawNational = rawDigits.slice(entry.calling_code.slice(1).length);
  } else if (countryCode !== null) {
    entry = assertSupportedCountry(countryCode);
    const ccDigits = entry.calling_code ? entry.calling_code.slice(1) : "";
    if (ccDigits && rawDigits.startsWith(ccDigits) && rawDigits.length >= ccDigits.length + 7) {
      rawNational = rawDigits.slice(ccDigits.length);
    } else {
      rawNational = rawDigits;
    }
  } else {
    // Allow international E.164 digits without leading '+' if unambiguously matching an African calling code
    const candidate =
      byCallingCodeDesc.find(
        (c) =>
          rawDigits.startsWith(c.calling_code.slice(1)) &&
          rawDigits.length >= c.calling_code.slice(1).length + 7
      ) ?? null;

    if (!candidate) {
      throw createDirectoryError(
        "INVALID_PHONE_NUMBER",
        "Provide an international E.164 phone number starting with '+' or specify a 2-letter country code."
      );
    }
    entry = candidate;
    rawNational = rawDigits.slice(entry.calling_code.slice(1).length);
  }

  const directory = getMobileMoney(entry.code);

  function matchProviders(nsn) {
    const found = [];
    for (const provider of directory.providers) {
      if (!Array.isArray(provider.msisdn_prefixes) || provider.msisdn_prefixes.length === 0) {
        continue;
      }
      let bestPrefix = null;
      for (const prefix of provider.msisdn_prefixes) {
        if (nsn.startsWith(prefix)) {
          if (bestPrefix === null || prefix.length > bestPrefix.length) {
            bestPrefix = prefix;
          }
        }
      }
      if (bestPrefix !== null) {
        found.push({ provider, prefix: bestPrefix });
      }
    }
    return found;
  }

  // First try rawNational as-is (preserves significant leading 0 in closed numbering plans like CI, BJ, CG, BF).
  // If no match and rawNational starts with a domestic trunk 0, retry after stripping leading 0.
  let nationalNumber = rawNational;
  let candidates = matchProviders(rawNational);
  if (candidates.length === 0 && rawNational.startsWith("0")) {
    const withoutTrunkZero = rawNational.replace(/^0+/, "");
    if (/^[0-9]{6,12}$/.test(withoutTrunkZero)) {
      nationalNumber = withoutTrunkZero;
      candidates = matchProviders(withoutTrunkZero);
    }
  }

  if (!/^[0-9]{6,12}$/.test(nationalNumber)) {
    throw createDirectoryError(
      "INVALID_PHONE_NUMBER",
      "Phone number does not have a valid national subscriber length (6-12 digits)."
    );
  }

  let matchedPrefix = null;
  let matches = [];
  if (candidates.length > 0) {
    const maxLen = Math.max(...candidates.map((c) => c.prefix.length));
    const best = candidates.filter((c) => c.prefix.length === maxLen);
    matchedPrefix = best[0].prefix;
    matches = best.map((c) => c.provider);
  }

  return {
    country: entry.code,
    country_name: entry.name,
    calling_code: entry.calling_code ?? null,
    normalized_phone: entry.calling_code ? `${entry.calling_code}${nationalNumber}` : nationalNumber,
    national_number: nationalNumber,
    matched_prefix: matchedPrefix,
    confidence: matches.length > 0 ? "prefix_match" : "no_match",
    mobile_number_portability_note:
      "Prefix resolution reflects original telecom operator numbering assignments. Mobile Number Portability (MNP) may allow subscribers to port numbers between operators.",
    matches,
  };
}

export {
  buildBrandfetchLogoUrl,
  extractDomain,
  getBankLogoUrl,
  getBrandLogoUrl,
  resolveBrandDomain,
  ConnectorNotImplementedError,
  ConnectorUnsupportedOperationError,
  createConnectorRegistry,
};

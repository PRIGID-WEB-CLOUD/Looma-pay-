import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { hasConnectorAdapter } from "../packages/connectors/src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const dataRoot = path.join(repoRoot, "data");
const schemaRoot = path.join(repoRoot, "schema");

const ORIGINAL_BANK_COUNTRIES = new Set([
  "BJ", "CI", "EG", "GH", "GM", "KE", "NG", "RW", "SL", "SN", "TG", "ZA",
]);

const REQUIRED_AFRICAN_COUNTRIES = new Set([
  "AO", "BF", "BI", "BJ", "BW", "CD", "CF", "CG", "CI", "CM", "CV", "DJ",
  "DZ", "EG", "ER", "ET", "GA", "GH", "GM", "GN", "GQ", "GW", "KE", "KM",
  "LR", "LS", "LY", "MA", "MG", "ML", "MR", "MU", "MW", "MZ", "NA", "NE",
  "NG", "RW", "SC", "SD", "SL", "SN", "SO", "SS", "ST", "SZ", "TD", "TG",
  "TN", "TZ", "UG", "ZA", "ZM", "ZW",
]);

const FORBIDDEN_HOST_PATTERNS = [
  "example.com",
  "example.org",
  "example.net",
  "localhost",
  "127.0.0.1",
  "placeholder",
  "todo",
  "fake",
  "dummy",
  "test.com",
];

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);

const bankSchema = JSON.parse(fs.readFileSync(path.join(schemaRoot, "bank.schema.json"), "utf8"));
const metadataSchema = JSON.parse(fs.readFileSync(path.join(schemaRoot, "metadata.schema.json"), "utf8"));
const mobileMoneySchema = JSON.parse(fs.readFileSync(path.join(schemaRoot, "mobile-money.schema.json"), "utf8"));

const validateBank = ajv.compile(bankSchema);
const validateMetadata = ajv.compile(metadataSchema);
const validateMobileMoney = ajv.compile(mobileMoneySchema);

const indexPath = path.join(dataRoot, "index.json");
const brandsPath = path.join(dataRoot, "brands.json");
const problems = [];

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    problems.push(`Invalid JSON in ${path.relative(repoRoot, filePath)}: ${err.message}`);
    return null;
  }
}

function isSlug(value) {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

function isDomain(value) {
  return typeof value === "string" && /^[a-z0-9]+(?:[.-][a-z0-9]+)*\.[a-z]{2,}$/.test(value);
}

function isSafeHttpsUrl(value) {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return !FORBIDDEN_HOST_PATTERNS.some((pattern) => host.includes(pattern));
  } catch {
    return false;
  }
}

// 1. Validate brands.json
const brandSlugs = new Set();
if (!fs.existsSync(brandsPath)) {
  problems.push("Missing data/brands.json");
} else {
  const brandsJson = readJson(brandsPath);
  if (brandsJson) {
    if (!Array.isArray(brandsJson.brands)) {
      problems.push("data/brands.json must contain a brands array");
    } else {
      for (const brand of brandsJson.brands) {
        if (!brand.slug || !isSlug(brand.slug)) {
          problems.push(`Invalid brand slug for ${brand.name || "unknown brand"}`);
        }
        if (!brand.name) {
          problems.push(`Missing brand name for ${brand.slug || "unknown brand"}`);
        }
        if (!brand.domain || !isDomain(brand.domain)) {
          problems.push(`Invalid domain for brand ${brand.slug || "unknown brand"}`);
        }
        if (brand.slug) {
          if (brandSlugs.has(brand.slug)) {
            problems.push(`Duplicate brand slug: ${brand.slug}`);
          }
          brandSlugs.add(brand.slug);
        }
      }
    }
  }
}

// 2. Enforce credential-free boundary across .env.example and packages/connectors
const connectorsPkgPath = path.join(repoRoot, "packages", "connectors");
function collectSourceFiles(dirPath) {
  if (!fs.existsSync(dirPath)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(js|mjs|ts|d\.ts)$/i.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}
for (const file of collectSourceFiles(connectorsPkgPath)) {
  const src = fs.readFileSync(file, "utf8");
  if (/\bprocess\.env\b/.test(src)) {
    problems.push(
      `Credential-free violation: ${path.relative(repoRoot, file)} must not read process.env`
    );
  }
}

const envExamplePath = path.join(repoRoot, ".env.example");
if (fs.existsSync(envExamplePath)) {
  const envText = fs.readFileSync(envExamplePath, "utf8");
  const forbiddenEnvPrefixes = ["MTN_MOMO_", "MPESA_", "AIRTEL_", "ORANGE_MONEY_", "WAVE_"];
  for (const prefix of forbiddenEnvPrefixes) {
    if (envText.includes(prefix)) {
      problems.push(`.env.example must not declare payment-provider credentials (${prefix})`);
    }
  }
}

// 3. Validate index.json & exact 54-country coverage
const globalProviderIds = new Set();
let bankCountryCount = 0;
let totalBankRecords = 0;
let prefixCountryCount = 0;
let connectorBuiltCount = 0;

if (!fs.existsSync(indexPath)) {
  problems.push("Missing data/index.json");
} else {
  const index = readJson(indexPath);
  if (index) {
    if (!Array.isArray(index.countries)) {
      problems.push("data/index.json must contain a countries array");
    } else {
      const seenCountryCodes = new Set();

      for (const country of index.countries) {
        const code = country.code;
        if (seenCountryCodes.has(code)) {
          problems.push(`Duplicate country code in data/index.json: ${code}`);
        }
        seenCountryCodes.add(code);

        if (!REQUIRED_AFRICAN_COUNTRIES.has(code)) {
          problems.push(`Unexpected non-African or unsupported country code in data/index.json: ${code}`);
        }

        const dir = path.join(dataRoot, code);
        const metadataFile = path.join(dir, "metadata.json");
        const banksFile = path.join(dir, "banks.json");
        const mobileMoneyFile = path.join(dir, "mobile-money.json");

        if (!fs.existsSync(dir)) {
          problems.push(`Missing folder: data/${code}`);
          continue;
        }

        // 2a. Validate metadata.json
        let metadata = null;
        if (!fs.existsSync(metadataFile)) {
          problems.push(`Missing metadata.json for ${code}`);
        } else {
          metadata = readJson(metadataFile);
          if (metadata) {
            if (metadata.country !== code) {
              problems.push(`Metadata country mismatch in data/${code}/metadata.json`);
            }
            if (!validateMetadata(metadata)) {
              for (const err of validateMetadata.errors || []) {
                problems.push(`Metadata schema error in data/${code}/metadata.json: ${err.instancePath} ${err.message}`);
              }
            }
            if (!metadata.calling_code || !/^\+[0-9]{1,3}$/.test(metadata.calling_code)) {
              problems.push(`Missing or invalid calling_code in data/${code}/metadata.json`);
            }
            if (country.calling_code !== metadata.calling_code) {
              problems.push(
                `Index calling_code mismatch for ${code} (index=${country.calling_code}, metadata=${metadata.calling_code})`
              );
            }
          }
        }

        // 2b. Validate banks.json (mandatory across all 54 African countries)
        const banksExists = fs.existsSync(banksFile);
        if (!banksExists) {
          problems.push(`Missing bank dataset: data/${code}/banks.json`);
        }

        let bankCount = 0;
        if (banksExists) {
          const banksJson = readJson(banksFile);
          if (banksJson) {
            if (banksJson.country !== code) {
              problems.push(`Country mismatch in data/${code}/banks.json`);
            }
            if (!Array.isArray(banksJson.banks)) {
              problems.push(`banks must be an array in data/${code}/banks.json`);
            } else {
              bankCount = banksJson.banks.length;
              if (bankCount > 0) {
                bankCountryCount += 1;
                totalBankRecords += bankCount;
              }
              if (bankCount === 0) {
                problems.push(`Bank dataset must not be empty: data/${code}/banks.json`);
              }

              const slugsSeen = new Set();
              const codesSeen = new Set();

              for (const bank of banksJson.banks) {
                const label = `[${code} bank] ${bank.name || "unknown"}:`;
                if (!bank.name) problems.push(`${label} Missing name`);
                if (typeof bank.code !== "string") problems.push(`${label} Code must be a string`);
                if (!bank.slug || !isSlug(bank.slug)) problems.push(`${label} Invalid slug "${bank.slug}"`);
                if (bank.brand_slug && !isSlug(bank.brand_slug)) {
                  problems.push(`${label} Invalid brand_slug "${bank.brand_slug}"`);
                }
                if (bank.brand_slug && brandSlugs.size && !brandSlugs.has(bank.brand_slug)) {
                  problems.push(`${label} Unknown brand_slug "${bank.brand_slug}"`);
                }
                if (bank.aliases && !Array.isArray(bank.aliases)) {
                  problems.push(`${label} Aliases must be an array`);
                }

                if (bank.slug) {
                  if (slugsSeen.has(bank.slug)) problems.push(`${label} duplicate slug "${bank.slug}"`);
                  slugsSeen.add(bank.slug);
                }
                if (bank.code) {
                  if (codesSeen.has(bank.code)) problems.push(`${label} duplicate code "${bank.code}"`);
                  codesSeen.add(bank.code);
                }

                if (!validateBank(bank)) {
                  for (const err of validateBank.errors || []) {
                    problems.push(`${label} Schema error: ${err.instancePath} ${err.message}`);
                  }
                }
              }
            }
          }
        }

        // 2c. Validate mobile-money.json (mandatory for all 54 countries)
        if (!fs.existsSync(mobileMoneyFile)) {
          problems.push(`Missing mobile-money.json for ${code}`);
        } else {
          const mmJson = readJson(mobileMoneyFile);
          if (mmJson) {
            if (!validateMobileMoney(mmJson)) {
              for (const err of validateMobileMoney.errors || []) {
                problems.push(`Mobile-money schema error in data/${code}/mobile-money.json: ${err.instancePath} ${err.message}`);
              }
            }

            if (mmJson.country !== code) {
              problems.push(`Country mismatch in data/${code}/mobile-money.json (got ${mmJson.country})`);
            }

            if (metadata && mmJson.country_name !== metadata.country_name) {
              problems.push(
                `country_name mismatch between metadata.json ("${metadata.country_name}") and mobile-money.json ("${mmJson.country_name}") for ${code}`
              );
            }

            const localProviderIds = new Set();
            const expectedPrefix = `${code.toLowerCase()}-`;

            for (const provider of mmJson.providers || []) {
              const pLabel = `[${code} mobile-money] ${provider.id || provider.name || "unknown"}:`;

              if (!provider.id || !provider.id.startsWith(expectedPrefix)) {
                problems.push(`${pLabel} provider id must start with "${expectedPrefix}"`);
              }
              if (provider.country !== code) {
                problems.push(`${pLabel} provider.country "${provider.country}" does not match folder "${code}"`);
              }
              if (metadata && provider.country_name !== metadata.country_name) {
                problems.push(`${pLabel} provider.country_name "${provider.country_name}" does not match metadata "${metadata.country_name}"`);
              }

              if (localProviderIds.has(provider.id)) {
                problems.push(`${pLabel} duplicate provider id within ${code}`);
              }
              localProviderIds.add(provider.id);

              if (globalProviderIds.has(provider.id)) {
                problems.push(`${pLabel} duplicate provider id across dataset`);
              }
              globalProviderIds.add(provider.id);

              // Strict URL and integration status integrity checks
              if (provider.website !== null && !isSafeHttpsUrl(provider.website)) {
                problems.push(`${pLabel} website must be a valid non-placeholder https:// URL`);
              }

              if (provider.api_documentation_url !== null && !isSafeHttpsUrl(provider.api_documentation_url)) {
                problems.push(`${pLabel} api_documentation_url must be a valid non-placeholder https:// URL`);
              }

              if (provider.integration_status === "api_available" && !provider.api_documentation_url) {
                problems.push(`${pLabel} marked api_available without a verified api_documentation_url`);
              }

              if (provider.integration_status === "connector_built") {
                if (!provider.api_documentation_url) {
                  problems.push(`${pLabel} marked connector_built without a verified api_documentation_url`);
                } else if (!hasConnectorAdapter(provider)) {
                  problems.push(
                    `${pLabel} marked connector_built without a matching adapter in packages/connectors`
                  );
                } else {
                  connectorBuiltCount += 1;
                }
              }

              if (
                ["sandbox_verified", "production_verified"].includes(
                  provider.integration_status
                )
              ) {
                problems.push(
                  `${pLabel} marked "${provider.integration_status}" without live Looma Pay verification`
                );
              }

              if (provider.verification?.source_url !== null && !isSafeHttpsUrl(provider.verification.source_url)) {
                problems.push(`${pLabel} verification.source_url must be a valid non-placeholder https:// URL`);
              }

              if (provider.verification?.confidence === "verified" && !provider.verification.source_url) {
                problems.push(`${pLabel} verification.confidence is "verified" but source_url is null`);
              }
            }

            // Check index.json consistency
            const verifiedCount = (mmJson.providers || []).filter(
              (p) => p.verification?.confidence === "verified" || p.verification?.confidence === "high"
            ).length;

            if (country.banks_available !== (banksExists && bankCount > 0)) {
              problems.push(`Index banks_available mismatch for ${code}`);
            }
            if (country.bank_count !== bankCount) {
              problems.push(`Index bank_count mismatch for ${code} (index=${country.bank_count}, actual=${bankCount})`);
            }
            if (country.mobile_money_available !== Boolean(mmJson.mobile_money_available)) {
              problems.push(`Index mobile_money_available mismatch for ${code}`);
            }
            if (country.mobile_money_provider_count !== (mmJson.providers || []).length) {
              problems.push(`Index mobile_money_provider_count mismatch for ${code}`);
            }
            if (country.verified_mobile_money_provider_count !== verifiedCount) {
              problems.push(`Index verified_mobile_money_provider_count mismatch for ${code}`);
            }

            const expectedIds = (mmJson.providers || []).map((p) => p.id);
            const indexedIds = Array.isArray(country.mobile_money_providers) ? country.mobile_money_providers : [];
            if (JSON.stringify(expectedIds) !== JSON.stringify(indexedIds)) {
              problems.push(`Index mobile_money_providers list mismatch for ${code}`);
            }
            if ((mmJson.providers || []).some((p) => Array.isArray(p.msisdn_prefixes) && p.msisdn_prefixes.length > 0)) {
              prefixCountryCount += 1;
            }
          }
        }
      }

      // Check exact 54 countries
      if (seenCountryCodes.size !== 54) {
        problems.push(`Expected exactly 54 African countries in data/index.json, found ${seenCountryCodes.size}`);
      }
      for (const requiredCode of REQUIRED_AFRICAN_COUNTRIES) {
        if (!seenCountryCodes.has(requiredCode)) {
          problems.push(`Missing required African country in data/index.json: ${requiredCode}`);
        }
      }
    }
  }
}

report();

function report() {
  if (problems.length) {
    console.error(`Validation failed (${problems.length} issue${problems.length === 1 ? "" : "s"}):\n`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `Dataset validation passed (54 countries, ${globalProviderIds.size} mobile-money providers, ${connectorBuiltCount} connector_built, ${prefixCountryCount} prefix-routed countries, ${bankCountryCount} bank datasets / ${totalBankRecords} banks, credential-free).`
  );
  process.exit(0);
}

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const dataRoot = path.join(repoRoot, "data");

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

const countryDirs = fs
  .readdirSync(dataRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && /^[A-Z]{2}$/.test(entry.name))
  .map((entry) => entry.name)
  .sort();

const countries = [];

for (const code of countryDirs) {
  const dir = path.join(dataRoot, code);
  const metadataPath = path.join(dir, "metadata.json");
  const banksPath = path.join(dir, "banks.json");
  const mobileMoneyPath = path.join(dir, "mobile-money.json");

  if (!fs.existsSync(metadataPath)) {
    throw new Error(`Missing metadata.json in data/${code}`);
  }
  if (!fs.existsSync(mobileMoneyPath)) {
    throw new Error(`Missing mobile-money.json in data/${code}`);
  }

  const metadata = readJson(metadataPath);
  const mobileMoney = readJson(mobileMoneyPath);
  const banksExists = fs.existsSync(banksPath);
  const banksData = banksExists ? readJson(banksPath) : null;
  const bankCount = banksData && Array.isArray(banksData.banks) ? banksData.banks.length : 0;

  const providers = Array.isArray(mobileMoney.providers) ? mobileMoney.providers : [];
  const verifiedProviderCount = providers.filter(
    (p) => p.verification?.confidence === "verified" || p.verification?.confidence === "high"
  ).length;
  const mobileMoneyAvailable = Boolean(mobileMoney.mobile_money_available);

  const currencies = Array.isArray(metadata.currencies) && metadata.currencies.length > 0
    ? metadata.currencies
    : Array.isArray(mobileMoney.currencies) && mobileMoney.currencies.length > 0
      ? mobileMoney.currencies
      : [metadata.currency];

  countries.push({
    code,
    name: metadata.country_name,
    calling_code: metadata.calling_code ?? null,
    currency: metadata.currency,
    currencies,
    banks_available: banksExists && bankCount > 0,
    bank_count: bankCount,
    mobile_money_available: mobileMoneyAvailable,
    mobile_money_provider_count: providers.length,
    verified_mobile_money_provider_count: verifiedProviderCount,
    mobile_money_research_status: mobileMoney.research_status,
    mobile_money_providers: providers.map((p) => p.id),
  });
}

const indexDoc = {
  countries,
};

fs.writeFileSync(
  path.join(dataRoot, "index.json"),
  JSON.stringify(indexDoc, null, 2) + "\n",
  "utf8"
);

console.log(`Synchronized data/index.json with ${countries.length} countries.`);

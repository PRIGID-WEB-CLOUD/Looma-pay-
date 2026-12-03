import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const dataRoot = path.resolve(repoRoot, 'packages/looma-pay-connect/data');
const outputFile = path.resolve(repoRoot, 'src/connect/generatedDirectoryData.ts');

function readJson<T>(...segments: string[]): T {
  const target = path.resolve(dataRoot, ...segments);
  const normalizedRoot = path.resolve(dataRoot);
  if (target !== normalizedRoot && !target.startsWith(normalizedRoot + path.sep)) {
    throw new Error(`Invalid path outside data root: ${target}`);
  }
  return JSON.parse(fs.readFileSync(target, 'utf8')) as T;
}

function main() {
  if (!fs.existsSync(dataRoot)) {
    throw new Error(`Looma Pay Connect data directory not found at ${dataRoot}`);
  }

  const indexFile = readJson<{ countries: Array<{ code: string }> }>('index.json');
  const brandsFile = readJson<{ brands: unknown[] }>('brands.json');

  const metadataByCountry: Record<string, unknown> = {};
  const banksByCountry: Record<string, unknown[]> = {};
  const mobileMoneyByCountry: Record<string, unknown> = {};

  for (const country of indexFile.countries) {
    const code = String(country.code).trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(code)) {
      throw new Error(`Invalid country code in index.json: ${country.code}`);
    }

    metadataByCountry[code] = readJson(code, 'metadata.json');

    const banksPath = path.resolve(dataRoot, code, 'banks.json');
    if (fs.existsSync(banksPath)) {
      const banksFile = readJson<{ banks?: unknown[] }>(code, 'banks.json');
      banksByCountry[code] = Array.isArray(banksFile.banks) ? banksFile.banks : [];
    } else {
      banksByCountry[code] = [];
    }

    mobileMoneyByCountry[code] = readJson(code, 'mobile-money.json');
  }

  const payload = {
    countries: indexFile.countries,
    brands: brandsFile.brands,
    metadataByCountry,
    banksByCountry,
    mobileMoneyByCountry,
  };

  const banner = [
    '// AUTO-GENERATED FILE — DO NOT EDIT DIRECTLY.',
    '// Generated from packages/looma-pay-connect/data via: npm run sync:connect',
    '',
    "import type {",
    "  BankRecord,",
    "  BrandRecord,",
    "  CountryIndexEntry,",
    "  CountryMetadata,",
    "  MobileMoneyFile,",
    "} from '../../packages/looma-pay-connect/packages/js-sdk/src/index.js';",
    '',
    'export interface GeneratedConnectDirectoryDataset {',
    '  countries: CountryIndexEntry[];',
    '  brands: BrandRecord[];',
    '  metadataByCountry: Record<string, CountryMetadata>;',
    '  banksByCountry: Record<string, BankRecord[]>;',
    '  mobileMoneyByCountry: Record<string, MobileMoneyFile>;',
    '}',
    '',
    `export const GENERATED_CONNECT_DIRECTORY_DATA: GeneratedConnectDirectoryDataset = ${JSON.stringify(payload, null, 2)};`,
    '',
  ].join('\n');

  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, banner, 'utf8');

  console.log(
    `[sync-connect-directory] Wrote ${indexFile.countries.length} countries and ${brandsFile.brands.length} brands to ${path.relative(repoRoot, outputFile)}`
  );
}

main();

import {
  getBankProvider,
  getBankProviders,
  getMobileMoneyProvider,
  getMobileMoneyProviders,
} from "../../js-sdk/src/index.js";
import {
  ConnectorConfigurationError,
  ConnectorNotImplementedError,
  ConnectorRequestError,
  ConnectorUnsupportedOperationError,
  ConnectorValidationError,
  ConnectorWebhookError,
} from "./errors.js";
import { createMtnMomoConnector } from "./adapters/mtn-momo.js";
import { createSafaricomDarajaConnector } from "./adapters/safaricom-daraja.js";
import { createVodacomMpesaConnector } from "./adapters/vodacom-mpesa.js";
import { createAirtelMoneyConnector } from "./adapters/airtel-money.js";
import { createWaveConnector } from "./adapters/wave.js";
import { createOrangeMoneyConnector } from "./adapters/orange-money.js";
import { createTelebirrConnector } from "./adapters/telebirr.js";
import { createMoovMoneyConnector } from "./adapters/moov-money.js";
import { createYasMvolaConnector } from "./adapters/yas-mvola.js";
import { createEcoCashConnector } from "./adapters/ecocash.js";
import { createZeepayConnector } from "./adapters/zeepay.js";
import { createAfrimoneyConnector } from "./adapters/afrimoney.js";
import { createWizallConnector } from "./adapters/wizall.js";
import { createPalmPayConnector } from "./adapters/palmpay.js";
import { createWaafiHormuudConnector } from "./adapters/waafi-hormuud.js";
import { createStandardMomoConnector } from "./adapters/standard-momo.js";
import { createEcobankOpenBankingConnector } from "./adapters/ecobank-open-banking.js";
import { createUbaOpenBankingConnector } from "./adapters/uba-open-banking.js";
import { createAbsaOpenBankingConnector } from "./adapters/absa-open-banking.js";
import { createStandardBankOpenBankingConnector } from "./adapters/standard-bank-open-banking.js";
import { createFnbOpenBankingConnector } from "./adapters/fnb-open-banking.js";
import { createEquityJengaConnector } from "./adapters/equity-jenga-api.js";
import { createKcbBuniConnector } from "./adapters/kcb-buni-api.js";
import { createAccessOpenBankingConnector } from "./adapters/access-open-banking.js";
import {
  createGhipssGipConnector,
  createGimUemoaConnector,
  createGimacCemacConnector,
  createIpnEgyptConnector,
  createNibssNipConnector,
  createPayShapConnector,
  createPesaLinkConnector,
} from "./adapters/regional-bank-switches.js";
import { createStandardBankEftConnector } from "./adapters/standard-bank-eft.js";

const PROTOCOL_DEFINITIONS = Object.freeze([
  {
    protocol: "mtn-momo",
    name: "MTN MoMo Open API",
    apiDocumentationUrl: "https://momodeveloper.mtn.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["subscriptionKey", "apiUser", "apiKey"],
      requiredForDisburse: ["disbursementSubscriptionKey", "disbursementApiUser", "disbursementApiKey"],
      optional: ["targetEnvironment", "webhookSecret"],
    },
    build: createMtnMomoConnector,
  },
  {
    protocol: "safaricom-daraja",
    name: "Safaricom M-Pesa Daraja",
    apiDocumentationUrl: "https://developer.safaricom.co.ke",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["consumerKey", "consumerSecret", "shortCode", "passkey"],
      requiredForDisburse: ["consumerKey", "consumerSecret", "shortCode", "initiatorName", "securityCredential", "resultUrl"],
      optional: ["callbackUrl", "timeoutUrl", "transactionType", "commandId"],
    },
    build: createSafaricomDarajaConnector,
  },
  {
    protocol: "vodacom-mpesa",
    name: "Vodacom / Vodafone M-Pesa OpenAPI",
    apiDocumentationUrl: "https://openapiportal.m-pesa.com",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey", "serviceProviderCode"],
      requiredForDisburse: ["apiKey", "serviceProviderCode"],
      optional: ["market", "origin", "webhookSecret"],
    },
    build: createVodacomMpesaConnector,
  },
  {
    protocol: "airtel-money",
    name: "Airtel Money Africa Open API",
    apiDocumentationUrl: "https://developers.airtel.africa",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret"],
      requiredForDisburse: ["clientId", "clientSecret", "pin"],
      optional: ["webhookSecret"],
    },
    build: createAirtelMoneyConnector,
  },
  {
    protocol: "wave",
    name: "Wave Business API",
    apiDocumentationUrl: "https://docs.wave.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey"],
      requiredForDisburse: ["apiKey"],
      optional: ["webhookSecret"],
    },
    build: createWaveConnector,
  },
  {
    protocol: "orange-money",
    name: "Orange Money WebPay API",
    apiDocumentationUrl: "https://developer.orange.com",
    supportedOperations: ["collect", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "merchantKey"],
      requiredForDisburse: [],
      optional: ["countrySlug", "returnUrl", "cancelUrl", "notifUrl", "expectedNotifToken", "useSandboxCurrency"],
    },
    build: createOrangeMoneyConnector,
  },
  {
    protocol: "telebirr",
    name: "Ethio Telecom Telebirr OpenAPI",
    apiDocumentationUrl: "https://developerportal.ethiotelebirr.et",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["fabricAppId", "appSecret", "merchantAppId", "merchantCode"],
      requiredForDisburse: ["fabricAppId", "appSecret", "merchantAppId", "merchantCode"],
      optional: ["notifyUrl", "webhookSecret"],
    },
    build: createTelebirrConnector,
  },
  {
    protocol: "moov-money",
    name: "Moov Africa / Flooz OpenAPI",
    apiDocumentationUrl: "https://developers.moov-africa.com",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["merchantId", "apiKey", "apiSecret"],
      requiredForDisburse: ["merchantId", "apiKey", "apiSecret"],
      optional: ["callbackUrl", "webhookSecret"],
    },
    build: createMoovMoneyConnector,
  },
  {
    protocol: "yas-mvola",
    name: "Axian Telecom MVola & Mixx by Yas OpenAPI",
    apiDocumentationUrl: "https://www.mvola.mg",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "partnerMsisdn"],
      requiredForDisburse: ["clientId", "clientSecret", "partnerMsisdn"],
      optional: ["partnerName", "webhookSecret"],
    },
    build: createYasMvolaConnector,
  },
  {
    protocol: "ecocash",
    name: "EcoCash Open API",
    apiDocumentationUrl: "https://developers.ecocash.co.zw",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey", "merchantCode"],
      requiredForDisburse: ["apiKey", "merchantCode", "merchantPin"],
      optional: ["webhookSecret"],
    },
    build: createEcoCashConnector,
  },
  {
    protocol: "zeepay",
    name: "Zeepay Mobile Money API",
    apiDocumentationUrl: "https://myzeepay.com",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "apiKey"],
      requiredForDisburse: ["clientId", "clientSecret", "apiKey"],
      optional: ["callbackUrl", "webhookSecret"],
    },
    build: createZeepayConnector,
  },
  {
    protocol: "afrimoney",
    name: "Africell Afrimoney OpenAPI",
    apiDocumentationUrl: "https://www.afrimoney.com",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey", "merchantId"],
      requiredForDisburse: ["apiKey", "merchantId", "pin"],
      optional: ["webhookSecret"],
    },
    build: createAfrimoneyConnector,
  },
  {
    protocol: "wizall",
    name: "Wizall Money Merchant API",
    apiDocumentationUrl: "https://www.wizall.com",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "merchantCode"],
      requiredForDisburse: ["clientId", "clientSecret", "merchantCode"],
      optional: ["webhookSecret"],
    },
    build: createWizallConnector,
  },
  {
    protocol: "palmpay",
    name: "PalmPay Open Platform API",
    apiDocumentationUrl: "https://developer.palmpay.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["appId", "merchantId", "apiKey"],
      requiredForDisburse: ["appId", "merchantId", "apiKey"],
      optional: ["notifyUrl", "webhookSecret"],
    },
    build: createPalmPayConnector,
  },
  {
    protocol: "waafi-hormuud",
    name: "WaafiPay / Hormuud / Telesom ASM API",
    apiDocumentationUrl: "https://docs.waafipay.com",
    supportedOperations: ["collect", "disburse", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["merchantUid", "apiUserId", "apiKey"],
      requiredForDisburse: ["merchantUid", "apiUserId", "apiKey"],
      optional: ["webhookSecret"],
    },
    build: createWaafiHormuudConnector,
  },
  {
    protocol: "standard-momo",
    name: "Standardized National Mobile Money OpenAPI",
    apiDocumentationUrl: "https://connect.loomapay.com/docs/standard-momo",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey", "merchantId"],
      requiredForDisburse: ["apiKey", "merchantId"],
      optional: ["gatewayUrl", "callbackUrl", "webhookSecret"],
    },
    build: createStandardMomoConnector,
  },
]);

const BANK_PROTOCOL_DEFINITIONS = Object.freeze([
  {
    protocol: "ecobank-open-banking",
    name: "Ecobank Omni & Rapidtransfer Open Banking API",
    apiDocumentationUrl: "https://developer.ecobank.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["affiliateCode", "webhookSecret"],
    },
    build: createEcobankOpenBankingConnector,
  },
  {
    protocol: "uba-open-banking",
    name: "United Bank for Africa (UBA) Open Banking API",
    apiDocumentationUrl: "https://developer.ubagroup.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["webhookSecret"],
    },
    build: createUbaOpenBankingConnector,
  },
  {
    protocol: "absa-open-banking",
    name: "Absa Africa Open Banking API",
    apiDocumentationUrl: "https://developer.absa.africa",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["webhookSecret"],
    },
    build: createAbsaOpenBankingConnector,
  },
  {
    protocol: "standard-bank-open-banking",
    name: "Standard Bank / Stanbic Africa Open Banking API",
    apiDocumentationUrl: "https://developer.standardbank.co.za",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["webhookSecret"],
    },
    build: createStandardBankOpenBankingConnector,
  },
  {
    protocol: "fnb-open-banking",
    name: "First National Bank (FNB) Open Banking API",
    apiDocumentationUrl: "https://developer.firstrand.co.za",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["webhookSecret"],
    },
    build: createFnbOpenBankingConnector,
  },
  {
    protocol: "equity-jenga-api",
    name: "Equity Bank Jenga HQ Open API",
    apiDocumentationUrl: "https://api.finserve.africa",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey", "merchantCode", "consumerSecret", "sourceAccountNumber"],
      requiredForDisburse: ["apiKey", "merchantCode", "consumerSecret", "sourceAccountNumber"],
      optional: ["webhookSecret"],
    },
    build: createEquityJengaConnector,
  },
  {
    protocol: "kcb-buni-api",
    name: "KCB Bank Buni Open API",
    apiDocumentationUrl: "https://buni.kcbgroup.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["consumerKey", "consumerSecret", "sourceAccountNumber"],
      requiredForDisburse: ["consumerKey", "consumerSecret", "sourceAccountNumber"],
      optional: ["webhookSecret"],
    },
    build: createKcbBuniConnector,
  },
  {
    protocol: "access-open-banking",
    name: "Access Bank Open Banking API",
    apiDocumentationUrl: "https://developer.accessbankplc.com",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "subscriptionKey", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "subscriptionKey", "sourceAccountNumber"],
      optional: ["webhookSecret"],
    },
    build: createAccessOpenBankingConnector,
  },
  {
    protocol: "nibss-nip",
    name: "Nigeria Inter-Bank Settlement System (NIBSS NIP)",
    apiDocumentationUrl: "https://nibss-plc.com.ng",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["institutionCode", "callbackUrl", "webhookSecret"],
    },
    build: createNibssNipConnector,
  },
  {
    protocol: "ghipss-gip",
    name: "Ghana Interbank Payment and Settlement Systems (GhIPSS GIP)",
    apiDocumentationUrl: "https://ghipss.net",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["institutionCode", "callbackUrl", "webhookSecret"],
    },
    build: createGhipssGipConnector,
  },
  {
    protocol: "pesalink-ipsl",
    name: "IPSL PesaLink ISO 20022 Instant Bank Transfer (Kenya)",
    apiDocumentationUrl: "https://ipsl.co.ke",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["institutionCode", "callbackUrl", "webhookSecret"],
    },
    build: createPesaLinkConnector,
  },
  {
    protocol: "payshap-bankserv",
    name: "BankservAfrica PayShap & RTC Instant Clearing (South Africa)",
    apiDocumentationUrl: "https://www.payshap.co.za",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["institutionCode", "callbackUrl", "webhookSecret"],
    },
    build: createPayShapConnector,
  },
  {
    protocol: "ipn-egypt",
    name: "Egypt Instant Payment Network (IPN / InstaPay)",
    apiDocumentationUrl: "https://www.ipn.eg",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["institutionCode", "callbackUrl", "webhookSecret"],
    },
    build: createIpnEgyptConnector,
  },
  {
    protocol: "gim-uemoa",
    name: "GIM-UEMOA Regional Interbank Switch (WAEMU / XOF)",
    apiDocumentationUrl: "https://www.gim-uemoa.org",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["institutionCode", "callbackUrl", "webhookSecret"],
    },
    build: createGimUemoaConnector,
  },
  {
    protocol: "gimac-cemac",
    name: "GIMACPAY Regional Interbank Switch (CEMAC / XAF)",
    apiDocumentationUrl: "https://www.gimac-afrique.org",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["clientId", "clientSecret", "sourceAccountNumber"],
      requiredForDisburse: ["clientId", "clientSecret", "sourceAccountNumber"],
      optional: ["institutionCode", "callbackUrl", "webhookSecret"],
    },
    build: createGimacCemacConnector,
  },
  {
    protocol: "standard-bank-eft",
    name: "Standardized National Interbank EFT / RTGS / NIP OpenAPI",
    apiDocumentationUrl: "https://connect.loomapay.com/docs/standard-bank-eft",
    supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],
    webhookSupported: true,
    credentialFields: {
      requiredForCollect: ["apiKey", "merchantId", "sourceAccountNumber"],
      requiredForDisburse: ["apiKey", "merchantId", "sourceAccountNumber"],
      optional: ["gatewayUrl", "callbackUrl", "webhookSecret"],
    },
    build: createStandardBankEftConnector,
  },
]);

const PROTOCOL_BY_KEY = new Map(
  PROTOCOL_DEFINITIONS.map((def) => [def.protocol, def])
);

const BANK_PROTOCOL_BY_KEY = new Map(
  BANK_PROTOCOL_DEFINITIONS.map((def) => [def.protocol, def])
);

const PROTOCOL_BY_DOC_URL = new Map([
  ["https://momodeveloper.mtn.com", PROTOCOL_BY_KEY.get("mtn-momo")],
  ["https://developer.safaricom.co.ke", PROTOCOL_BY_KEY.get("safaricom-daraja")],
  ["https://developer.safaricom.et", PROTOCOL_BY_KEY.get("safaricom-daraja")],
  ["https://openapiportal.m-pesa.com", PROTOCOL_BY_KEY.get("vodacom-mpesa")],
  ["https://developers.airtel.africa", PROTOCOL_BY_KEY.get("airtel-money")],
  ["https://docs.wave.com", PROTOCOL_BY_KEY.get("wave")],
  ["https://developer.orange.com", PROTOCOL_BY_KEY.get("orange-money")],
  ["https://developerportal.ethiotelebirr.et", PROTOCOL_BY_KEY.get("telebirr")],
  ["https://developers.moov-africa.com", PROTOCOL_BY_KEY.get("moov-money")],
  ["https://www.mvola.mg", PROTOCOL_BY_KEY.get("yas-mvola")],
  ["https://devapi.mvola.mg", PROTOCOL_BY_KEY.get("yas-mvola")],
  ["https://developers.ecocash.co.zw", PROTOCOL_BY_KEY.get("ecocash")],
  ["https://myzeepay.com", PROTOCOL_BY_KEY.get("zeepay")],
  ["https://api.myzeepay.com", PROTOCOL_BY_KEY.get("zeepay")],
  ["https://www.afrimoney.com", PROTOCOL_BY_KEY.get("afrimoney")],
  ["https://api.afrimoney.com", PROTOCOL_BY_KEY.get("afrimoney")],
  ["https://www.wizall.com", PROTOCOL_BY_KEY.get("wizall")],
  ["https://api.wizall.com", PROTOCOL_BY_KEY.get("wizall")],
  ["https://developer.palmpay.com", PROTOCOL_BY_KEY.get("palmpay")],
  ["https://docs.waafipay.com", PROTOCOL_BY_KEY.get("waafi-hormuud")],
  ["https://api.waafipay.net", PROTOCOL_BY_KEY.get("waafi-hormuud")],
]);

function normalizeDocUrl(url) {
  if (typeof url !== "string" || !url.trim()) return null;
  try {
    const parsed = new URL(url.trim());
    return `${parsed.protocol}//${parsed.hostname}`.toLowerCase();
  } catch {
    return null;
  }
}

function resolveProtocolKeyByProviderId(rawId) {
  if (typeof rawId !== "string" || !rawId.trim()) return null;
  const id = rawId.trim().toLowerCase();
  if (!/^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return null;

  if (id.endsWith("-mtn-momo")) return "mtn-momo";
  if (id === "ke-mpesa" || id === "et-mpesa") return "safaricom-daraja";
  if (id.endsWith("-mpesa") || id === "gh-telecel-cash" || id === "eg-vodafone-cash") return "vodacom-mpesa";
  if (id.endsWith("-airtel-money") || id === "ng-smartcash") return "airtel-money";
  if (id.endsWith("-wave")) return "wave";
  if (id.endsWith("-orange-money") || id === "eg-orange-cash") return "orange-money";
  if (id === "et-telebirr") return "telebirr";
  if (id.endsWith("-moov-money") || id === "tg-flooz" || id === "eg-eand-money") return "moov-money";
  if (id.endsWith("-mvola") || id.endsWith("-mixx-by-yas")) return "yas-mvola";
  if (id.endsWith("-ecocash")) return "ecocash";
  if (id.endsWith("-zeepay")) return "zeepay";
  if (id.endsWith("-afrimoney")) return "afrimoney";
  if (id.endsWith("-wizall")) return "wizall";
  if (id === "ng-palmpay") return "palmpay";
  if (id === "dj-waafi" || id === "so-evc-plus" || id === "so-zaad" || id === "so-sahal") {
    return "waafi-hormuud";
  }

  return "standard-momo";
}

const WAEMU_COUNTRIES = new Set(["BJ", "BF", "CI", "GW", "ML", "NE", "SN", "TG"]);
const CEMAC_COUNTRIES = new Set(["CM", "CF", "TD", "CG", "GQ", "GA"]);

function resolveBankProtocolKey(bank) {
  if (!bank || typeof bank !== "object") return null;
  const brandSlug = typeof bank.brand_slug === "string" ? bank.brand_slug.trim().toLowerCase() : "";
  const slug = typeof bank.slug === "string" ? bank.slug.trim().toLowerCase() : "";
  const id = typeof bank.id === "string" ? bank.id.trim().toLowerCase() : "";
  const country =
    typeof bank.country === "string" && bank.country.trim()
      ? bank.country.trim().toUpperCase()
      : /^[a-z]{2}-bank-/.test(id)
        ? id.slice(0, 2).toUpperCase()
        : "";

  if (!brandSlug && !slug && !id) return null;

  if (brandSlug === "ecobank" || slug.startsWith("ecobank-")) return "ecobank-open-banking";
  if (brandSlug === "uba" || slug.startsWith("uba-") || slug.startsWith("united-bank-for-africa")) {
    return "uba-open-banking";
  }
  if (brandSlug === "absa" || slug.startsWith("absa-")) return "absa-open-banking";
  if (
    brandSlug === "standard-bank" ||
    brandSlug === "stanbic-ibtc" ||
    slug.startsWith("standard-bank-") ||
    slug.startsWith("stanbic-")
  ) {
    return "standard-bank-open-banking";
  }
  if (brandSlug === "fnb" || slug.startsWith("fnb-") || slug.startsWith("first-national-bank")) {
    return "fnb-open-banking";
  }
  if (brandSlug === "equity-bank" || slug.startsWith("equity-")) return "equity-jenga-api";
  if (brandSlug === "kcb" || slug.startsWith("kcb-")) return "kcb-buni-api";
  if (brandSlug === "access-bank" || slug.startsWith("access-bank")) return "access-open-banking";

  if (country === "NG") return "nibss-nip";
  if (country === "GH") return "ghipss-gip";
  if (country === "KE") return "pesalink-ipsl";
  if (country === "ZA") return "payshap-bankserv";
  if (country === "EG") return "ipn-egypt";
  if (WAEMU_COUNTRIES.has(country)) return "gim-uemoa";
  if (CEMAC_COUNTRIES.has(country)) return "gimac-cemac";

  return "standard-bank-eft";
}

export function getConnectorProtocolDefinitions() {
  return PROTOCOL_DEFINITIONS.map((def) => ({
    protocol: def.protocol,
    name: def.name,
    apiDocumentationUrl: def.apiDocumentationUrl,
    supportedOperations: [...def.supportedOperations],
    webhookSupported: def.webhookSupported,
    credentialFields: {
      requiredForCollect: [...def.credentialFields.requiredForCollect],
      requiredForDisburse: [...def.credentialFields.requiredForDisburse],
      optional: [...def.credentialFields.optional],
    },
  }));
}

export function getBankConnectorProtocolDefinitions() {
  return BANK_PROTOCOL_DEFINITIONS.map((def) => ({
    protocol: def.protocol,
    name: def.name,
    apiDocumentationUrl: def.apiDocumentationUrl,
    supportedOperations: [...def.supportedOperations],
    webhookSupported: def.webhookSupported,
    credentialFields: {
      requiredForCollect: [...def.credentialFields.requiredForCollect],
      requiredForDisburse: [...def.credentialFields.requiredForDisburse],
      optional: [...def.credentialFields.optional],
    },
  }));
}

export function getConnectorAdapterDefinition(provider) {
  if (!provider || typeof provider !== "object") return null;
  if (provider.integration_status === "inactive" || provider.integration_status === "deprecated") {
    return null;
  }

  const normalizedUrl = normalizeDocUrl(provider.api_documentation_url);
  if (normalizedUrl && PROTOCOL_BY_DOC_URL.has(normalizedUrl)) {
    return PROTOCOL_BY_DOC_URL.get(normalizedUrl) ?? null;
  }

  const protocolKey = resolveProtocolKeyByProviderId(provider.id);
  if (protocolKey) {
    return PROTOCOL_BY_KEY.get(protocolKey) ?? null;
  }

  return null;
}

export function getBankConnectorAdapterDefinition(bank) {
  if (!bank || typeof bank !== "object") return null;
  if (bank.integration_status === "inactive" || bank.integration_status === "deprecated") {
    return null;
  }
  const protocolKey = resolveBankProtocolKey(bank);
  if (!protocolKey) return null;
  return BANK_PROTOCOL_BY_KEY.get(protocolKey) ?? null;
}

export function getConnectorAdapterProtocol(provider) {
  return getConnectorAdapterDefinition(provider)?.protocol ?? null;
}

export function getBankConnectorAdapterProtocol(bank) {
  return getBankConnectorAdapterDefinition(bank)?.protocol ?? null;
}

export function hasConnectorAdapter(provider) {
  return getConnectorAdapterDefinition(provider) !== null;
}

export function hasBankConnectorAdapter(bank) {
  return getBankConnectorAdapterDefinition(bank) !== null;
}

export function getImplementedConnectorIds() {
  return getMobileMoneyProviders()
    .filter((provider) => hasConnectorAdapter(provider))
    .map((provider) => provider.id);
}

export function getImplementedBankConnectorIds() {
  return getBankProviders()
    .filter((bank) => hasBankConnectorAdapter(bank))
    .map((bank) => bank.id);
}

export function listAvailableConnectorAdapters() {
  return getMobileMoneyProviders()
    .map((provider) => {
      const def = getConnectorAdapterDefinition(provider);
      if (!def) return null;
      return {
        providerId: provider.id,
        name: provider.name,
        countryCode: provider.country,
        countryName: provider.country_name,
        currency: provider.currency,
        protocol: def.protocol,
        protocolName: def.name,
        apiDocumentationUrl: provider.api_documentation_url,
        integrationStatus: provider.integration_status,
        supportedOperations: [...def.supportedOperations],
        webhookSupported: def.webhookSupported,
        credentialFields: {
          requiredForCollect: [...def.credentialFields.requiredForCollect],
          requiredForDisburse: [...def.credentialFields.requiredForDisburse],
          optional: [...def.credentialFields.optional],
        },
      };
    })
    .filter(Boolean);
}

export function listAvailableBankConnectorAdapters() {
  return getBankProviders()
    .map((bank) => {
      const def = getBankConnectorAdapterDefinition(bank);
      if (!def) return null;
      return {
        providerId: bank.id,
        providerType: "bank",
        bankSlug: bank.slug,
        bankCode: bank.code,
        name: bank.name,
        shortName: bank.short_name,
        countryCode: bank.country,
        countryName: bank.country_name,
        currency: bank.currency,
        bankType: bank.type,
        brandSlug: bank.brand_slug,
        brandDomain: bank.brand_domain,
        protocol: def.protocol,
        protocolName: def.name,
        apiDocumentationUrl: def.apiDocumentationUrl,
        integrationStatus: bank.integration_status,
        supportedOperations: [...def.supportedOperations],
        webhookSupported: def.webhookSupported,
        credentialFields: {
          requiredForCollect: [...def.credentialFields.requiredForCollect],
          requiredForDisburse: [...def.credentialFields.requiredForDisburse],
          optional: [...def.credentialFields.optional],
        },
      };
    })
    .filter(Boolean);
}

export function createBankConnector(bankIdOrSlug, config = {}, options = {}) {
  if (typeof bankIdOrSlug !== "string" || !bankIdOrSlug.trim()) {
    throw new ConnectorNotImplementedError(String(bankIdOrSlug ?? ""));
  }
  const normalized = bankIdOrSlug.trim().toLowerCase();
  let bankRecord = null;
  try {
    bankRecord = getBankProvider(normalized);
  } catch {
    bankRecord = null;
  }

  if (!bankRecord) {
    throw new ConnectorNotImplementedError(normalized);
  }

  const def = getBankConnectorAdapterDefinition(bankRecord);
  if (!def) {
    throw new ConnectorNotImplementedError(normalized);
  }

  return def.build(bankRecord, config, options);
}

export function createConnector(providerId, config = {}, options = {}) {
  if (typeof providerId !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(providerId.trim())) {
    throw new ConnectorNotImplementedError(String(providerId ?? ""));
  }

  const normalizedId = providerId.trim().toLowerCase();

  // Check if this is a bank provider ID (<cc>-bank-<slug>)
  if (/^[a-z]{2}-bank-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedId)) {
    return createBankConnector(normalizedId, config, options);
  }

  // Check mobile-money provider (<cc>-<slug>)
  if (/^[a-z]{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedId)) {
    const countryCode = normalizedId.slice(0, 2).toUpperCase();
    let providerRecord = null;
    try {
      providerRecord = getMobileMoneyProvider(countryCode, normalizedId);
    } catch {
      providerRecord = null;
    }
    if (providerRecord) {
      const def = getConnectorAdapterDefinition(providerRecord);
      if (!def) {
        throw new ConnectorNotImplementedError(normalizedId);
      }
      return def.build(providerRecord, config, options);
    }
  }

  // Also allow resolving by bank slug directly (e.g., "absa-bank-ghana")
  const bankRecord = getBankProvider(normalizedId);
  if (bankRecord) {
    const bankDef = getBankConnectorAdapterDefinition(bankRecord);
    if (bankDef) {
      return bankDef.build(bankRecord, config, options);
    }
  }

  throw new ConnectorNotImplementedError(normalizedId);
}

export {
  createMtnMomoConnector,
  createSafaricomDarajaConnector,
  createVodacomMpesaConnector,
  createAirtelMoneyConnector,
  createWaveConnector,
  createOrangeMoneyConnector,
  createTelebirrConnector,
  createMoovMoneyConnector,
  createYasMvolaConnector,
  createEcoCashConnector,
  createZeepayConnector,
  createAfrimoneyConnector,
  createWizallConnector,
  createPalmPayConnector,
  createWaafiHormuudConnector,
  createStandardMomoConnector,
  createEcobankOpenBankingConnector,
  createUbaOpenBankingConnector,
  createAbsaOpenBankingConnector,
  createStandardBankOpenBankingConnector,
  createFnbOpenBankingConnector,
  createEquityJengaConnector,
  createKcbBuniConnector,
  createAccessOpenBankingConnector,
  createNibssNipConnector,
  createGhipssGipConnector,
  createPesaLinkConnector,
  createPayShapConnector,
  createIpnEgyptConnector,
  createGimUemoaConnector,
  createGimacCemacConnector,
  createStandardBankEftConnector,
  ConnectorConfigurationError,
  ConnectorNotImplementedError,
  ConnectorRequestError,
  ConnectorUnsupportedOperationError,
  ConnectorValidationError,
  ConnectorWebhookError,
};

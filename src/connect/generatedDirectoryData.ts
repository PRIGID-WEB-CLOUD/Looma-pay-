// AUTO-GENERATED FILE — DO NOT EDIT DIRECTLY.
// Generated from packages/looma-pay-connect/data via: npm run sync:connect

import type {
  BankRecord,
  BrandRecord,
  CountryIndexEntry,
  CountryMetadata,
  MobileMoneyFile,
} from '../../packages/looma-pay-connect/packages/js-sdk/src/index.js';

export interface GeneratedConnectDirectoryDataset {
  countries: CountryIndexEntry[];
  brands: BrandRecord[];
  metadataByCountry: Record<string, CountryMetadata>;
  banksByCountry: Record<string, BankRecord[]>;
  mobileMoneyByCountry: Record<string, MobileMoneyFile>;
}

export const GENERATED_CONNECT_DIRECTORY_DATA: GeneratedConnectDirectoryDataset = {
  "countries": [
    {
      "code": "AO",
      "name": "Angola",
      "calling_code": "+244",
      "currency": "AOA",
      "currencies": [
        "AOA"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ao-unitel-money",
        "ao-afrimoney"
      ]
    },
    {
      "code": "BF",
      "name": "Burkina Faso",
      "calling_code": "+226",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 4,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "bf-orange-money",
        "bf-moov-money",
        "bf-wave",
        "bf-wizall"
      ]
    },
    {
      "code": "BI",
      "name": "Burundi",
      "calling_code": "+257",
      "currency": "BIF",
      "currencies": [
        "BIF"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "bi-ecocash",
        "bi-lumicash",
        "bi-cashtel"
      ]
    },
    {
      "code": "BJ",
      "name": "Benin",
      "calling_code": "+229",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 6,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "bj-mtn-momo",
        "bj-moov-money",
        "bj-celtiis-cash"
      ]
    },
    {
      "code": "BW",
      "name": "Botswana",
      "calling_code": "+267",
      "currency": "BWP",
      "currencies": [
        "BWP"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "bw-orange-money",
        "bw-poso-money"
      ]
    },
    {
      "code": "CD",
      "name": "Democratic Republic of the Congo",
      "calling_code": "+243",
      "currency": "CDF",
      "currencies": [
        "CDF",
        "USD"
      ],
      "banks_available": true,
      "bank_count": 6,
      "mobile_money_available": true,
      "mobile_money_provider_count": 4,
      "verified_mobile_money_provider_count": 4,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "cd-mpesa",
        "cd-airtel-money",
        "cd-orange-money",
        "cd-afrimoney"
      ]
    },
    {
      "code": "CF",
      "name": "Central African Republic",
      "calling_code": "+236",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "cf-orange-money"
      ]
    },
    {
      "code": "CG",
      "name": "Republic of the Congo",
      "calling_code": "+242",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "banks_available": true,
      "bank_count": 4,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "cg-mtn-momo",
        "cg-airtel-money"
      ]
    },
    {
      "code": "CI",
      "name": "Côte d'Ivoire",
      "calling_code": "+225",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 8,
      "mobile_money_available": true,
      "mobile_money_provider_count": 6,
      "verified_mobile_money_provider_count": 5,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ci-mtn-momo",
        "ci-orange-money",
        "ci-moov-money",
        "ci-wave",
        "ci-wizall",
        "ci-zeepay"
      ]
    },
    {
      "code": "CM",
      "name": "Cameroon",
      "calling_code": "+237",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "banks_available": true,
      "bank_count": 6,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "cm-mtn-momo",
        "cm-orange-money",
        "cm-wave"
      ]
    },
    {
      "code": "CV",
      "name": "Cabo Verde",
      "calling_code": "+238",
      "currency": "CVE",
      "currencies": [
        "CVE"
      ],
      "banks_available": true,
      "bank_count": 4,
      "mobile_money_available": false,
      "mobile_money_provider_count": 0,
      "verified_mobile_money_provider_count": 0,
      "mobile_money_research_status": "requires_further_research",
      "mobile_money_providers": []
    },
    {
      "code": "DJ",
      "name": "Djibouti",
      "calling_code": "+253",
      "currency": "DJF",
      "currencies": [
        "DJF"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "dj-d-money",
        "dj-waafi"
      ]
    },
    {
      "code": "DZ",
      "name": "Algeria",
      "calling_code": "+213",
      "currency": "DZD",
      "currencies": [
        "DZD"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "partial",
      "mobile_money_providers": [
        "dz-baridimob"
      ]
    },
    {
      "code": "EG",
      "name": "Egypt",
      "calling_code": "+20",
      "currency": "EGP",
      "currencies": [
        "EGP"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "eg-vodafone-cash",
        "eg-orange-cash",
        "eg-eand-money"
      ]
    },
    {
      "code": "ER",
      "name": "Eritrea",
      "calling_code": "+291",
      "currency": "ERN",
      "currencies": [
        "ERN"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": false,
      "mobile_money_provider_count": 0,
      "verified_mobile_money_provider_count": 0,
      "mobile_money_research_status": "requires_further_research",
      "mobile_money_providers": []
    },
    {
      "code": "ET",
      "name": "Ethiopia",
      "calling_code": "+251",
      "currency": "ETB",
      "currencies": [
        "ETB"
      ],
      "banks_available": true,
      "bank_count": 4,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "et-telebirr",
        "et-mpesa"
      ]
    },
    {
      "code": "GA",
      "name": "Gabon",
      "calling_code": "+241",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ga-airtel-money",
        "ga-moov-money"
      ]
    },
    {
      "code": "GH",
      "name": "Ghana",
      "calling_code": "+233",
      "currency": "GHS",
      "currencies": [
        "GHS"
      ],
      "banks_available": true,
      "bank_count": 24,
      "mobile_money_available": true,
      "mobile_money_provider_count": 4,
      "verified_mobile_money_provider_count": 4,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "gh-mtn-momo",
        "gh-telecel-cash",
        "gh-at-money",
        "gh-zeepay"
      ]
    },
    {
      "code": "GM",
      "name": "The Gambia",
      "calling_code": "+220",
      "currency": "GMD",
      "currencies": [
        "GMD"
      ],
      "banks_available": true,
      "bank_count": 6,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "gm-afrimoney",
        "gm-qmoney",
        "gm-wave"
      ]
    },
    {
      "code": "GN",
      "name": "Guinea",
      "calling_code": "+224",
      "currency": "GNF",
      "currencies": [
        "GNF"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "gn-orange-money",
        "gn-mtn-momo"
      ]
    },
    {
      "code": "GQ",
      "name": "Equatorial Guinea",
      "calling_code": "+240",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": false,
      "mobile_money_provider_count": 0,
      "verified_mobile_money_provider_count": 0,
      "mobile_money_research_status": "requires_further_research",
      "mobile_money_providers": []
    },
    {
      "code": "GW",
      "name": "Guinea-Bissau",
      "calling_code": "+245",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 4,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "gw-orange-money",
        "gw-mtn-momo"
      ]
    },
    {
      "code": "KE",
      "name": "Kenya",
      "calling_code": "+254",
      "currency": "KES",
      "currencies": [
        "KES"
      ],
      "banks_available": true,
      "bank_count": 11,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ke-mpesa",
        "ke-airtel-money"
      ]
    },
    {
      "code": "KM",
      "name": "Comoros",
      "calling_code": "+269",
      "currency": "KMF",
      "currencies": [
        "KMF"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "km-mvola",
        "km-holo"
      ]
    },
    {
      "code": "LR",
      "name": "Liberia",
      "calling_code": "+231",
      "currency": "LRD",
      "currencies": [
        "LRD",
        "USD"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "lr-mtn-momo",
        "lr-orange-money"
      ]
    },
    {
      "code": "LS",
      "name": "Lesotho",
      "calling_code": "+266",
      "currency": "LSL",
      "currencies": [
        "LSL",
        "ZAR"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ls-mpesa",
        "ls-ecocash",
        "ls-mywallet"
      ]
    },
    {
      "code": "LY",
      "name": "Libya",
      "calling_code": "+218",
      "currency": "LYD",
      "currencies": [
        "LYD"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "partial",
      "mobile_money_providers": [
        "ly-sadad"
      ]
    },
    {
      "code": "MA",
      "name": "Morocco",
      "calling_code": "+212",
      "currency": "MAD",
      "currencies": [
        "MAD"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ma-orange-money",
        "ma-al-barid-bank",
        "ma-inwi-money"
      ]
    },
    {
      "code": "MG",
      "name": "Madagascar",
      "calling_code": "+261",
      "currency": "MGA",
      "currencies": [
        "MGA"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "mg-mvola",
        "mg-orange-money",
        "mg-airtel-money"
      ]
    },
    {
      "code": "ML",
      "name": "Mali",
      "calling_code": "+223",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 4,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ml-orange-money",
        "ml-moov-money",
        "ml-wizall",
        "ml-wave"
      ]
    },
    {
      "code": "MR",
      "name": "Mauritania",
      "calling_code": "+222",
      "currency": "MRU",
      "currencies": [
        "MRU"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "mr-bankily",
        "mr-masrivi",
        "mr-moov-money"
      ]
    },
    {
      "code": "MU",
      "name": "Mauritius",
      "calling_code": "+230",
      "currency": "MUR",
      "currencies": [
        "MUR"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "mu-myt-money"
      ]
    },
    {
      "code": "MW",
      "name": "Malawi",
      "calling_code": "+265",
      "currency": "MWK",
      "currencies": [
        "MWK"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "mw-airtel-money",
        "mw-tnm-mpamba"
      ]
    },
    {
      "code": "MZ",
      "name": "Mozambique",
      "calling_code": "+258",
      "currency": "MZN",
      "currencies": [
        "MZN"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 4,
      "verified_mobile_money_provider_count": 4,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "mz-mpesa",
        "mz-emola",
        "mz-mkesh",
        "mz-zeepay"
      ]
    },
    {
      "code": "NA",
      "name": "Namibia",
      "calling_code": "+264",
      "currency": "NAD",
      "currencies": [
        "NAD",
        "ZAR"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "partial",
      "mobile_money_providers": [
        "na-mtc-maris"
      ]
    },
    {
      "code": "NE",
      "name": "Niger",
      "calling_code": "+227",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ne-zamani-cash",
        "ne-airtel-money",
        "ne-moov-money"
      ]
    },
    {
      "code": "NG",
      "name": "Nigeria",
      "calling_code": "+234",
      "currency": "NGN",
      "currencies": [
        "NGN"
      ],
      "banks_available": true,
      "bank_count": 24,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ng-mtn-momo",
        "ng-smartcash",
        "ng-palmpay"
      ]
    },
    {
      "code": "RW",
      "name": "Rwanda",
      "calling_code": "+250",
      "currency": "RWF",
      "currencies": [
        "RWF"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "rw-mtn-momo",
        "rw-airtel-money"
      ]
    },
    {
      "code": "SC",
      "name": "Seychelles",
      "calling_code": "+248",
      "currency": "SCR",
      "currencies": [
        "SCR"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "sc-airtel-money"
      ]
    },
    {
      "code": "SD",
      "name": "Sudan",
      "calling_code": "+249",
      "currency": "SDG",
      "currencies": [
        "SDG"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "partial",
      "mobile_money_providers": [
        "sd-bede",
        "sd-mtn-momo"
      ]
    },
    {
      "code": "SL",
      "name": "Sierra Leone",
      "calling_code": "+232",
      "currency": "SLE",
      "currencies": [
        "SLE"
      ],
      "banks_available": true,
      "bank_count": 6,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "sl-orange-money",
        "sl-afrimoney",
        "sl-zeepay"
      ]
    },
    {
      "code": "SN",
      "name": "Senegal",
      "calling_code": "+221",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 9,
      "mobile_money_available": true,
      "mobile_money_provider_count": 4,
      "verified_mobile_money_provider_count": 4,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "sn-orange-money",
        "sn-wave",
        "sn-mixx-by-yas",
        "sn-wizall"
      ]
    },
    {
      "code": "SO",
      "name": "Somalia",
      "calling_code": "+252",
      "currency": "SOS",
      "currencies": [
        "SOS",
        "USD"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "so-evc-plus",
        "so-zaad",
        "so-sahal"
      ]
    },
    {
      "code": "SS",
      "name": "South Sudan",
      "calling_code": "+211",
      "currency": "SSP",
      "currencies": [
        "SSP"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ss-mtn-momo",
        "ss-mgurush"
      ]
    },
    {
      "code": "ST",
      "name": "São Tomé and Príncipe",
      "calling_code": "+239",
      "currency": "STN",
      "currencies": [
        "STN"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": false,
      "mobile_money_provider_count": 0,
      "verified_mobile_money_provider_count": 0,
      "mobile_money_research_status": "requires_further_research",
      "mobile_money_providers": []
    },
    {
      "code": "SZ",
      "name": "Eswatini",
      "calling_code": "+268",
      "currency": "SZL",
      "currencies": [
        "SZL",
        "ZAR"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "sz-mtn-momo"
      ]
    },
    {
      "code": "TD",
      "name": "Chad",
      "calling_code": "+235",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "banks_available": true,
      "bank_count": 4,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 2,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "td-airtel-money",
        "td-konoom"
      ]
    },
    {
      "code": "TG",
      "name": "Togo",
      "calling_code": "+228",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "banks_available": true,
      "bank_count": 6,
      "mobile_money_available": true,
      "mobile_money_provider_count": 2,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "tg-mixx-by-yas",
        "tg-flooz"
      ]
    },
    {
      "code": "TN",
      "name": "Tunisia",
      "calling_code": "+216",
      "currency": "TND",
      "currencies": [
        "TND"
      ],
      "banks_available": true,
      "bank_count": 3,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "tn-d17",
        "tn-edinar",
        "tn-orange-money"
      ]
    },
    {
      "code": "TZ",
      "name": "Tanzania",
      "calling_code": "+255",
      "currency": "TZS",
      "currencies": [
        "TZS"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 5,
      "verified_mobile_money_provider_count": 5,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "tz-mpesa",
        "tz-mixx-by-yas",
        "tz-airtel-money",
        "tz-halopesa",
        "tz-tpesa"
      ]
    },
    {
      "code": "UG",
      "name": "Uganda",
      "calling_code": "+256",
      "currency": "UGX",
      "currencies": [
        "UGX"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 3,
      "verified_mobile_money_provider_count": 3,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "ug-mtn-momo",
        "ug-airtel-money",
        "ug-wave"
      ]
    },
    {
      "code": "ZA",
      "name": "South Africa",
      "calling_code": "+27",
      "currency": "ZAR",
      "currencies": [
        "ZAR"
      ],
      "banks_available": true,
      "bank_count": 5,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "za-mtn-momo"
      ]
    },
    {
      "code": "ZM",
      "name": "Zambia",
      "calling_code": "+260",
      "currency": "ZMW",
      "currencies": [
        "ZMW"
      ],
      "banks_available": true,
      "bank_count": 4,
      "mobile_money_available": true,
      "mobile_money_provider_count": 4,
      "verified_mobile_money_provider_count": 4,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "zm-mtn-momo",
        "zm-airtel-money",
        "zm-zamtel-money",
        "zm-zeepay"
      ]
    },
    {
      "code": "ZW",
      "name": "Zimbabwe",
      "calling_code": "+263",
      "currency": "ZWG",
      "currencies": [
        "ZWG",
        "USD"
      ],
      "banks_available": true,
      "bank_count": 2,
      "mobile_money_available": true,
      "mobile_money_provider_count": 1,
      "verified_mobile_money_provider_count": 1,
      "mobile_money_research_status": "verified",
      "mobile_money_providers": [
        "zw-ecocash"
      ]
    }
  ],
  "brands": [
    {
      "slug": "aaib",
      "name": "Arab African International Bank",
      "domain": "aaib.com"
    },
    {
      "slug": "absa",
      "name": "Absa",
      "domain": "absa.africa"
    },
    {
      "slug": "access-bank",
      "name": "Access Bank",
      "domain": "accessbankplc.com"
    },
    {
      "slug": "bank-of-kigali",
      "name": "Bank of Kigali",
      "domain": "bk.rw"
    },
    {
      "slug": "banque-misr",
      "name": "Banque Misr",
      "domain": "banquemisr.com"
    },
    {
      "slug": "calbank",
      "name": "CalBank",
      "domain": "calbank.net"
    },
    {
      "slug": "capitec",
      "name": "Capitec Bank",
      "domain": "capitecbank.co.za"
    },
    {
      "slug": "cib",
      "name": "Commercial International Bank",
      "domain": "cibeg.com"
    },
    {
      "slug": "coop-bank",
      "name": "Co-operative Bank of Kenya",
      "domain": "co-opbank.co.ke"
    },
    {
      "slug": "ecobank",
      "name": "Ecobank",
      "domain": "ecobank.com"
    },
    {
      "slug": "equity-bank",
      "name": "Equity Bank",
      "domain": "equitygroupholdings.com"
    },
    {
      "slug": "fidelity-bank",
      "name": "Fidelity Bank",
      "domain": "fidelitybank.ng"
    },
    {
      "slug": "first-bank",
      "name": "First Bank of Nigeria",
      "domain": "firstbanknigeria.com"
    },
    {
      "slug": "fnb",
      "name": "First National Bank",
      "domain": "fnb.co.za"
    },
    {
      "slug": "gcb-bank",
      "name": "GCB Bank",
      "domain": "gcbbank.com.gh"
    },
    {
      "slug": "gtbank",
      "name": "Guaranty Trust Bank",
      "domain": "gtbank.com"
    },
    {
      "slug": "im-bank",
      "name": "I&M Bank",
      "domain": "imbank.com"
    },
    {
      "slug": "kcb",
      "name": "KCB Bank",
      "domain": "kcbgroup.com"
    },
    {
      "slug": "ncba",
      "name": "NCBA Bank",
      "domain": "ncbagroup.com"
    },
    {
      "slug": "nbe",
      "name": "National Bank of Egypt",
      "domain": "nbe.com.eg"
    },
    {
      "slug": "nedbank",
      "name": "Nedbank",
      "domain": "nedbank.co.za"
    },
    {
      "slug": "qnb",
      "name": "QNB",
      "domain": "qnb.com"
    },
    {
      "slug": "stanbic-ibtc",
      "name": "Stanbic IBTC Bank",
      "domain": "stanbicibtc.com"
    },
    {
      "slug": "standard-bank",
      "name": "Standard Bank",
      "domain": "standardbank.co.za"
    },
    {
      "slug": "sterling-bank",
      "name": "Sterling Bank",
      "domain": "sterling.ng"
    },
    {
      "slug": "uba",
      "name": "United Bank for Africa",
      "domain": "ubagroup.com"
    },
    {
      "slug": "urwego-bank",
      "name": "Urwego Bank",
      "domain": "urwegobank.com"
    },
    {
      "slug": "wema-bank",
      "name": "Wema Bank",
      "domain": "wemabank.com"
    },
    {
      "slug": "zenith-bank",
      "name": "Zenith Bank",
      "domain": "zenithbank.com"
    }
  ],
  "metadataByCountry": {
    "AO": {
      "country": "AO",
      "country_name": "Angola",
      "currency": "AOA",
      "currencies": [
        "AOA"
      ],
      "central_bank": "National Bank of Angola (Banco Nacional de Angola)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+244"
    },
    "BF": {
      "country": "BF",
      "country_name": "Burkina Faso",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 4,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+226"
    },
    "BI": {
      "country": "BI",
      "country_name": "Burundi",
      "currency": "BIF",
      "currencies": [
        "BIF"
      ],
      "central_bank": "Bank of the Republic of Burundi",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+257"
    },
    "BJ": {
      "country": "BJ",
      "country_name": "Benin",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-06-05",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+229"
    },
    "BW": {
      "country": "BW",
      "country_name": "Botswana",
      "currency": "BWP",
      "currencies": [
        "BWP"
      ],
      "central_bank": "Bank of Botswana",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+267"
    },
    "CD": {
      "country": "CD",
      "country_name": "Democratic Republic of the Congo",
      "currency": "CDF",
      "currencies": [
        "CDF",
        "USD"
      ],
      "central_bank": "Central Bank of the Congo",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 4,
        "verified_provider_count": 4,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+243"
    },
    "CF": {
      "country": "CF",
      "country_name": "Central African Republic",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "central_bank": "Bank of Central African States (BEAC)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+236"
    },
    "CG": {
      "country": "CG",
      "country_name": "Republic of the Congo",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "central_bank": "Bank of Central African States (BEAC)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+242"
    },
    "CI": {
      "country": "CI",
      "country_name": "Côte d'Ivoire",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-09-13",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 6,
        "verified_provider_count": 5,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+225"
    },
    "CM": {
      "country": "CM",
      "country_name": "Cameroon",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "central_bank": "Bank of Central African States (BEAC)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+237"
    },
    "CV": {
      "country": "CV",
      "country_name": "Cabo Verde",
      "currency": "CVE",
      "currencies": [
        "CVE"
      ],
      "central_bank": "Bank of Cabo Verde",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": false,
        "provider_count": 0,
        "verified_provider_count": 0,
        "last_verified_at": "2026-12-02",
        "research_status": "requires_further_research"
      },
      "calling_code": "+238"
    },
    "DJ": {
      "country": "DJ",
      "country_name": "Djibouti",
      "currency": "DJF",
      "currencies": [
        "DJF"
      ],
      "central_bank": "Central Bank of Djibouti",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+253"
    },
    "DZ": {
      "country": "DZ",
      "country_name": "Algeria",
      "currency": "DZD",
      "currencies": [
        "DZD"
      ],
      "central_bank": "Bank of Algeria",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "partial"
      },
      "calling_code": "+213"
    },
    "EG": {
      "country": "EG",
      "country_name": "Egypt",
      "currency": "EGP",
      "currencies": [
        "EGP"
      ],
      "central_bank": "Central Bank of Egypt",
      "last_updated": "2026-04-01",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+20"
    },
    "ER": {
      "country": "ER",
      "country_name": "Eritrea",
      "currency": "ERN",
      "currencies": [
        "ERN"
      ],
      "central_bank": "Bank of Eritrea",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": false,
        "provider_count": 0,
        "verified_provider_count": 0,
        "last_verified_at": "2026-12-02",
        "research_status": "requires_further_research"
      },
      "calling_code": "+291"
    },
    "ET": {
      "country": "ET",
      "country_name": "Ethiopia",
      "currency": "ETB",
      "currencies": [
        "ETB"
      ],
      "central_bank": "National Bank of Ethiopia",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+251"
    },
    "GA": {
      "country": "GA",
      "country_name": "Gabon",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "central_bank": "Bank of Central African States (BEAC)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+241"
    },
    "GH": {
      "country": "GH",
      "country_name": "Ghana",
      "currency": "GHS",
      "currencies": [
        "GHS"
      ],
      "central_bank": "Bank of Ghana",
      "last_updated": "2026-06-05",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 4,
        "verified_provider_count": 4,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+233"
    },
    "GM": {
      "country": "GM",
      "country_name": "The Gambia",
      "currency": "GMD",
      "currencies": [
        "GMD"
      ],
      "central_bank": "Central Bank of The Gambia",
      "last_updated": "2026-09-13",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+220"
    },
    "GN": {
      "country": "GN",
      "country_name": "Guinea",
      "currency": "GNF",
      "currencies": [
        "GNF"
      ],
      "central_bank": "Central Bank of the Republic of Guinea",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+224"
    },
    "GQ": {
      "country": "GQ",
      "country_name": "Equatorial Guinea",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "central_bank": "Bank of Central African States (BEAC)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": false,
        "provider_count": 0,
        "verified_provider_count": 0,
        "last_verified_at": "2026-12-02",
        "research_status": "requires_further_research"
      },
      "calling_code": "+240"
    },
    "GW": {
      "country": "GW",
      "country_name": "Guinea-Bissau",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+245"
    },
    "KE": {
      "country": "KE",
      "country_name": "Kenya",
      "currency": "KES",
      "currencies": [
        "KES"
      ],
      "central_bank": "Central Bank of Kenya",
      "last_updated": "2026-06-05",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+254"
    },
    "KM": {
      "country": "KM",
      "country_name": "Comoros",
      "currency": "KMF",
      "currencies": [
        "KMF"
      ],
      "central_bank": "Central Bank of the Comoros",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+269"
    },
    "LR": {
      "country": "LR",
      "country_name": "Liberia",
      "currency": "LRD",
      "currencies": [
        "LRD",
        "USD"
      ],
      "central_bank": "Central Bank of Liberia",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+231"
    },
    "LS": {
      "country": "LS",
      "country_name": "Lesotho",
      "currency": "LSL",
      "currencies": [
        "LSL",
        "ZAR"
      ],
      "central_bank": "Central Bank of Lesotho",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+266"
    },
    "LY": {
      "country": "LY",
      "country_name": "Libya",
      "currency": "LYD",
      "currencies": [
        "LYD"
      ],
      "central_bank": "Central Bank of Libya",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "partial"
      },
      "calling_code": "+218"
    },
    "MA": {
      "country": "MA",
      "country_name": "Morocco",
      "currency": "MAD",
      "currencies": [
        "MAD"
      ],
      "central_bank": "Bank Al-Maghrib",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+212"
    },
    "MG": {
      "country": "MG",
      "country_name": "Madagascar",
      "currency": "MGA",
      "currencies": [
        "MGA"
      ],
      "central_bank": "Central Bank of Madagascar",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+261"
    },
    "ML": {
      "country": "ML",
      "country_name": "Mali",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 4,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+223"
    },
    "MR": {
      "country": "MR",
      "country_name": "Mauritania",
      "currency": "MRU",
      "currencies": [
        "MRU"
      ],
      "central_bank": "Central Bank of Mauritania",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+222"
    },
    "MU": {
      "country": "MU",
      "country_name": "Mauritius",
      "currency": "MUR",
      "currencies": [
        "MUR"
      ],
      "central_bank": "Bank of Mauritius",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+230"
    },
    "MW": {
      "country": "MW",
      "country_name": "Malawi",
      "currency": "MWK",
      "currencies": [
        "MWK"
      ],
      "central_bank": "Reserve Bank of Malawi",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+265"
    },
    "MZ": {
      "country": "MZ",
      "country_name": "Mozambique",
      "currency": "MZN",
      "currencies": [
        "MZN"
      ],
      "central_bank": "Bank of Mozambique",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 4,
        "verified_provider_count": 4,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+258"
    },
    "NA": {
      "country": "NA",
      "country_name": "Namibia",
      "currency": "NAD",
      "currencies": [
        "NAD",
        "ZAR"
      ],
      "central_bank": "Bank of Namibia",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "partial"
      },
      "calling_code": "+264"
    },
    "NE": {
      "country": "NE",
      "country_name": "Niger",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+227"
    },
    "NG": {
      "country": "NG",
      "country_name": "Nigeria",
      "currency": "NGN",
      "currencies": [
        "NGN"
      ],
      "central_bank": "Central Bank of Nigeria",
      "last_updated": "2026-04-01",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+234"
    },
    "RW": {
      "country": "RW",
      "country_name": "Rwanda",
      "currency": "RWF",
      "currencies": [
        "RWF"
      ],
      "central_bank": "National Bank of Rwanda",
      "last_updated": "2026-04-01",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+250"
    },
    "SC": {
      "country": "SC",
      "country_name": "Seychelles",
      "currency": "SCR",
      "currencies": [
        "SCR"
      ],
      "central_bank": "Central Bank of Seychelles",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+248"
    },
    "SD": {
      "country": "SD",
      "country_name": "Sudan",
      "currency": "SDG",
      "currencies": [
        "SDG"
      ],
      "central_bank": "Central Bank of Sudan",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "partial"
      },
      "calling_code": "+249"
    },
    "SL": {
      "country": "SL",
      "country_name": "Sierra Leone",
      "currency": "SLE",
      "currencies": [
        "SLE"
      ],
      "central_bank": "Bank of Sierra Leone",
      "last_updated": "2026-09-13",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+232"
    },
    "SN": {
      "country": "SN",
      "country_name": "Senegal",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-09-13",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 4,
        "verified_provider_count": 4,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+221"
    },
    "SO": {
      "country": "SO",
      "country_name": "Somalia",
      "currency": "SOS",
      "currencies": [
        "SOS",
        "USD"
      ],
      "central_bank": "Central Bank of Somalia",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+252"
    },
    "SS": {
      "country": "SS",
      "country_name": "South Sudan",
      "currency": "SSP",
      "currencies": [
        "SSP"
      ],
      "central_bank": "Bank of South Sudan",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+211"
    },
    "ST": {
      "country": "ST",
      "country_name": "São Tomé and Príncipe",
      "currency": "STN",
      "currencies": [
        "STN"
      ],
      "central_bank": "Central Bank of São Tomé and Príncipe",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": false,
        "provider_count": 0,
        "verified_provider_count": 0,
        "last_verified_at": "2026-12-02",
        "research_status": "requires_further_research"
      },
      "calling_code": "+239"
    },
    "SZ": {
      "country": "SZ",
      "country_name": "Eswatini",
      "currency": "SZL",
      "currencies": [
        "SZL",
        "ZAR"
      ],
      "central_bank": "Central Bank of Eswatini",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+268"
    },
    "TD": {
      "country": "TD",
      "country_name": "Chad",
      "currency": "XAF",
      "currencies": [
        "XAF"
      ],
      "central_bank": "Bank of Central African States (BEAC)",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 2,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+235"
    },
    "TG": {
      "country": "TG",
      "country_name": "Togo",
      "currency": "XOF",
      "currencies": [
        "XOF"
      ],
      "central_bank": "Central Bank of West African States (BCEAO)",
      "last_updated": "2026-06-05",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 2,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+228"
    },
    "TN": {
      "country": "TN",
      "country_name": "Tunisia",
      "currency": "TND",
      "currencies": [
        "TND"
      ],
      "central_bank": "Central Bank of Tunisia",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+216"
    },
    "TZ": {
      "country": "TZ",
      "country_name": "Tanzania",
      "currency": "TZS",
      "currencies": [
        "TZS"
      ],
      "central_bank": "Bank of Tanzania",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 5,
        "verified_provider_count": 5,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+255"
    },
    "UG": {
      "country": "UG",
      "country_name": "Uganda",
      "currency": "UGX",
      "currencies": [
        "UGX"
      ],
      "central_bank": "Bank of Uganda",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 3,
        "verified_provider_count": 3,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+256"
    },
    "ZA": {
      "country": "ZA",
      "country_name": "South Africa",
      "currency": "ZAR",
      "currencies": [
        "ZAR"
      ],
      "central_bank": "South African Reserve Bank",
      "last_updated": "2026-04-01",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+27"
    },
    "ZM": {
      "country": "ZM",
      "country_name": "Zambia",
      "currency": "ZMW",
      "currencies": [
        "ZMW"
      ],
      "central_bank": "Bank of Zambia",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 4,
        "verified_provider_count": 4,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+260"
    },
    "ZW": {
      "country": "ZW",
      "country_name": "Zimbabwe",
      "currency": "ZWG",
      "currencies": [
        "ZWG",
        "USD"
      ],
      "central_bank": "Reserve Bank of Zimbabwe",
      "last_updated": "2026-12-02",
      "banks_available": true,
      "mobile_money": {
        "available": true,
        "provider_count": 1,
        "verified_provider_count": 1,
        "last_verified_at": "2026-12-02",
        "research_status": "verified"
      },
      "calling_code": "+263"
    }
  },
  "banksByCountry": {
    "AO": [
      {
        "name": "Banco Angolano de Investimentos",
        "code": "BAIPAOLU",
        "slug": "bai-angola",
        "short_name": "BAI",
        "type": "commercial",
        "aliases": [
          "BAI"
        ]
      },
      {
        "name": "Banco de Fomento Angola",
        "code": "BFMXAOLU",
        "slug": "bfa-angola",
        "short_name": "BFA",
        "type": "commercial",
        "aliases": [
          "BFA"
        ]
      },
      {
        "name": "Banco BIC Angola",
        "code": "BCCBAOLU",
        "slug": "banco-bic-angola",
        "short_name": "Banco BIC",
        "type": "commercial",
        "aliases": [
          "BIC"
        ]
      }
    ],
    "BF": [
      {
        "name": "Bank of Africa Burkina Faso",
        "code": "AFRIBFBF",
        "slug": "bank-of-africa-burkina-faso",
        "short_name": "BOA Burkina",
        "type": "commercial",
        "aliases": [
          "BOA"
        ]
      },
      {
        "name": "Coris Bank International",
        "code": "CORIBFBF",
        "slug": "coris-bank-burkina-faso",
        "short_name": "Coris Bank",
        "type": "commercial"
      },
      {
        "name": "Ecobank Burkina",
        "code": "ECOCBFBF",
        "slug": "ecobank-burkina",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "United Bank for Africa Burkina",
        "code": "BIBUBFBF",
        "slug": "uba-burkina",
        "short_name": "UBA",
        "brand_slug": "uba",
        "type": "commercial"
      },
      {
        "name": "Banque Atlantique Burkina Faso",
        "code": "ATBFBFBF",
        "slug": "banque-atlantique-burkina",
        "short_name": "Banque Atlantique",
        "type": "commercial"
      }
    ],
    "BI": [
      {
        "name": "Banque Commerciale du Burundi",
        "code": "BCBUBIBI",
        "slug": "banque-commerciale-du-burundi",
        "short_name": "BANCOBU",
        "type": "commercial",
        "aliases": [
          "BANCOBU"
        ]
      },
      {
        "name": "Banque de Credit de Bujumbura",
        "code": "BCRBBIBI",
        "slug": "banque-de-credit-de-bujumbura",
        "short_name": "BCB",
        "type": "commercial",
        "aliases": [
          "BCB"
        ]
      },
      {
        "name": "CRDB Bank Burundi",
        "code": "CORUBIBU",
        "slug": "crdb-bank-burundi",
        "short_name": "CRDB Burundi",
        "type": "commercial"
      },
      {
        "name": "Ecobank Burundi",
        "code": "ECOCBIBI",
        "slug": "ecobank-burundi",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "KCB Bank Burundi",
        "code": "KCBLBIBI",
        "slug": "kcb-bank-burundi",
        "short_name": "KCB",
        "brand_slug": "kcb",
        "type": "commercial"
      }
    ],
    "BJ": [
      {
        "name": "Bank of Africa Benin",
        "code": "BJ001",
        "slug": "boa-benin",
        "short_name": "BOA",
        "website": "https://www.boabenin.com",
        "type": "commercial"
      },
      {
        "name": "Ecobank Benin",
        "code": "BJ002",
        "slug": "ecobank-benin",
        "short_name": "Ecobank",
        "website": "https://www.ecobank.com",
        "type": "commercial"
      },
      {
        "name": "Banque Atlantique Benin",
        "code": "BJ003",
        "slug": "banque-atlantique-benin",
        "short_name": "Banque Atlantique",
        "website": "https://www.banqueatlantique.net",
        "type": "commercial"
      },
      {
        "name": "NSIA Banque Benin",
        "code": "BJ004",
        "slug": "nsia-benin",
        "short_name": "NSIA",
        "website": "https://www.nsiabanque.com",
        "type": "commercial"
      },
      {
        "name": "Coris Bank International Benin",
        "code": "BJ005",
        "slug": "coris-bank-benin",
        "short_name": "Coris",
        "website": "https://www.coris.bank",
        "type": "commercial"
      },
      {
        "name": "Banque Internationale pour l'Industrie et le Commerce",
        "code": "BJ006",
        "slug": "biic",
        "short_name": "BIIC",
        "website": "https://www.biic.bj",
        "type": "commercial"
      }
    ],
    "BW": [
      {
        "name": "Absa Bank Botswana",
        "code": "BARCBWGX",
        "slug": "absa-bank-botswana",
        "short_name": "Absa Botswana",
        "brand_slug": "absa",
        "type": "commercial"
      },
      {
        "name": "First National Bank of Botswana",
        "code": "FIRNBWGX",
        "slug": "fnb-botswana",
        "short_name": "FNB Botswana",
        "brand_slug": "fnb",
        "type": "commercial",
        "aliases": [
          "FNBB"
        ]
      }
    ],
    "CD": [
      {
        "name": "Rawbank",
        "code": "RAWBCDKI",
        "slug": "rawbank",
        "short_name": "Rawbank",
        "type": "commercial"
      },
      {
        "name": "Equity BCDC",
        "code": "BCDRCDKI",
        "slug": "equity-bcdc",
        "short_name": "Equity BCDC",
        "brand_slug": "equity-bank",
        "type": "commercial",
        "aliases": [
          "BCDC"
        ]
      },
      {
        "name": "Standard Bank Congo",
        "code": "SBICCDKI",
        "slug": "standard-bank-congo",
        "short_name": "Standard Bank",
        "brand_slug": "standard-bank",
        "type": "commercial"
      },
      {
        "name": "Trust Merchant Bank",
        "code": "TMBCRDKI",
        "slug": "trust-merchant-bank",
        "short_name": "TMB",
        "type": "commercial",
        "aliases": [
          "TMB"
        ]
      },
      {
        "name": "Ecobank DRC",
        "code": "ECOCDKII",
        "slug": "ecobank-drc",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "United Bank for Africa DRC",
        "code": "UNAFCDKI",
        "slug": "uba-drc",
        "short_name": "UBA DRC",
        "brand_slug": "uba",
        "type": "commercial"
      }
    ],
    "CF": [
      {
        "name": "Ecobank Centrafrique",
        "code": "ECOCCFCF",
        "slug": "ecobank-centrafrique",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "BGFIBank Centrafrique",
        "code": "BGFICFCF",
        "slug": "bgfibank-centrafrique",
        "short_name": "BGFIBank",
        "type": "commercial"
      },
      {
        "name": "Banque Populaire Maroco-Centrafricaine",
        "code": "BPMCCFCF",
        "slug": "bpmc-centrafrique",
        "short_name": "BPMC",
        "type": "commercial",
        "aliases": [
          "BPMC"
        ]
      }
    ],
    "CG": [
      {
        "name": "La Congolaise de Banque",
        "code": "LCBKCGCG",
        "slug": "la-congolaise-de-banque",
        "short_name": "LCB Bank",
        "type": "commercial",
        "aliases": [
          "LCB"
        ]
      },
      {
        "name": "BGFIBank Congo",
        "code": "BGFICGCG",
        "slug": "bgfibank-congo",
        "short_name": "BGFIBank",
        "type": "commercial"
      },
      {
        "name": "Ecobank Congo",
        "code": "ECOCCGCG",
        "slug": "ecobank-congo",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Societe Generale Congo",
        "code": "SGCGCGCG",
        "slug": "societe-generale-congo",
        "short_name": "SG Congo",
        "type": "commercial"
      }
    ],
    "CI": [
      {
        "name": "Ecobank Côte d'Ivoire",
        "code": "CI001",
        "slug": "ecobank-cote-divoire",
        "brand_slug": "ecobank",
        "short_name": "Ecobank",
        "website": "https://www.ecobank.com/ci/personal-banking",
        "type": "commercial",
        "aliases": [
          "ecobank ci",
          "ecobank cote divoire"
        ]
      },
      {
        "name": "NSIA Banque Côte d'Ivoire",
        "code": "CI002",
        "slug": "nsia-banque",
        "short_name": "NSIA",
        "website": "https://www.nsiabanque.ci",
        "type": "commercial",
        "aliases": [
          "nsia",
          "nsia banque"
        ]
      },
      {
        "name": "Banque Atlantique Côte d'Ivoire",
        "code": "CI003",
        "slug": "banque-atlantique",
        "short_name": "Banque Atlantique",
        "website": "https://www.banqueatlantique.net",
        "type": "commercial",
        "aliases": [
          "atlantique",
          "banque atlantique"
        ]
      },
      {
        "name": "Société Générale Côte d'Ivoire",
        "code": "CI004",
        "slug": "societe-generale-ci",
        "short_name": "SGCI",
        "website": "https://societegenerale.ci",
        "support_email": "cotedivoire.societe-generale@socgen.com",
        "type": "commercial",
        "aliases": [
          "sgci",
          "societe generale cote divoire"
        ]
      },
      {
        "name": "Bridge Bank Group",
        "code": "CI005",
        "slug": "bridge-bank",
        "short_name": "Bridge Bank",
        "website": "https://www.bridgebankgroup.com",
        "type": "commercial",
        "aliases": [
          "bbg"
        ]
      },
      {
        "name": "Bank of Africa Côte d'Ivoire",
        "code": "CI006",
        "slug": "boa-cote-divoire",
        "short_name": "BOA",
        "website": "https://www.boacoteivoire.com",
        "type": "commercial",
        "aliases": [
          "boa"
        ]
      },
      {
        "name": "Banque Nationale d'Investissement",
        "code": "CI007",
        "slug": "banque-nationale-dinvestissement",
        "short_name": "BNI",
        "type": "commercial",
        "aliases": [
          "bni"
        ]
      },
      {
        "name": "Société Ivoirienne de Banque",
        "code": "CI008",
        "slug": "societe-ivoirienne-de-banque",
        "short_name": "SIB",
        "website": "https://www.sib.ci",
        "type": "commercial",
        "aliases": [
          "sib"
        ]
      }
    ],
    "CM": [
      {
        "name": "Afriland First Bank",
        "code": "CCEICMCX",
        "slug": "afriland-first-bank-cameroon",
        "short_name": "Afriland First Bank",
        "type": "commercial"
      },
      {
        "name": "Societe Generale Cameroun",
        "code": "SGCMCMCX",
        "slug": "societe-generale-cameroun",
        "short_name": "SG Cameroun",
        "type": "commercial"
      },
      {
        "name": "Ecobank Cameroun",
        "code": "ECOCCMCX",
        "slug": "ecobank-cameroun",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Commercial Bank-Cameroun",
        "code": "CBCDCMCZ",
        "slug": "commercial-bank-cameroun",
        "short_name": "CBC",
        "type": "commercial",
        "aliases": [
          "CBC"
        ]
      },
      {
        "name": "United Bank for Africa Cameroon",
        "code": "UNAFCMCX",
        "slug": "uba-cameroon",
        "short_name": "UBA Cameroon",
        "brand_slug": "uba",
        "type": "commercial"
      },
      {
        "name": "Access Bank Cameroon",
        "code": "ABNGCMCX",
        "slug": "access-bank-cameroon",
        "short_name": "Access Bank",
        "brand_slug": "access-bank",
        "type": "commercial"
      }
    ],
    "CV": [
      {
        "name": "Banco Comercial do Atlantico",
        "code": "BCATCVCV",
        "slug": "bca-cabo-verde",
        "short_name": "BCA",
        "type": "commercial",
        "aliases": [
          "BCA"
        ]
      },
      {
        "name": "Caixa Economica de Cabo Verde",
        "code": "CXECCVCV",
        "slug": "caixa-economica-cabo-verde",
        "short_name": "Caixa",
        "type": "commercial"
      },
      {
        "name": "Ecobank Cabo Verde",
        "code": "ECOCCVCV",
        "slug": "ecobank-cabo-verde",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Banco Interatlantico",
        "code": "CGDICVCP",
        "slug": "banco-interatlantico",
        "short_name": "Banco Interatlantico",
        "type": "commercial"
      }
    ],
    "DJ": [
      {
        "name": "CAC International Bank",
        "code": "CACDDJJD",
        "slug": "cac-international-bank",
        "short_name": "CAC Bank",
        "type": "commercial"
      },
      {
        "name": "Bank of Africa Mer Rouge",
        "code": "MRINDJJD",
        "slug": "bank-of-africa-mer-rouge",
        "short_name": "BOA Mer Rouge",
        "type": "commercial",
        "aliases": [
          "BOA Djibouti"
        ]
      }
    ],
    "DZ": [
      {
        "name": "Banque Exterieure d Algerie",
        "code": "BEXADZAL",
        "slug": "banque-exterieure-dalgerie",
        "short_name": "BEA",
        "type": "commercial",
        "aliases": [
          "BEA"
        ]
      },
      {
        "name": "Banque Nationale d Algerie",
        "code": "BNNALDZA",
        "slug": "banque-nationale-dalgerie",
        "short_name": "BNA",
        "type": "commercial",
        "aliases": [
          "BNA"
        ]
      },
      {
        "name": "Societe Generale Algerie",
        "code": "SOGEDZAL",
        "slug": "societe-generale-algerie",
        "short_name": "SG Algerie",
        "type": "commercial"
      }
    ],
    "EG": [
      {
        "name": "Banque Misr",
        "code": "BMI",
        "slug": "banque-misr",
        "brand_slug": "banque-misr",
        "short_name": "Banque Misr",
        "website": "https://www.banquemisr.com",
        "support_email": "bm19888@banquemisr.com",
        "type": "commercial",
        "aliases": [
          "banque misr"
        ]
      },
      {
        "name": "Commercial International Bank",
        "code": "CIB",
        "slug": "commercial-international-bank",
        "brand_slug": "cib",
        "short_name": "CIB",
        "website": "https://www.cibeg.com",
        "support_email": "customercare.unit@cibeg.com",
        "type": "commercial",
        "aliases": [
          "cib"
        ]
      },
      {
        "name": "National Bank of Egypt",
        "code": "NBE",
        "slug": "national-bank-of-egypt",
        "brand_slug": "nbe",
        "short_name": "NBE",
        "website": "https://www.nbe.com.eg",
        "support_email": "complaints@nbe.com.eg",
        "type": "commercial",
        "aliases": [
          "nbe"
        ]
      },
      {
        "name": "QNB Alahli",
        "code": "QNB",
        "slug": "qnb-alahli",
        "brand_slug": "qnb",
        "short_name": "QNB",
        "website": "https://www.qnbalahli.com",
        "support_email": "customerservice@qnbalahli.com",
        "type": "commercial",
        "aliases": [
          "qnb alahli"
        ]
      },
      {
        "name": "The Arab African International Bank",
        "code": "AAIB",
        "slug": "the-arab-african-international-bank",
        "brand_slug": "aaib",
        "short_name": "AAIB",
        "website": "https://www.aaib.com",
        "support_email": "customer.service@aaib.com",
        "type": "commercial",
        "aliases": [
          "aaib"
        ]
      }
    ],
    "ER": [
      {
        "name": "Commercial Bank of Eritrea",
        "code": "CBERERAI",
        "slug": "commercial-bank-of-eritrea",
        "short_name": "CBE Eritrea",
        "type": "commercial"
      },
      {
        "name": "Housing and Commerce Bank of Eritrea",
        "code": "HCBEERAI",
        "slug": "housing-and-commerce-bank-of-eritrea",
        "short_name": "HCBE",
        "type": "commercial",
        "aliases": [
          "HCBE"
        ]
      }
    ],
    "ET": [
      {
        "name": "Awash Bank",
        "code": "AWINETAA",
        "slug": "awash-bank-ethiopia",
        "short_name": "Awash",
        "website": "https://awashbank.com",
        "type": "commercial",
        "aliases": [
          "awash",
          "awash international bank"
        ]
      },
      {
        "name": "Bank of Abyssinia",
        "code": "ABYSETAA",
        "slug": "bank-of-abyssinia",
        "short_name": "Abyssinia",
        "website": "https://www.bankofabyssinia.com",
        "type": "commercial",
        "aliases": [
          "abyssinia",
          "boa ethiopia"
        ]
      },
      {
        "name": "Commercial Bank of Ethiopia",
        "code": "CBETETAA",
        "slug": "commercial-bank-of-ethiopia",
        "short_name": "CBE",
        "website": "https://combanketh.et",
        "type": "commercial",
        "aliases": [
          "cbe",
          "commercial bank ethiopia"
        ]
      },
      {
        "name": "Dashen Bank",
        "code": "DASHETAA",
        "slug": "dashen-bank-ethiopia",
        "short_name": "Dashen",
        "website": "https://www.dashenbanksc.com",
        "type": "commercial",
        "aliases": [
          "dashen"
        ]
      }
    ],
    "GA": [
      {
        "name": "BGFIBank Gabon",
        "code": "BGFIGAGA",
        "slug": "bgfibank-gabon",
        "short_name": "BGFIBank",
        "type": "commercial"
      },
      {
        "name": "United Bank for Africa Gabon",
        "code": "UNAFGAGA",
        "slug": "uba-gabon",
        "short_name": "UBA Gabon",
        "brand_slug": "uba",
        "type": "commercial"
      },
      {
        "name": "Ecobank Gabon",
        "code": "ECOCGAGA",
        "slug": "ecobank-gabon",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Union Gabonaise de Banque",
        "code": "UGBAGAGA",
        "slug": "union-gabonaise-de-banque",
        "short_name": "UGB",
        "type": "commercial",
        "aliases": [
          "UGB"
        ]
      },
      {
        "name": "BICIG",
        "code": "BICIGAGA",
        "slug": "bicig-gabon",
        "short_name": "BICIG",
        "type": "commercial"
      }
    ],
    "GH": [
      {
        "name": "Absa Bank Ghana",
        "code": "ABG",
        "slug": "absa-bank-ghana",
        "brand_slug": "absa",
        "short_name": "Absa",
        "ussd": "*224#",
        "website": "https://gh.absa.africa",
        "support_email": "absa.ghana@absa.africa",
        "type": "commercial",
        "aliases": [
          "absa ghana",
          "absa bank ghana limited"
        ]
      },
      {
        "name": "Access Bank Ghana",
        "code": "ABGHA",
        "slug": "access-bank-ghana",
        "brand_slug": "access-bank",
        "short_name": "Access",
        "ussd": "*901#",
        "website": "https://ghana.accessbankplc.com",
        "support_email": "contactcentreghana@accessbankplc.com",
        "type": "commercial",
        "aliases": [
          "access ghana",
          "access bank ghana plc"
        ]
      },
      {
        "name": "Agricultural Development Bank",
        "code": "ADB",
        "slug": "agricultural-development-bank",
        "short_name": "ADB",
        "website": "https://www.agricbank.com",
        "support_email": "customercare@agricbank.com",
        "type": "commercial",
        "aliases": [
          "adb bank",
          "adb ghana",
          "agric bank",
          "agricultural development bank plc"
        ]
      },
      {
        "name": "Bank of Africa Ghana",
        "code": "BOA",
        "slug": "bank-of-africa-ghana",
        "short_name": "BOA",
        "website": "https://www.boaghana.com",
        "support_email": "info@boaghana.com",
        "type": "commercial",
        "aliases": [
          "boa ghana",
          "bank of africa ghana limited"
        ]
      },
      {
        "name": "CalBank",
        "code": "CAL",
        "slug": "calbank",
        "brand_slug": "calbank",
        "short_name": "CalBank",
        "ussd": "*700#",
        "website": "https://calbank.net",
        "support_email": "customercare@calbank.net",
        "type": "commercial",
        "aliases": [
          "cal bank",
          "calbank plc"
        ]
      },
      {
        "name": "Consolidated Bank Ghana",
        "code": "CBG",
        "slug": "consolidated-bank-ghana",
        "short_name": "CBG",
        "website": "https://www.cbg.com.gh",
        "support_email": "customerservice@cbg.com.gh",
        "type": "commercial",
        "aliases": [
          "cbg",
          "consolidated bank ghana limited"
        ]
      },
      {
        "name": "Ecobank Ghana",
        "code": "ECOG",
        "slug": "ecobank-ghana",
        "brand_slug": "ecobank",
        "short_name": "Ecobank",
        "ussd": "*326#",
        "website": "https://www.ecobank.com/gh/personal-banking",
        "support_email": "ecobankgh@ecobank.com",
        "type": "commercial",
        "aliases": [
          "ecobank ghana",
          "ecobank ghana plc"
        ]
      },
      {
        "name": "FBNBank Ghana",
        "code": "FBN",
        "slug": "fbnbank-ghana",
        "short_name": "FBNBank",
        "website": "https://www.fbnbankghana.com",
        "support_email": "contactus@fbnbankghana.com",
        "type": "commercial",
        "aliases": [
          "first bank nigeria ghana",
          "fbn ghana",
          "fbnbank ghana limited"
        ]
      },
      {
        "name": "Fidelity Bank Ghana",
        "code": "FID",
        "slug": "fidelity-bank-ghana",
        "brand_slug": "fidelity-bank",
        "short_name": "Fidelity",
        "ussd": "*770#",
        "website": "https://fidelitybank.com.gh",
        "support_email": "info@fidelitybank.com.gh",
        "type": "commercial",
        "aliases": [
          "fidelity bank",
          "fidelity bank ghana limited",
          "fidelity ghana"
        ]
      },
      {
        "name": "First Atlantic Bank",
        "code": "FAB",
        "slug": "first-atlantic-bank",
        "short_name": "FirstAtlantic",
        "website": "https://www.firstatlanticbank.com.gh",
        "support_email": "info@firstatlanticbank.com.gh",
        "type": "commercial",
        "aliases": [
          "first atlantic",
          "fab ghana",
          "first atlantic bank limited"
        ]
      },
      {
        "name": "First Bank Ghana",
        "code": "FBG",
        "slug": "first-bank-ghana",
        "short_name": "FirstBank",
        "website": "https://www.firstbankghana.com",
        "support_email": "customerservice@firstbankghana.com",
        "type": "commercial",
        "aliases": [
          "first bank ghana ltd"
        ]
      },
      {
        "name": "First National Bank Ghana",
        "code": "FNB",
        "slug": "first-national-bank-ghana",
        "short_name": "FNB",
        "website": "https://www.fnbghana.com",
        "support_email": "customercare@fnbghana.com",
        "type": "commercial",
        "aliases": [
          "fnb ghana",
          "first national bank ghana limited",
          "firstrand ghana"
        ]
      },
      {
        "name": "GCB Bank",
        "code": "GCB",
        "slug": "gcb-bank",
        "brand_slug": "gcb-bank",
        "short_name": "GCB",
        "ussd": "*737#",
        "website": "https://www.gcbbank.com.gh",
        "support_email": "customerservice@gcbbank.com.gh",
        "type": "commercial",
        "aliases": [
          "gcb",
          "gcb bank plc",
          "ghana commercial bank"
        ]
      },
      {
        "name": "Guaranty Trust Bank Ghana",
        "code": "GTB",
        "slug": "guaranty-trust-bank-ghana",
        "short_name": "GTBank",
        "website": "https://www.gtbghana.com",
        "support_email": "gh.customersupport@gtbank.com",
        "type": "commercial",
        "aliases": [
          "gtb ghana",
          "gt bank ghana",
          "gtco ghana",
          "guaranty trust bank ghana limited"
        ]
      },
      {
        "name": "National Investment Bank",
        "code": "NIB",
        "slug": "national-investment-bank",
        "short_name": "NIB",
        "website": "https://www.nibghana.com",
        "support_email": "info@nibghana.com",
        "type": "commercial",
        "aliases": [
          "nib",
          "nib bank",
          "national investment bank limited",
          "national investment bank plc"
        ]
      },
      {
        "name": "OmniBSIC Bank Ghana",
        "code": "OMNIBSIC",
        "slug": "omnibsic-bank-ghana",
        "short_name": "OmniBSIC",
        "website": "https://www.omnibsicbank.com",
        "support_email": "info@omnibsicbank.com",
        "type": "commercial",
        "aliases": [
          "omni bsic",
          "bsic ghana",
          "omnibsic bank ghana limited"
        ]
      },
      {
        "name": "Prudential Bank Ghana",
        "code": "PBL",
        "slug": "prudential-bank-ghana",
        "short_name": "Prudential",
        "website": "https://www.prudentialbank.com.gh",
        "support_email": "info@prudentialbank.com.gh",
        "type": "commercial",
        "aliases": [
          "prudential bank",
          "prudential bank limited"
        ]
      },
      {
        "name": "Republic Bank Ghana",
        "code": "RBG",
        "slug": "republic-bank-ghana",
        "short_name": "Republic",
        "website": "https://www.republicbankghana.com",
        "support_email": "customercare@republicbankghana.com",
        "type": "commercial",
        "aliases": [
          "republic bank",
          "hfc bank",
          "republic bank ghana plc"
        ]
      },
      {
        "name": "Société Générale Ghana",
        "code": "SGG",
        "slug": "societe-generale-ghana",
        "short_name": "SocGen",
        "website": "https://www.societegenerale.com.gh",
        "support_email": "ghclientservice@socgen.com",
        "type": "commercial",
        "aliases": [
          "sg ghana",
          "societe generale",
          "societe generale ghana plc"
        ]
      },
      {
        "name": "Stanbic Bank Ghana",
        "code": "STANBIC",
        "slug": "stanbic-bank-ghana",
        "short_name": "Stanbic",
        "ussd": "*712#",
        "website": "https://www.stanbicbank.com.gh",
        "support_email": "customercare@stanbicbank.com.gh",
        "type": "commercial",
        "aliases": [
          "stanbic ghana",
          "standard bank ghana",
          "stanbic bank ghana limited",
          "stanbic"
        ]
      },
      {
        "name": "Standard Chartered Bank Ghana",
        "code": "SCB",
        "slug": "standard-chartered-bank-ghana",
        "short_name": "StanChart",
        "website": "https://www.sc.com/gh",
        "support_email": "ghana.enquiry@sc.com",
        "type": "commercial",
        "aliases": [
          "standard chartered ghana",
          "stanchart ghana",
          "standard chartered bank ghana plc",
          "standard chartered"
        ]
      },
      {
        "name": "United Bank for Africa Ghana",
        "code": "UBA",
        "slug": "uba-ghana",
        "brand_slug": "uba",
        "short_name": "UBA",
        "ussd": "*919#",
        "website": "https://www.ubaghana.com",
        "support_email": "cfc@ubagroup.com",
        "type": "commercial",
        "aliases": [
          "uba ghana",
          "united bank for africa",
          "united bank for africa ghana limited",
          "uba"
        ]
      },
      {
        "name": "Universal Merchant Bank Ghana",
        "code": "UMB",
        "slug": "universal-merchant-bank-ghana",
        "short_name": "UMB",
        "website": "https://www.myumbbank.com",
        "support_email": "info@myumbbank.com",
        "type": "commercial",
        "aliases": [
          "umb",
          "merchant bank ghana",
          "universal merchant bank ltd"
        ]
      },
      {
        "name": "Zenith Bank Ghana",
        "code": "ZBG",
        "slug": "zenith-bank-ghana",
        "brand_slug": "zenith-bank",
        "short_name": "Zenith",
        "website": "https://www.zenithbank.com.gh",
        "support_email": "info@zenithbank.com.gh",
        "type": "commercial",
        "aliases": [
          "zenith ghana",
          "zenith bank ghana limited"
        ]
      }
    ],
    "GM": [
      {
        "name": "Trust Bank Limited",
        "code": "002",
        "slug": "trust-bank-gambia",
        "short_name": "Trust Bank",
        "website": "https://trustbankgambia.com",
        "type": "commercial",
        "aliases": [
          "trust bank",
          "tbl"
        ]
      },
      {
        "name": "Arab Gambian Islamic Bank",
        "code": "003",
        "slug": "agib-bank",
        "short_name": "AGIB",
        "website": "https://agib.gm",
        "type": "islamic",
        "aliases": [
          "agib",
          "arab gambian islamic bank"
        ]
      },
      {
        "name": "Guaranty Trust Bank Gambia",
        "code": "005",
        "slug": "guaranty-trust-bank-gambia",
        "short_name": "GTBank",
        "website": "https://www.gtbankgambia.com",
        "type": "commercial",
        "aliases": [
          "gtbank gambia",
          "gtb"
        ]
      },
      {
        "name": "Access Bank Gambia",
        "code": "007",
        "slug": "access-bank-gambia",
        "short_name": "Access",
        "website": "https://gambia.accessbankplc.com",
        "type": "commercial",
        "aliases": [
          "access gambia"
        ]
      },
      {
        "name": "Ecobank Gambia",
        "code": "008",
        "slug": "ecobank-gambia",
        "short_name": "Ecobank",
        "website": "https://www.ecobank.com/gm/personal-banking",
        "type": "commercial",
        "aliases": [
          "ecobank gambia"
        ]
      },
      {
        "name": "Zenith Bank Gambia",
        "code": "014",
        "slug": "zenith-bank-gambia",
        "short_name": "Zenith",
        "website": "https://zenithbank.gm",
        "type": "commercial",
        "aliases": [
          "zenith gambia"
        ]
      }
    ],
    "GN": [
      {
        "name": "Ecobank Guinee",
        "code": "ECOCGNGN",
        "slug": "ecobank-guinee",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Access Bank Guinee",
        "code": "ABNGGNGN",
        "slug": "access-bank-guinee",
        "short_name": "Access Bank",
        "brand_slug": "access-bank",
        "type": "commercial"
      },
      {
        "name": "United Bank for Africa Guinea",
        "code": "UNAFGNGN",
        "slug": "uba-guinea",
        "short_name": "UBA Guinea",
        "brand_slug": "uba",
        "type": "commercial"
      },
      {
        "name": "Orabank Guinee",
        "code": "ORBKGNGN",
        "slug": "orabank-guinee",
        "short_name": "Orabank",
        "type": "commercial"
      },
      {
        "name": "Vista Bank Guinee",
        "code": "VISTGNGN",
        "slug": "vista-bank-guinee",
        "short_name": "Vista Bank",
        "type": "commercial"
      }
    ],
    "GQ": [
      {
        "name": "Banco Nacional de Guinea Ecuatorial",
        "code": "NAGCGQGQ",
        "slug": "bange-equatorial-guinea",
        "short_name": "BANGE",
        "type": "commercial",
        "aliases": [
          "BANGE"
        ]
      },
      {
        "name": "BGFIBank Equatorial Guinea",
        "code": "BGFIGQGQ",
        "slug": "bgfibank-equatorial-guinea",
        "short_name": "BGFIBank",
        "type": "commercial"
      },
      {
        "name": "CCEI Bank GE",
        "code": "CBANGQGQ",
        "slug": "ccei-bank-ge",
        "short_name": "CCEI Bank GE",
        "type": "commercial"
      }
    ],
    "GW": [
      {
        "name": "Banco da Africa Ocidental",
        "code": "BAOBGWGW",
        "slug": "banco-da-africa-ocidental",
        "short_name": "BAO",
        "type": "commercial",
        "aliases": [
          "BAO"
        ]
      },
      {
        "name": "Ecobank Guinea-Bissau",
        "code": "ECOCGWGW",
        "slug": "ecobank-guinea-bissau",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Banque Atlantique Guinee-Bissau",
        "code": "ATGWGWGW",
        "slug": "banque-atlantique-guinea-bissau",
        "short_name": "Banque Atlantique",
        "type": "commercial"
      },
      {
        "name": "Orabank Guinea-Bissau",
        "code": "ORBKGWGW",
        "slug": "orabank-guinea-bissau",
        "short_name": "Orabank",
        "type": "commercial"
      }
    ],
    "KE": [
      {
        "name": "Absa Bank Kenya",
        "code": "03",
        "slug": "absa-bank-kenya",
        "brand_slug": "absa",
        "short_name": "Absa",
        "website": "https://www.absabank.co.ke",
        "support_email": "absa.kenya@absa.africa",
        "type": "commercial",
        "aliases": [
          "absa kenya"
        ]
      },
      {
        "name": "Co-operative Bank of Kenya",
        "code": "11",
        "slug": "co-operative-bank-of-kenya",
        "brand_slug": "coop-bank",
        "short_name": "Co-op Bank",
        "website": "https://www.co-opbank.co.ke",
        "support_email": "customercare@co-opbank.co.ke",
        "type": "commercial",
        "aliases": [
          "coop bank",
          "co-op bank"
        ]
      },
      {
        "name": "Equity Bank Kenya",
        "code": "68",
        "slug": "equity-bank-kenya",
        "brand_slug": "equity-bank",
        "short_name": "Equity",
        "website": "https://equitygroupholdings.com/ke",
        "support_email": "info@equitybank.co.ke",
        "type": "commercial",
        "aliases": [
          "equity bank"
        ]
      },
      {
        "name": "KCB Bank Kenya",
        "code": "01",
        "slug": "kcb-bank-kenya",
        "brand_slug": "kcb",
        "short_name": "KCB",
        "website": "https://ke.kcbgroup.com",
        "support_email": "contactcentre@kcbgroup.com",
        "type": "commercial",
        "aliases": [
          "kcb"
        ]
      },
      {
        "name": "NCBA Bank Kenya",
        "code": "07",
        "slug": "ncba-bank-kenya",
        "brand_slug": "ncba",
        "short_name": "NCBA",
        "website": "https://ke.ncbagroup.com",
        "support_email": "contactcentre@ke.ncbagroup.com",
        "type": "commercial",
        "aliases": [
          "ncba"
        ]
      },
      {
        "name": "Standard Chartered Bank Kenya",
        "code": "02",
        "slug": "standard-chartered-bank-kenya",
        "short_name": "Standard Chartered",
        "website": "https://www.sc.com/ke",
        "support_email": "customercare.ke@sc.com",
        "type": "commercial",
        "aliases": [
          "standard chartered"
        ]
      },
      {
        "name": "Stanbic Bank Kenya",
        "code": "10",
        "slug": "stanbic-bank-kenya",
        "short_name": "Stanbic",
        "website": "https://www.stanbicbank.co.ke",
        "support_email": "customerservice@stsb.co.ke",
        "type": "commercial",
        "aliases": [
          "stanbic"
        ]
      },
      {
        "name": "I&M Bank Kenya",
        "code": "69",
        "slug": "im-bank-kenya",
        "short_name": "I&M",
        "website": "https://ke.imwealth.co.ke",
        "support_email": "contact@imbankgroup.com",
        "type": "commercial",
        "aliases": [
          "i&m",
          "im bank"
        ]
      },
      {
        "name": "Diamond Trust Bank Kenya",
        "code": "72",
        "slug": "diamond-trust-bank-kenya",
        "short_name": "DTB",
        "website": "https://ke.dtbafrica.com",
        "support_email": "customerservice@dtbafrica.com",
        "type": "commercial",
        "aliases": [
          "dtb",
          "diamond trust bank"
        ]
      },
      {
        "name": "Family Bank",
        "code": "22",
        "slug": "family-bank",
        "short_name": "Family Bank",
        "website": "https://familybank.co.ke",
        "support_email": "contactcenter@familybank.co.ke",
        "type": "commercial",
        "aliases": [
          "family"
        ]
      },
      {
        "name": "Bank of Africa Kenya",
        "code": "55",
        "slug": "bank-of-africa-kenya",
        "short_name": "BOA Kenya",
        "website": "https://www.boakenya.com",
        "support_email": "info@boakenya.com",
        "type": "commercial",
        "aliases": [
          "boa kenya",
          "bank of africa"
        ]
      }
    ],
    "KM": [
      {
        "name": "Exim Bank Comores",
        "code": "EXTNKMKM",
        "slug": "exim-bank-comores",
        "short_name": "Exim Bank",
        "type": "commercial"
      },
      {
        "name": "Banque pour l Industrie et le Commerce Comores",
        "code": "BICCKMKM",
        "slug": "bic-comores",
        "short_name": "BIC Comores",
        "type": "commercial",
        "aliases": [
          "BIC"
        ]
      }
    ],
    "LR": [
      {
        "name": "Ecobank Liberia",
        "code": "ECOCLRLM",
        "slug": "ecobank-liberia",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Guaranty Trust Bank Liberia",
        "code": "GTBILRLM",
        "slug": "gtbank-liberia",
        "short_name": "GTBank",
        "brand_slug": "gtbank",
        "type": "commercial"
      },
      {
        "name": "United Bank for Africa Liberia",
        "code": "UNAFLRLM",
        "slug": "uba-liberia",
        "short_name": "UBA Liberia",
        "brand_slug": "uba",
        "type": "commercial"
      },
      {
        "name": "International Bank Liberia",
        "code": "IBLRLRLM",
        "slug": "international-bank-liberia",
        "short_name": "IBLL",
        "type": "commercial",
        "aliases": [
          "IBLL"
        ]
      },
      {
        "name": "Liberian Bank for Development and Investment",
        "code": "LBDELRLM",
        "slug": "lbdi-liberia",
        "short_name": "LBDI",
        "type": "commercial",
        "aliases": [
          "LBDI"
        ]
      }
    ],
    "LS": [
      {
        "name": "Standard Lesotho Bank",
        "code": "SBICLSMX",
        "slug": "standard-lesotho-bank",
        "short_name": "Standard Lesotho",
        "brand_slug": "standard-bank",
        "type": "commercial"
      },
      {
        "name": "First National Bank Lesotho",
        "code": "FIRNLSMX",
        "slug": "fnb-lesotho",
        "short_name": "FNB Lesotho",
        "brand_slug": "fnb",
        "type": "commercial"
      },
      {
        "name": "Nedbank Lesotho",
        "code": "NEDLLSMX",
        "slug": "nedbank-lesotho",
        "short_name": "Nedbank",
        "brand_slug": "nedbank",
        "type": "commercial"
      }
    ],
    "LY": [
      {
        "name": "Jumhouria Bank",
        "code": "JAMBLYLT",
        "slug": "jumhouria-bank",
        "short_name": "Jumhouria Bank",
        "type": "commercial",
        "aliases": [
          "Gumhouria Bank"
        ]
      },
      {
        "name": "Wahda Bank",
        "code": "WAHBLYLX",
        "slug": "wahda-bank",
        "short_name": "Wahda Bank",
        "type": "commercial"
      }
    ],
    "MA": [
      {
        "name": "Attijariwafa Bank",
        "code": "BCMAMAMC",
        "slug": "attijariwafa-bank",
        "short_name": "Attijariwafa",
        "type": "commercial"
      },
      {
        "name": "Banque Centrale Populaire",
        "code": "BOCAMAMC",
        "slug": "banque-centrale-populaire",
        "short_name": "BCP",
        "type": "commercial",
        "aliases": [
          "BCP",
          "Banque Populaire"
        ]
      },
      {
        "name": "Societe Generale Maroc",
        "code": "SGMBMAMC",
        "slug": "societe-generale-maroc",
        "short_name": "SG Maroc",
        "type": "commercial"
      }
    ],
    "MG": [
      {
        "name": "BNI Madagascar",
        "code": "CLMDMGMG",
        "slug": "bni-madagascar",
        "short_name": "BNI",
        "type": "commercial",
        "aliases": [
          "BNI"
        ]
      },
      {
        "name": "Bank of Africa Madagascar",
        "code": "AFRIMGMG",
        "slug": "bank-of-africa-madagascar",
        "short_name": "BOA Madagascar",
        "type": "commercial",
        "aliases": [
          "BOA"
        ]
      }
    ],
    "ML": [
      {
        "name": "Bank of Africa Mali",
        "code": "AFRIMLBA",
        "slug": "bank-of-africa-mali",
        "short_name": "BOA Mali",
        "type": "commercial",
        "aliases": [
          "BOA"
        ]
      },
      {
        "name": "Banque de Developpement du Mali",
        "code": "BDMAMLBA",
        "slug": "bdm-mali",
        "short_name": "BDM-SA",
        "type": "commercial",
        "aliases": [
          "BDM"
        ]
      },
      {
        "name": "Ecobank Mali",
        "code": "ECOCMLBA",
        "slug": "ecobank-mali",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Coris Bank International Mali",
        "code": "CORIMLBA",
        "slug": "coris-bank-mali",
        "short_name": "Coris Bank",
        "type": "commercial"
      },
      {
        "name": "United Bank for Africa Mali",
        "code": "UNAFMLBA",
        "slug": "uba-mali",
        "short_name": "UBA Mali",
        "brand_slug": "uba",
        "type": "commercial"
      }
    ],
    "MR": [
      {
        "name": "Banque Mauritanienne pour le Commerce International",
        "code": "MBICMRMR",
        "slug": "bmci-mauritania",
        "short_name": "BMCI",
        "type": "commercial",
        "aliases": [
          "BMCI"
        ]
      },
      {
        "name": "Attijari Bank Mauritanie",
        "code": "BCMAMRMR",
        "slug": "attijari-bank-mauritanie",
        "short_name": "Attijari Mauritanie",
        "type": "commercial"
      }
    ],
    "MU": [
      {
        "name": "Mauritius Commercial Bank",
        "code": "MCBLMUMU",
        "slug": "mauritius-commercial-bank",
        "short_name": "MCB",
        "type": "commercial",
        "aliases": [
          "MCB"
        ]
      },
      {
        "name": "State Bank of Mauritius",
        "code": "STCBMUMU",
        "slug": "state-bank-of-mauritius",
        "short_name": "SBM",
        "type": "commercial",
        "aliases": [
          "SBM"
        ]
      },
      {
        "name": "Absa Bank Mauritius",
        "code": "BARCMUMU",
        "slug": "absa-bank-mauritius",
        "short_name": "Absa Mauritius",
        "brand_slug": "absa",
        "type": "commercial"
      }
    ],
    "MW": [
      {
        "name": "National Bank of Malawi",
        "code": "NBMAMWMW",
        "slug": "national-bank-of-malawi",
        "short_name": "NBM",
        "type": "commercial",
        "aliases": [
          "NBM"
        ]
      },
      {
        "name": "Standard Bank Malawi",
        "code": "SBICMWMX",
        "slug": "standard-bank-malawi",
        "short_name": "Standard Bank",
        "brand_slug": "standard-bank",
        "type": "commercial"
      },
      {
        "name": "Ecobank Malawi",
        "code": "ECOCMWMW",
        "slug": "ecobank-malawi",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      }
    ],
    "MZ": [
      {
        "name": "Millennium bim",
        "code": "BIMOMZMX",
        "slug": "millennium-bim",
        "short_name": "Millennium bim",
        "type": "commercial",
        "aliases": [
          "BIM"
        ]
      },
      {
        "name": "Banco Comercial e de Investimentos",
        "code": "CGDIMZMA",
        "slug": "bci-mozambique",
        "short_name": "BCI",
        "type": "commercial",
        "aliases": [
          "BCI"
        ]
      },
      {
        "name": "Standard Bank Mozambique",
        "code": "SBICMZMX",
        "slug": "standard-bank-mozambique",
        "short_name": "Standard Bank",
        "brand_slug": "standard-bank",
        "type": "commercial"
      }
    ],
    "NA": [
      {
        "name": "Bank Windhoek",
        "code": "BWLINANX",
        "slug": "bank-windhoek",
        "short_name": "Bank Windhoek",
        "type": "commercial"
      },
      {
        "name": "First National Bank of Namibia",
        "code": "FIRNNANX",
        "slug": "fnb-namibia",
        "short_name": "FNB Namibia",
        "brand_slug": "fnb",
        "type": "commercial"
      },
      {
        "name": "Standard Bank Namibia",
        "code": "SBNMNANX",
        "slug": "standard-bank-namibia",
        "short_name": "Standard Bank",
        "brand_slug": "standard-bank",
        "type": "commercial"
      }
    ],
    "NE": [
      {
        "name": "Bank of Africa Niger",
        "code": "AFRINENI",
        "slug": "bank-of-africa-niger",
        "short_name": "BOA Niger",
        "type": "commercial",
        "aliases": [
          "BOA"
        ]
      },
      {
        "name": "Ecobank Niger",
        "code": "ECOCNENI",
        "slug": "ecobank-niger",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Coris Bank International Niger",
        "code": "CORINENI",
        "slug": "coris-bank-niger",
        "short_name": "Coris Bank",
        "type": "commercial"
      },
      {
        "name": "Societe Nigerienne de Banque",
        "code": "SONINENI",
        "slug": "sonibank-niger",
        "short_name": "SONIBANK",
        "type": "commercial",
        "aliases": [
          "SONIBANK"
        ]
      },
      {
        "name": "Orabank Niger",
        "code": "ORBKNENI",
        "slug": "orabank-niger",
        "short_name": "Orabank",
        "type": "commercial"
      }
    ],
    "NG": [
      {
        "name": "Access Bank",
        "code": "044",
        "slug": "access-bank",
        "brand_slug": "access-bank",
        "short_name": "Access",
        "ussd": "*901#",
        "website": "https://www.accessbankplc.com",
        "support_email": "contactcenter@accessbankplc.com",
        "type": "commercial",
        "aliases": [
          "access",
          "access bank plc"
        ]
      },
      {
        "name": "Ecobank Nigeria",
        "code": "050",
        "slug": "ecobank-nigeria",
        "brand_slug": "ecobank",
        "short_name": "Ecobank",
        "ussd": "*326#",
        "website": "https://www.ecobank.com/ng/personal-banking",
        "support_email": "engcontactcentre@ecobank.com",
        "type": "commercial",
        "aliases": [
          "ecobank"
        ]
      },
      {
        "name": "Fidelity Bank",
        "code": "070",
        "slug": "fidelity-bank",
        "brand_slug": "fidelity-bank",
        "short_name": "Fidelity",
        "ussd": "*770#",
        "website": "https://www.fidelitybank.ng",
        "support_email": "true.serve@fidelitybank.ng",
        "type": "commercial",
        "aliases": [
          "fidelity"
        ]
      },
      {
        "name": "First Bank of Nigeria",
        "code": "011",
        "slug": "first-bank-of-nigeria",
        "brand_slug": "first-bank",
        "short_name": "First Bank",
        "ussd": "*894#",
        "website": "https://www.firstbanknigeria.com",
        "support_email": "firstcontact@firstbanknigeria.com",
        "type": "commercial",
        "aliases": [
          "first bank",
          "fbn"
        ]
      },
      {
        "name": "Guaranty Trust Bank",
        "code": "058",
        "slug": "guaranty-trust-bank",
        "brand_slug": "gtbank",
        "short_name": "GTBank",
        "ussd": "*737#",
        "website": "https://www.gtbank.com",
        "support_email": "gtbankmailsupport@gtbank.com",
        "type": "commercial",
        "aliases": [
          "gtbank",
          "gtb"
        ]
      },
      {
        "name": "Stanbic IBTC Bank",
        "code": "221",
        "slug": "stanbic-ibtc-bank",
        "brand_slug": "stanbic-ibtc",
        "short_name": "Stanbic IBTC",
        "ussd": "*909#",
        "website": "https://www.stanbicibtcbank.com",
        "support_email": "customercarenigeria@stanbicibtc.com",
        "type": "commercial",
        "aliases": [
          "stanbic",
          "stanbic ibtc"
        ]
      },
      {
        "name": "Sterling Bank",
        "code": "232",
        "slug": "sterling-bank",
        "brand_slug": "sterling-bank",
        "short_name": "Sterling",
        "ussd": "*822#",
        "website": "https://sterling.ng",
        "support_email": "customercare@sterling.ng",
        "type": "commercial",
        "aliases": [
          "sterling"
        ]
      },
      {
        "name": "United Bank for Africa",
        "code": "033",
        "slug": "united-bank-for-africa",
        "brand_slug": "uba",
        "short_name": "UBA",
        "ussd": "*919#",
        "website": "https://www.ubagroup.com",
        "support_email": "cfc@ubagroup.com",
        "type": "commercial",
        "aliases": [
          "uba",
          "united bank for africa"
        ]
      },
      {
        "name": "Wema Bank",
        "code": "035",
        "slug": "wema-bank",
        "brand_slug": "wema-bank",
        "short_name": "Wema",
        "ussd": "*945#",
        "website": "https://www.wemabank.com",
        "support_email": "purpleconnect@wemabank.com",
        "type": "commercial",
        "aliases": [
          "wema",
          "alat by wema"
        ]
      },
      {
        "name": "Zenith Bank",
        "code": "057",
        "slug": "zenith-bank",
        "brand_slug": "zenith-bank",
        "short_name": "Zenith",
        "ussd": "*966#",
        "website": "https://www.zenithbank.com",
        "support_email": "info@zenithbank.com",
        "type": "commercial",
        "aliases": [
          "zenith"
        ]
      },
      {
        "name": "First City Monument Bank",
        "code": "214",
        "slug": "fcmb",
        "short_name": "FCMB",
        "ussd": "*329#",
        "website": "https://www.fcmb.com",
        "support_email": "customerservice@fcmb.com",
        "type": "commercial",
        "aliases": [
          "fcmb",
          "first city monument bank"
        ]
      },
      {
        "name": "Union Bank of Nigeria",
        "code": "032",
        "slug": "union-bank",
        "short_name": "Union Bank",
        "ussd": "*826#",
        "website": "https://www.unionbankng.com",
        "support_email": "customerservice@unionbankng.com",
        "type": "commercial",
        "aliases": [
          "union bank"
        ]
      },
      {
        "name": "Polaris Bank",
        "code": "076",
        "slug": "polaris-bank",
        "short_name": "Polaris",
        "ussd": "*833#",
        "website": "https://www.polarisbanklimited.com",
        "support_email": "yescenter@polarisbanklimited.com",
        "type": "commercial",
        "aliases": [
          "polaris"
        ]
      },
      {
        "name": "Keystone Bank",
        "code": "082",
        "slug": "keystone-bank",
        "short_name": "Keystone",
        "ussd": "*7111#",
        "website": "https://www.keystonebankng.com",
        "support_email": "contactcentre@keystonebankng.com",
        "type": "commercial",
        "aliases": [
          "keystone"
        ]
      },
      {
        "name": "Unity Bank",
        "code": "215",
        "slug": "unity-bank",
        "short_name": "Unity",
        "ussd": "*7799#",
        "website": "https://www.unitybankng.com",
        "support_email": "we_care@unitybankng.com",
        "type": "commercial",
        "aliases": [
          "unity"
        ]
      },
      {
        "name": "Providus Bank",
        "code": "101",
        "slug": "providus-bank",
        "short_name": "Providus",
        "ussd": "*770#",
        "website": "https://providusbank.com",
        "support_email": "contact@providusbank.com",
        "type": "commercial",
        "aliases": [
          "providus"
        ]
      },
      {
        "name": "Titan Trust Bank",
        "code": "102",
        "slug": "titan-trust-bank",
        "short_name": "Titan Trust",
        "ussd": "*922#",
        "website": "https://titantrustbank.com",
        "support_email": "contactcenter@titantrustbank.com",
        "type": "commercial",
        "aliases": [
          "ttb",
          "titan"
        ]
      },
      {
        "name": "Premium Trust Bank",
        "code": "105",
        "slug": "premium-trust-bank",
        "short_name": "Premium Trust",
        "ussd": "*866#",
        "website": "https://www.premiumtrustbank.com",
        "support_email": "customercare@premiumtrustbank.com",
        "type": "commercial",
        "aliases": [
          "premium trust"
        ]
      },
      {
        "name": "Optimus Bank",
        "code": "107",
        "slug": "optimus-bank",
        "short_name": "Optimus",
        "ussd": "*909#",
        "website": "https://optimusbank.com",
        "support_email": "contact@optimusbank.com",
        "type": "commercial",
        "aliases": [
          "optimus"
        ]
      },
      {
        "name": "Globus Bank",
        "code": "103",
        "slug": "globus-bank",
        "short_name": "Globus",
        "ussd": "*989#",
        "website": "https://globusbank.com",
        "support_email": "customercare@globusbank.com",
        "type": "commercial",
        "aliases": [
          "globus"
        ]
      },
      {
        "name": "Parallex Bank",
        "code": "104",
        "slug": "parallex-bank",
        "short_name": "Parallex",
        "ussd": "*322#",
        "website": "https://parallexbank.com",
        "support_email": "customercare@parallexbank.com",
        "type": "commercial",
        "aliases": [
          "parallex"
        ]
      },
      {
        "name": "SunTrust Bank",
        "code": "100",
        "slug": "suntrust-bank",
        "short_name": "SunTrust",
        "website": "https://suntrustng.com",
        "support_email": "customerservice@suntrustng.com",
        "type": "commercial",
        "aliases": [
          "suntrust"
        ]
      },
      {
        "name": "Standard Chartered Bank Nigeria",
        "code": "068",
        "slug": "standard-chartered-nigeria",
        "short_name": "Standard Chartered",
        "website": "https://www.sc.com/ng",
        "support_email": "clientcare.ng@sc.com",
        "type": "commercial",
        "aliases": [
          "scb",
          "standard chartered"
        ]
      },
      {
        "name": "Citibank Nigeria",
        "code": "023",
        "slug": "citibank-nigeria",
        "short_name": "Citibank",
        "website": "https://www.citigroup.com",
        "support_email": "clientservicesnigeria@citi.com",
        "type": "commercial",
        "aliases": [
          "citi",
          "citibank"
        ]
      }
    ],
    "RW": [
      {
        "name": "Bank of Kigali",
        "code": "BK",
        "slug": "bank-of-kigali",
        "brand_slug": "bank-of-kigali",
        "short_name": "BK",
        "website": "https://www.bk.rw",
        "support_email": "customerservice@bk.rw",
        "type": "commercial",
        "aliases": [
          "bk"
        ]
      },
      {
        "name": "Equity Bank Rwanda",
        "code": "EQR",
        "slug": "equity-bank-rwanda",
        "brand_slug": "equity-bank",
        "short_name": "Equity",
        "website": "https://equitygroupholdings.com/rw",
        "support_email": "info@equitybank.co.rw",
        "type": "commercial",
        "aliases": [
          "equity rwanda"
        ]
      },
      {
        "name": "I&M Bank Rwanda",
        "code": "IMR",
        "slug": "i-and-m-bank-rwanda",
        "brand_slug": "im-bank",
        "short_name": "I&M",
        "website": "https://www.imbank.com/rwanda",
        "support_email": "customercare@imbank.co.rw",
        "type": "commercial",
        "aliases": [
          "i&m rwanda",
          "im bank rwanda"
        ]
      },
      {
        "name": "KCB Bank Rwanda",
        "code": "KCBR",
        "slug": "kcb-bank-rwanda",
        "brand_slug": "kcb",
        "short_name": "KCB",
        "website": "https://rw.kcbgroup.com",
        "support_email": "contactcentre@rw.kcbgroup.com",
        "type": "commercial",
        "aliases": [
          "kcb rwanda"
        ]
      },
      {
        "name": "Urwego Bank",
        "code": "URW",
        "slug": "urwego-bank",
        "brand_slug": "urwego-bank",
        "short_name": "Urwego",
        "website": "https://www.urwegobank.com",
        "support_email": "info@urwegobank.com",
        "type": "microfinance",
        "aliases": [
          "urwego"
        ]
      }
    ],
    "SC": [
      {
        "name": "Nouvobanq",
        "code": "NOVHSCSC",
        "slug": "nouvobanq",
        "short_name": "Nouvobanq",
        "type": "commercial"
      },
      {
        "name": "MCB Seychelles",
        "code": "MCBLSCSC",
        "slug": "mcb-seychelles",
        "short_name": "MCB Seychelles",
        "type": "commercial"
      },
      {
        "name": "Absa Bank Seychelles",
        "code": "BARCSCSC",
        "slug": "absa-bank-seychelles",
        "short_name": "Absa Seychelles",
        "brand_slug": "absa",
        "type": "commercial"
      }
    ],
    "SD": [
      {
        "name": "Bank of Khartoum",
        "code": "BAKHSDKH",
        "slug": "bank-of-khartoum",
        "short_name": "Bank of Khartoum",
        "type": "islamic",
        "aliases": [
          "BOK"
        ]
      },
      {
        "name": "Faisal Islamic Bank Sudan",
        "code": "FISBSDKH",
        "slug": "faisal-islamic-bank-sudan",
        "short_name": "Faisal Islamic Bank",
        "type": "islamic"
      }
    ],
    "SL": [
      {
        "name": "Rokel Commercial Bank",
        "code": "RCB",
        "slug": "rokel-commercial-bank",
        "short_name": "Rokel",
        "website": "https://rcb.rokelbank.sl",
        "type": "commercial",
        "aliases": [
          "rokel",
          "rcb"
        ]
      },
      {
        "name": "Sierra Leone Commercial Bank",
        "code": "SLCB",
        "slug": "sierra-leone-commercial-bank",
        "short_name": "SLCB",
        "website": "https://slcb.com",
        "type": "commercial",
        "aliases": [
          "slcb",
          "commercial bank"
        ]
      },
      {
        "name": "Guaranty Trust Bank Sierra Leone",
        "code": "GTB",
        "slug": "guaranty-trust-bank-sierra-leone",
        "short_name": "GTBank",
        "website": "https://www.gtbank.com",
        "type": "commercial",
        "aliases": [
          "gtbank sierra leone",
          "gtb"
        ]
      },
      {
        "name": "Ecobank Sierra Leone",
        "code": "ECO",
        "slug": "ecobank-sierra-leone",
        "short_name": "Ecobank",
        "website": "https://www.ecobank.com/sl/personal-banking",
        "type": "commercial",
        "aliases": [
          "ecobank sierra leone"
        ]
      },
      {
        "name": "United Bank for Africa Sierra Leone",
        "code": "UBA",
        "slug": "united-bank-for-africa-sierra-leone",
        "short_name": "UBA",
        "website": "https://www.ubasierraleone.com",
        "type": "commercial",
        "aliases": [
          "uba sierra leone"
        ]
      },
      {
        "name": "Zenith Bank Sierra Leone",
        "code": "ZEN",
        "slug": "zenith-bank-sierra-leone",
        "short_name": "Zenith",
        "website": "https://www.zenithbank.com",
        "type": "commercial",
        "aliases": [
          "zenith sierra leone"
        ]
      }
    ],
    "SN": [
      {
        "name": "CBAO Groupe Attijariwafa Bank",
        "code": "SN001",
        "slug": "cbao",
        "short_name": "CBAO",
        "website": "https://www.cbao.sn",
        "type": "commercial",
        "aliases": [
          "cbao",
          "compagnie bancaire de l'afrique occidentale"
        ]
      },
      {
        "name": "Ecobank Sénégal",
        "code": "SN002",
        "slug": "ecobank-senegal",
        "brand_slug": "ecobank",
        "short_name": "Ecobank",
        "website": "https://www.ecobank.com/sn/personal-banking",
        "type": "commercial",
        "aliases": [
          "ecobank senegal"
        ]
      },
      {
        "name": "UBA Sénégal",
        "code": "SN003",
        "slug": "uba-senegal",
        "brand_slug": "uba",
        "short_name": "UBA",
        "website": "https://www.ubasenegal.com",
        "type": "commercial",
        "aliases": [
          "uba senegal"
        ]
      },
      {
        "name": "Société Générale Sénégal",
        "code": "SN004",
        "slug": "societe-generale-senegal",
        "short_name": "Societe Generale",
        "website": "https://societegenerale.sn",
        "type": "commercial",
        "aliases": [
          "sgbs",
          "societe generale de banques au senegal"
        ]
      },
      {
        "name": "Banque Atlantique Sénégal",
        "code": "SN005",
        "slug": "banque-atlantique-senegal",
        "short_name": "Banque Atlantique",
        "website": "https://www.banqueatlantique.net",
        "type": "commercial"
      },
      {
        "name": "Orabank Sénégal",
        "code": "SN006",
        "slug": "orabank-senegal",
        "short_name": "Orabank",
        "website": "https://www.orabank.net",
        "type": "commercial"
      },
      {
        "name": "Bank of Africa Senegal",
        "code": "SN007",
        "slug": "bank-of-africa-senegal",
        "short_name": "BOA",
        "website": "https://www.boasenegal.com",
        "type": "commercial",
        "aliases": [
          "boa senegal",
          "bank of africa senegal"
        ]
      },
      {
        "name": "La Banque Agricole",
        "code": "SN008",
        "slug": "la-banque-agricole",
        "short_name": "LBA",
        "website": "https://www.labanqueagricole.sn",
        "type": "commercial",
        "aliases": [
          "banque agricole",
          "cncas"
        ]
      },
      {
        "name": "Coris Bank International Senegal",
        "code": "SN009",
        "slug": "coris-bank-international-senegal",
        "short_name": "Coris Bank",
        "website": "https://senegal.coris.bank",
        "support_email": "corissn@coris-bank.sn",
        "type": "commercial",
        "aliases": [
          "coris bank senegal",
          "coris"
        ]
      }
    ],
    "SO": [
      {
        "name": "Salaam Somali Bank",
        "code": "SSBMSOSM",
        "slug": "salaam-somali-bank",
        "short_name": "Salaam Somali Bank",
        "type": "islamic"
      },
      {
        "name": "International Bank of Somalia",
        "code": "IBOSSOSM",
        "slug": "international-bank-of-somalia",
        "short_name": "IBS Bank",
        "type": "islamic",
        "aliases": [
          "IBS"
        ]
      }
    ],
    "SS": [
      {
        "name": "KCB Bank South Sudan",
        "code": "KCBLSSJB",
        "slug": "kcb-bank-south-sudan",
        "short_name": "KCB South Sudan",
        "brand_slug": "kcb",
        "type": "commercial"
      },
      {
        "name": "Equity Bank South Sudan",
        "code": "EQBLSSJB",
        "slug": "equity-bank-south-sudan",
        "short_name": "Equity South Sudan",
        "brand_slug": "equity-bank",
        "type": "commercial"
      }
    ],
    "ST": [
      {
        "name": "Banco Internacional de Sao Tome e Principe",
        "code": "INOISTST",
        "slug": "bistp-sao-tome",
        "short_name": "BISTP",
        "type": "commercial",
        "aliases": [
          "BISTP"
        ]
      },
      {
        "name": "Ecobank Sao Tome e Principe",
        "code": "ECOCSTST",
        "slug": "ecobank-sao-tome",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "BGFIBank Sao Tome e Principe",
        "code": "BGFISTST",
        "slug": "bgfibank-sao-tome",
        "short_name": "BGFIBank",
        "type": "commercial"
      }
    ],
    "SZ": [
      {
        "name": "Nedbank Eswatini",
        "code": "NESWSZMX",
        "slug": "nedbank-eswatini",
        "short_name": "Nedbank",
        "brand_slug": "nedbank",
        "type": "commercial"
      },
      {
        "name": "Standard Bank Eswatini",
        "code": "SBICSZMX",
        "slug": "standard-bank-eswatini",
        "short_name": "Standard Bank",
        "brand_slug": "standard-bank",
        "type": "commercial"
      },
      {
        "name": "First National Bank Eswatini",
        "code": "FIRNSZMX",
        "slug": "fnb-eswatini",
        "short_name": "FNB Eswatini",
        "brand_slug": "fnb",
        "type": "commercial"
      }
    ],
    "TD": [
      {
        "name": "Ecobank Tchad",
        "code": "ECOCTDND",
        "slug": "ecobank-tchad",
        "short_name": "Ecobank",
        "brand_slug": "ecobank",
        "type": "commercial"
      },
      {
        "name": "Societe Generale Tchad",
        "code": "SGCTTDND",
        "slug": "societe-generale-tchad",
        "short_name": "SG Tchad",
        "type": "commercial"
      },
      {
        "name": "Commercial Bank Tchad",
        "code": "CBITTDND",
        "slug": "commercial-bank-tchad",
        "short_name": "CBT",
        "type": "commercial",
        "aliases": [
          "CBT"
        ]
      },
      {
        "name": "Orabank Tchad",
        "code": "ORABTDND",
        "slug": "orabank-tchad",
        "short_name": "Orabank",
        "type": "commercial"
      }
    ],
    "TG": [
      {
        "name": "Ecobank Togo",
        "code": "TG001",
        "slug": "ecobank-togo",
        "short_name": "Ecobank",
        "website": "https://www.ecobank.com",
        "type": "commercial"
      },
      {
        "name": "Orabank Togo",
        "code": "TG002",
        "slug": "orabank-togo",
        "short_name": "Orabank",
        "website": "https://www.orabank.net",
        "type": "commercial"
      },
      {
        "name": "Bank of Africa Togo",
        "code": "TG003",
        "slug": "boa-togo",
        "short_name": "BOA",
        "website": "https://www.boafrance.com",
        "type": "commercial"
      },
      {
        "name": "Banque Atlantique Togo",
        "code": "TG004",
        "slug": "banque-atlantique-togo",
        "short_name": "Banque Atlantique",
        "website": "https://www.banqueatlantique.net",
        "type": "commercial"
      },
      {
        "name": "NSIA Banque Togo",
        "code": "TG005",
        "slug": "nsia-banque-togo",
        "short_name": "NSIA",
        "website": "https://www.nsiabanque.com",
        "type": "commercial"
      },
      {
        "name": "Coris Bank International Togo",
        "code": "TG006",
        "slug": "coris-bank-togo",
        "short_name": "Coris",
        "website": "https://www.coris.bank",
        "type": "commercial"
      }
    ],
    "TN": [
      {
        "name": "Amen Bank",
        "code": "CFCTTNTT",
        "slug": "amen-bank",
        "short_name": "Amen Bank",
        "type": "commercial"
      },
      {
        "name": "Attijari Bank Tunisia",
        "code": "BSTUTNTT",
        "slug": "attijari-bank-tunisia",
        "short_name": "Attijari Tunisia",
        "type": "commercial"
      },
      {
        "name": "Arab Tunisian Bank",
        "code": "ATBKTNTT",
        "slug": "arab-tunisian-bank",
        "short_name": "ATB",
        "type": "commercial",
        "aliases": [
          "ATB"
        ]
      }
    ],
    "TZ": [
      {
        "name": "Absa Bank Tanzania Limited",
        "code": "BARCTZTZ",
        "slug": "absa-bank-tanzania",
        "brand_slug": "absa",
        "short_name": "Absa",
        "website": "https://www.absa.co.tz",
        "type": "commercial",
        "aliases": [
          "absa tanzania",
          "barclays tanzania"
        ]
      },
      {
        "name": "CRDB Bank PLC",
        "code": "CORUTZTZ",
        "slug": "crdb-bank-tanzania",
        "short_name": "CRDB",
        "website": "https://www.crdbbank.co.tz",
        "type": "commercial",
        "aliases": [
          "crdb",
          "crdb bank"
        ]
      },
      {
        "name": "National Bank of Commerce",
        "code": "NLCBTZTX",
        "slug": "nbc-tanzania",
        "short_name": "NBC",
        "website": "https://www.nbc.co.tz",
        "type": "commercial",
        "aliases": [
          "nbc",
          "nbc tanzania"
        ]
      },
      {
        "name": "NMB Bank PLC",
        "code": "NMIBTZTZ",
        "slug": "nmb-bank-tanzania",
        "short_name": "NMB",
        "website": "https://www.nmbbank.co.tz",
        "type": "commercial",
        "aliases": [
          "nmb",
          "national microfinance bank"
        ]
      },
      {
        "name": "Stanbic Bank Tanzania Limited",
        "code": "SBICTZTX",
        "slug": "stanbic-bank-tanzania",
        "short_name": "Stanbic",
        "website": "https://www.stanbicbank.co.tz",
        "type": "commercial",
        "aliases": [
          "stanbic tanzania",
          "standard bank tanzania"
        ]
      }
    ],
    "UG": [
      {
        "name": "Absa Bank Uganda Limited",
        "code": "BARCUGKX",
        "slug": "absa-bank-uganda",
        "brand_slug": "absa",
        "short_name": "Absa",
        "website": "https://www.absa.co.ug",
        "type": "commercial",
        "aliases": [
          "absa uganda",
          "barclays uganda"
        ]
      },
      {
        "name": "Centenary Rural Development Bank",
        "code": "CERBUGKA",
        "slug": "centenary-bank-uganda",
        "short_name": "Centenary",
        "website": "https://www.centenarybank.co.ug",
        "type": "commercial",
        "aliases": [
          "centenary bank",
          "centenary"
        ]
      },
      {
        "name": "DFCU Bank Limited",
        "code": "DFCUUGKA",
        "slug": "dfcu-bank-uganda",
        "short_name": "DFCU",
        "website": "https://www.dfcugroup.com",
        "type": "commercial",
        "aliases": [
          "dfcu",
          "dfcu bank"
        ]
      },
      {
        "name": "Equity Bank Uganda Limited",
        "code": "EQBLUGKA",
        "slug": "equity-bank-uganda",
        "brand_slug": "equity-bank",
        "short_name": "Equity",
        "website": "https://equitygroupholdings.com/ug",
        "type": "commercial",
        "aliases": [
          "equity uganda",
          "equity bank"
        ]
      },
      {
        "name": "Stanbic Bank Uganda Limited",
        "code": "SBICUGKX",
        "slug": "stanbic-bank-uganda",
        "short_name": "Stanbic",
        "website": "https://www.stanbicbank.co.ug",
        "type": "commercial",
        "aliases": [
          "stanbic uganda",
          "standard bank uganda"
        ]
      }
    ],
    "ZA": [
      {
        "name": "Absa Bank South Africa",
        "code": "632005",
        "slug": "absa-bank-south-africa",
        "brand_slug": "absa",
        "short_name": "Absa",
        "website": "https://www.absa.co.za",
        "support_email": "absa@absa.africa",
        "type": "commercial",
        "aliases": [
          "absa south africa"
        ]
      },
      {
        "name": "Capitec Bank",
        "code": "470010",
        "slug": "capitec-bank",
        "brand_slug": "capitec",
        "short_name": "Capitec",
        "website": "https://www.capitecbank.co.za",
        "support_email": "clientcare@capitecbank.co.za",
        "type": "commercial",
        "aliases": [
          "capitec"
        ]
      },
      {
        "name": "First National Bank",
        "code": "250655",
        "slug": "first-national-bank",
        "brand_slug": "fnb",
        "short_name": "FNB",
        "website": "https://www.fnb.co.za",
        "support_email": "rbjacobs@fnb.co.za",
        "type": "commercial",
        "aliases": [
          "fnb"
        ]
      },
      {
        "name": "Nedbank",
        "code": "198765",
        "slug": "nedbank",
        "brand_slug": "nedbank",
        "short_name": "Nedbank",
        "website": "https://personal.nedbank.co.za",
        "support_email": "nedbank@nedbank.co.za",
        "type": "commercial",
        "aliases": [
          "nedbank"
        ]
      },
      {
        "name": "Standard Bank South Africa",
        "code": "051001",
        "slug": "standard-bank-south-africa",
        "brand_slug": "standard-bank",
        "short_name": "Standard Bank",
        "website": "https://www.standardbank.co.za",
        "support_email": "information@standardbank.co.za",
        "type": "commercial",
        "aliases": [
          "standard bank"
        ]
      }
    ],
    "ZM": [
      {
        "name": "Absa Bank Zambia PLC",
        "code": "BARCZMLX",
        "slug": "absa-bank-zambia",
        "brand_slug": "absa",
        "short_name": "Absa",
        "website": "https://www.absa.co.zm",
        "type": "commercial",
        "aliases": [
          "absa zambia",
          "barclays zambia"
        ]
      },
      {
        "name": "First National Bank Zambia",
        "code": "FIRNZMLX",
        "slug": "fnb-zambia",
        "brand_slug": "fnb",
        "short_name": "FNB",
        "website": "https://www.fnbzambia.co.zm",
        "type": "commercial",
        "aliases": [
          "fnb",
          "fnb zambia"
        ]
      },
      {
        "name": "Stanbic Bank Zambia Limited",
        "code": "SBICZMLX",
        "slug": "stanbic-bank-zambia",
        "short_name": "Stanbic",
        "website": "https://www.stanbicbank.co.zm",
        "type": "commercial",
        "aliases": [
          "stanbic zambia",
          "standard bank zambia"
        ]
      },
      {
        "name": "Zambia National Commercial Bank",
        "code": "ZNCOZMLU",
        "slug": "zanaco",
        "short_name": "Zanaco",
        "website": "https://www.zanaco.co.zm",
        "type": "commercial",
        "aliases": [
          "zanaco",
          "zanaco bank"
        ]
      }
    ],
    "ZW": [
      {
        "name": "CBZ Bank Limited",
        "code": "COBZZWHA",
        "slug": "cbz-bank-zimbabwe",
        "short_name": "CBZ Bank",
        "type": "commercial",
        "aliases": [
          "CBZ"
        ]
      },
      {
        "name": "Stanbic Bank Zimbabwe",
        "code": "SBICZWHX",
        "slug": "stanbic-bank-zimbabwe",
        "short_name": "Stanbic Zimbabwe",
        "brand_slug": "standard-bank",
        "type": "commercial"
      }
    ]
  },
  "mobileMoneyByCountry": {
    "AO": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "AO",
      "country_name": "Angola",
      "currencies": [
        "AOA"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ao-unitel-money",
          "name": "Unitel Money",
          "brand": "Unitel",
          "operator": "Unitel Serviços de Pagamentos Móveis",
          "country": "AO",
          "country_name": "Angola",
          "category": "mobile_money",
          "currency": "AOA",
          "website": "https://unitelmoney.ao",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://unitelmoney.ao",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "92",
            "93"
          ]
        },
        {
          "id": "ao-afrimoney",
          "name": "Afrimoney",
          "brand": "Africell",
          "operator": "Africell Angola",
          "country": "AO",
          "country_name": "Angola",
          "category": "mobile_money",
          "currency": "AOA",
          "website": "https://www.africell.com/afrimoney",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.africell.com/afrimoney",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "BF": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "BF",
      "country_name": "Burkina Faso",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "bf-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Burkina Faso",
          "country": "BF",
          "country_name": "Burkina Faso",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.orange.bf",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.orange.bf",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          },
          "msisdn_prefixes": [
            "06",
            "07",
            "08",
            "09",
            "54",
            "64",
            "70",
            "71",
            "72",
            "73"
          ]
        },
        {
          "id": "bf-moov-money",
          "name": "Moov Money",
          "brand": "Moov",
          "operator": "Moov Africa Burkina Faso",
          "country": "BF",
          "country_name": "Burkina Faso",
          "category": "mobile_money",
          "currency": "XOF",
          "website": null,
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": null,
            "confidence": "medium"
          },
          "notes": "Operated by Moov Africa Burkina Faso (ONATEL).",
          "msisdn_prefixes": [
            "01",
            "02",
            "03",
            "52",
            "60",
            "61",
            "62",
            "63",
            "65",
            "66",
            "74",
            "75"
          ]
        },
        {
          "id": "bf-wave",
          "name": "Wave",
          "brand": "Wave",
          "operator": "Wave Burkina Faso",
          "country": "BF",
          "country_name": "Burkina Faso",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://www.wave.com",
          "api_documentation_url": "https://docs.wave.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://docs.wave.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "bf-wizall",
          "name": "Wizall Money",
          "brand": "Wizall",
          "operator": "Wizall Money Burkina Faso",
          "country": "BF",
          "country_name": "Burkina Faso",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://wizall.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://wizall.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "BI": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "BI",
      "country_name": "Burundi",
      "currencies": [
        "BIF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "bi-ecocash",
          "name": "EcoCash",
          "brand": "EcoCash",
          "operator": "Econet Wireless Burundi",
          "country": "BI",
          "country_name": "Burundi",
          "category": "mobile_money",
          "currency": "BIF",
          "website": "https://www.econet.bi",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.econet.bi",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "71",
            "72",
            "76",
            "79"
          ]
        },
        {
          "id": "bi-lumicash",
          "name": "Lumicash",
          "brand": "Lumitel",
          "operator": "Lumitel (Viettel Burundi)",
          "country": "BI",
          "country_name": "Burundi",
          "category": "mobile_money",
          "currency": "BIF",
          "website": "https://lumitel.bi",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://lumitel.bi",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "61",
            "64",
            "66"
          ]
        },
        {
          "id": "bi-cashtel",
          "name": "Cashtel",
          "brand": "Cashtel",
          "operator": "Ellis Business Company S.A.",
          "country": "BI",
          "country_name": "Burundi",
          "category": "digital_wallet",
          "currency": "BIF",
          "ussd_code": "*429#",
          "website": "https://cashtel.bi",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://cashtel.bi",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "BRB-licensed SIM-agnostic digital wallet operating across Burundi mobile networks via USSD (*429#) and mobile app."
        }
      ]
    },
    "BJ": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "BJ",
      "country_name": "Benin",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "bj-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN Benin",
          "country": "BJ",
          "country_name": "Benin",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.mtn.bj",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "0196",
            "0197",
            "0166",
            "0167",
            "0150",
            "0151",
            "0152",
            "0153",
            "0154",
            "0156",
            "0157",
            "0159",
            "96",
            "97",
            "66",
            "67"
          ]
        },
        {
          "id": "bj-moov-money",
          "name": "Moov Money",
          "brand": "Moov",
          "operator": "Moov Africa Benin",
          "country": "BJ",
          "country_name": "Benin",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.moov-africa.bj",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.moov-africa.bj",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "0194",
            "0195",
            "0198",
            "0199",
            "0160",
            "0164",
            "0165",
            "0168",
            "0169",
            "94",
            "95",
            "98",
            "99",
            "60",
            "64",
            "65"
          ]
        },
        {
          "id": "bj-celtiis-cash",
          "name": "Celtiis Cash",
          "brand": "Celtiis",
          "operator": "SBIN (Celtiis Benin)",
          "country": "BJ",
          "country_name": "Benin",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.celtiis.bj",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.celtiis.bj",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "0140",
            "0141",
            "0142",
            "0143",
            "0144",
            "40",
            "41",
            "42",
            "43",
            "44"
          ]
        }
      ]
    },
    "BW": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "BW",
      "country_name": "Botswana",
      "currencies": [
        "BWP"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "bw-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Botswana",
          "country": "BW",
          "country_name": "Botswana",
          "category": "mobile_money",
          "currency": "BWP",
          "website": "https://www.orange.co.bw",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "bw-poso-money",
          "name": "Poso Money",
          "brand": "BotswanaPost",
          "operator": "BotswanaPost",
          "country": "BW",
          "country_name": "Botswana",
          "category": "bank_wallet",
          "currency": "BWP",
          "website": "https://www.botswanapost.co.bw",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.botswanapost.co.bw",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Postal digital financial service operated by BotswanaPost."
        }
      ]
    },
    "CD": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "CD",
      "country_name": "Democratic Republic of the Congo",
      "currencies": [
        "CDF",
        "USD"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "cd-mpesa",
          "name": "M-Pesa",
          "brand": "M-Pesa",
          "operator": "Vodacash (Vodacom Congo)",
          "country": "CD",
          "country_name": "Democratic Republic of the Congo",
          "category": "mobile_money",
          "currency": "CDF",
          "supported_currencies": [
            "CDF",
            "USD"
          ],
          "website": "https://www.vodacom.cd",
          "api_documentation_url": "https://openapiportal.m-pesa.com",
          "integration_status": "api_available",
          "supported_operations": [
            "collect",
            "disburse",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://openapiportal.m-pesa.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "81",
            "82"
          ]
        },
        {
          "id": "cd-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Congo RDC",
          "country": "CD",
          "country_name": "Democratic Republic of the Congo",
          "category": "mobile_money",
          "currency": "CDF",
          "supported_currencies": [
            "CDF",
            "USD"
          ],
          "website": "https://www.airtel.cd",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "97",
            "98",
            "99"
          ]
        },
        {
          "id": "cd-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange RDC",
          "country": "CD",
          "country_name": "Democratic Republic of the Congo",
          "category": "mobile_money",
          "currency": "CDF",
          "supported_currencies": [
            "CDF",
            "USD"
          ],
          "website": "https://www.orange.cd",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.orange.cd",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          },
          "msisdn_prefixes": [
            "84",
            "85",
            "89"
          ]
        },
        {
          "id": "cd-afrimoney",
          "name": "Afrimoney",
          "brand": "Africell",
          "operator": "Africell RDC",
          "country": "CD",
          "country_name": "Democratic Republic of the Congo",
          "category": "mobile_money",
          "currency": "CDF",
          "supported_currencies": [
            "CDF",
            "USD"
          ],
          "website": "https://www.africell.com/afrimoney",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.africell.com/afrimoney",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "CF": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "CF",
      "country_name": "Central African Republic",
      "currencies": [
        "XAF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "cf-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Centrafrique",
          "country": "CF",
          "country_name": "Central African Republic",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://www.orange.cf",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.orange.cf",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          }
        }
      ]
    },
    "CG": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "CG",
      "country_name": "Republic of the Congo",
      "currencies": [
        "XAF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "cg-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN Congo",
          "country": "CG",
          "country_name": "Republic of the Congo",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://www.mtn.cg",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "06"
          ]
        },
        {
          "id": "cg-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Congo B",
          "country": "CG",
          "country_name": "Republic of the Congo",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://www.airtel.cg",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "05"
          ]
        }
      ]
    },
    "CI": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "CI",
      "country_name": "Côte d'Ivoire",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ci-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN Côte d'Ivoire",
          "country": "CI",
          "country_name": "Côte d'Ivoire",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.mtn.ci",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "05"
          ]
        },
        {
          "id": "ci-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Côte d'Ivoire",
          "country": "CI",
          "country_name": "Côte d'Ivoire",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.orange.ci",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "07"
          ]
        },
        {
          "id": "ci-moov-money",
          "name": "Moov Money",
          "brand": "Moov",
          "operator": "Moov Africa Côte d'Ivoire",
          "country": "CI",
          "country_name": "Côte d'Ivoire",
          "category": "mobile_money",
          "currency": "XOF",
          "website": null,
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": null,
            "confidence": "medium"
          },
          "notes": "Operated by Moov Africa (Maroc Telecom) in Côte d'Ivoire; local product URL pending verification.",
          "msisdn_prefixes": [
            "01"
          ]
        },
        {
          "id": "ci-wave",
          "name": "Wave",
          "brand": "Wave",
          "operator": "Wave Côte d'Ivoire",
          "country": "CI",
          "country_name": "Côte d'Ivoire",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://www.wave.com",
          "api_documentation_url": "https://docs.wave.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://docs.wave.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "ci-wizall",
          "name": "Wizall Money",
          "brand": "Wizall",
          "operator": "Wizall Money Côte d'Ivoire",
          "country": "CI",
          "country_name": "Côte d'Ivoire",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://wizall.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://wizall.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "ci-zeepay",
          "name": "Zeepay",
          "brand": "Zeepay",
          "operator": "Zeepay Côte d'Ivoire",
          "country": "CI",
          "country_name": "Côte d'Ivoire",
          "category": "payment_service",
          "currency": "XOF",
          "website": "https://www.myzeepay.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.myzeepay.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "CM": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "CM",
      "country_name": "Cameroon",
      "currencies": [
        "XAF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "cm-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN Cameroon",
          "country": "CM",
          "country_name": "Cameroon",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://www.mtn.cm",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "650",
            "651",
            "652",
            "653",
            "654",
            "67"
          ]
        },
        {
          "id": "cm-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Cameroun",
          "country": "CM",
          "country_name": "Cameroon",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://www.orange.cm",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "655",
            "656",
            "657",
            "658",
            "659",
            "69"
          ]
        },
        {
          "id": "cm-wave",
          "name": "Wave",
          "brand": "Wave",
          "operator": "Commercial Bank Cameroun / Wave Transfer S.A.",
          "country": "CM",
          "country_name": "Cameroon",
          "category": "digital_wallet",
          "currency": "XAF",
          "website": "https://www.wave.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.wave.com",
            "source_type": "payment_directory",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          },
          "notes": "COBAC authorized Commercial Bank Cameroun (CBC) in partnership with Wave Transfer S.A. in June 2025; public Wave Business API documentation does not yet list a live CM API corridor."
        }
      ]
    },
    "CV": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "CV",
      "country_name": "Cabo Verde",
      "currencies": [
        "CVE"
      ],
      "mobile_money_available": false,
      "research_status": "requires_further_research",
      "last_verified_at": "2026-12-02",
      "notes": "Digital payments in Cabo Verde are primarily bank-led and routed via SISP. No standalone telecom mobile-money operator has been verified.",
      "providers": []
    },
    "DJ": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "DJ",
      "country_name": "Djibouti",
      "currencies": [
        "DJF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "dj-d-money",
          "name": "D-Money",
          "brand": "Djibouti Telecom",
          "operator": "Djibouti Telecom",
          "country": "DJ",
          "country_name": "Djibouti",
          "category": "mobile_money",
          "currency": "DJF",
          "website": "https://www.d-money.dj",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.d-money.dj",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "dj-waafi",
          "name": "Waafi",
          "brand": "Waafi",
          "operator": "Salaam African Bank / Waafi",
          "country": "DJ",
          "country_name": "Djibouti",
          "category": "digital_wallet",
          "currency": "DJF",
          "website": "https://waafi.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://waafi.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "DZ": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "DZ",
      "country_name": "Algeria",
      "currencies": [
        "DZD"
      ],
      "mobile_money_available": true,
      "research_status": "partial",
      "last_verified_at": "2026-12-02",
      "notes": "Algeria operates a predominantly bank-led and postal electronic payment ecosystem (GIE Monétique and Algérie Poste). Telecom-led mobile money remains limited.",
      "providers": [
        {
          "id": "dz-baridimob",
          "name": "BaridiMob",
          "brand": "Algérie Poste",
          "operator": "Algérie Poste",
          "country": "DZ",
          "country_name": "Algeria",
          "category": "bank_wallet",
          "currency": "DZD",
          "website": "https://www.poste.dz",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.poste.dz",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "State postal mobile banking and digital wallet service."
        }
      ]
    },
    "EG": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "EG",
      "country_name": "Egypt",
      "currencies": [
        "EGP"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "eg-vodafone-cash",
          "name": "Vodafone Cash",
          "brand": "Vodafone",
          "operator": "Vodafone Egypt",
          "country": "EG",
          "country_name": "Egypt",
          "category": "mobile_money",
          "currency": "EGP",
          "website": "https://web.vodafone.com.eg",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://web.vodafone.com.eg",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          },
          "msisdn_prefixes": [
            "10"
          ]
        },
        {
          "id": "eg-orange-cash",
          "name": "Orange Cash",
          "brand": "Orange",
          "operator": "Orange Egypt",
          "country": "EG",
          "country_name": "Egypt",
          "category": "mobile_money",
          "currency": "EGP",
          "website": "https://www.orange.eg",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.orange.eg",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Accessible via Orange Egypt and the Max it app.",
          "msisdn_prefixes": [
            "12"
          ]
        },
        {
          "id": "eg-eand-money",
          "name": "e& money",
          "brand": "e&",
          "operator": "e& Egypt",
          "country": "EG",
          "country_name": "Egypt",
          "category": "mobile_money",
          "currency": "EGP",
          "website": null,
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": null,
            "confidence": "medium"
          },
          "notes": "Formerly Etisalat Cash; operated by e& Egypt.",
          "msisdn_prefixes": [
            "11"
          ]
        }
      ]
    },
    "ER": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "ER",
      "country_name": "Eritrea",
      "currencies": [
        "ERN"
      ],
      "mobile_money_available": false,
      "research_status": "requires_further_research",
      "last_verified_at": "2026-12-02",
      "notes": "Strictly state-controlled financial and telecommunications sector (EriTel). No open commercial mobile-money operator has been verified.",
      "providers": []
    },
    "ET": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "ET",
      "country_name": "Ethiopia",
      "currencies": [
        "ETB"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "et-telebirr",
          "name": "Telebirr",
          "brand": "Telebirr",
          "operator": "Ethio telecom",
          "country": "ET",
          "country_name": "Ethiopia",
          "category": "mobile_money",
          "currency": "ETB",
          "website": "https://www.ethiotelecom.et",
          "api_documentation_url": "https://developer.ethiotelecom.et",
          "integration_status": "api_available",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.ethiotelecom.et",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "9"
          ]
        },
        {
          "id": "et-mpesa",
          "name": "M-Pesa Ethiopia",
          "brand": "M-Pesa",
          "operator": "Safaricom Telecommunications Ethiopia",
          "country": "ET",
          "country_name": "Ethiopia",
          "category": "mobile_money",
          "currency": "ETB",
          "website": "https://www.safaricom.et",
          "api_documentation_url": "https://developer.safaricom.et",
          "integration_status": "api_available",
          "supported_operations": [
            "collect",
            "disburse",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developer.safaricom.et",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "7"
          ]
        }
      ]
    },
    "GA": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "GA",
      "country_name": "Gabon",
      "currencies": [
        "XAF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ga-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Gabon",
          "country": "GA",
          "country_name": "Gabon",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://www.airtel.ga",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "74",
            "76",
            "77"
          ]
        },
        {
          "id": "ga-moov-money",
          "name": "Moov Money",
          "brand": "Moov",
          "operator": "Moov Africa Gabon Telecom",
          "country": "GA",
          "country_name": "Gabon",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://moovmoney.ga",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://moovmoney.ga",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "60",
            "62",
            "65",
            "66"
          ]
        }
      ]
    },
    "GH": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "GH",
      "country_name": "Ghana",
      "currencies": [
        "GHS"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "gh-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MobileMoney Limited (MTN Ghana)",
          "country": "GH",
          "country_name": "Ghana",
          "category": "mobile_money",
          "currency": "GHS",
          "website": "https://mtn.com.gh",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "24",
            "25",
            "53",
            "54",
            "55",
            "59"
          ],
          "ussd_code": "*170#"
        },
        {
          "id": "gh-telecel-cash",
          "name": "Telecel Cash",
          "brand": "Telecel",
          "operator": "Telecel Ghana",
          "country": "GH",
          "country_name": "Ghana",
          "category": "mobile_money",
          "currency": "GHS",
          "website": "https://telecel.com.gh",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://telecel.com.gh",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Formerly Vodafone Cash Ghana.",
          "msisdn_prefixes": [
            "20",
            "50"
          ],
          "ussd_code": "*110#"
        },
        {
          "id": "gh-at-money",
          "name": "AT Money",
          "brand": "AT",
          "operator": "AT Ghana",
          "country": "GH",
          "country_name": "Ghana",
          "category": "mobile_money",
          "currency": "GHS",
          "website": "https://www.at.com.gh",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.at.com.gh",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Formerly AirtelTigo Money.",
          "msisdn_prefixes": [
            "26",
            "27",
            "56",
            "57"
          ],
          "ussd_code": "*110#"
        },
        {
          "id": "gh-zeepay",
          "name": "Zeepay",
          "brand": "Zeepay",
          "operator": "Zeepay Ghana Limited",
          "country": "GH",
          "country_name": "Ghana",
          "category": "payment_service",
          "currency": "GHS",
          "website": "https://www.myzeepay.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.myzeepay.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Bank of Ghana licensed Dedicated Electronic Money Issuer (DEMI)."
        }
      ]
    },
    "GM": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "GM",
      "country_name": "The Gambia",
      "currencies": [
        "GMD"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "gm-afrimoney",
          "name": "Afrimoney",
          "brand": "Africell",
          "operator": "Africell Gambia",
          "country": "GM",
          "country_name": "The Gambia",
          "category": "mobile_money",
          "currency": "GMD",
          "website": "https://www.africell.com/afrimoney",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.africell.com/afrimoney",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "2",
            "7"
          ]
        },
        {
          "id": "gm-qmoney",
          "name": "QMoney",
          "brand": "QCell",
          "operator": "QCell Gambia",
          "country": "GM",
          "country_name": "The Gambia",
          "category": "mobile_money",
          "currency": "GMD",
          "website": "https://qmoney.gm",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://qmoney.gm",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "3",
            "5"
          ]
        },
        {
          "id": "gm-wave",
          "name": "Wave",
          "brand": "Wave",
          "operator": "Wave Gambia",
          "country": "GM",
          "country_name": "The Gambia",
          "category": "digital_wallet",
          "currency": "GMD",
          "website": "https://www.wave.com",
          "api_documentation_url": "https://docs.wave.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://docs.wave.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "GN": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "GN",
      "country_name": "Guinea",
      "currencies": [
        "GNF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "gn-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Guinée",
          "country": "GN",
          "country_name": "Guinea",
          "category": "mobile_money",
          "currency": "GNF",
          "website": "https://www.orange-guinee.com",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "62",
            "64",
            "65"
          ]
        },
        {
          "id": "gn-mtn-momo",
          "name": "MTN Mobile Money",
          "brand": "MTN",
          "operator": "MTN Guinea",
          "country": "GN",
          "country_name": "Guinea",
          "category": "mobile_money",
          "currency": "GNF",
          "website": "https://www.mtn.com.gn",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "66",
            "67"
          ]
        }
      ]
    },
    "GQ": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "GQ",
      "country_name": "Equatorial Guinea",
      "currencies": [
        "XAF"
      ],
      "mobile_money_available": false,
      "research_status": "requires_further_research",
      "last_verified_at": "2026-12-02",
      "notes": "Operates under BEAC bank-led mobile money regulations. No independently verified public mobile-money product website or API documentation has been confirmed.",
      "providers": []
    },
    "GW": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "GW",
      "country_name": "Guinea-Bissau",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "gw-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Bissau",
          "country": "GW",
          "country_name": "Guinea-Bissau",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.orange-bissau.com",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "gw-mtn-momo",
          "name": "MTN Mobile Money",
          "brand": "MTN",
          "operator": "MTN Guinea-Bissau",
          "country": "GW",
          "country_name": "Guinea-Bissau",
          "category": "mobile_money",
          "currency": "XOF",
          "website": null,
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "KE": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "KE",
      "country_name": "Kenya",
      "currencies": [
        "KES"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ke-mpesa",
          "name": "M-Pesa",
          "brand": "M-Pesa",
          "operator": "Safaricom PLC",
          "country": "KE",
          "country_name": "Kenya",
          "category": "mobile_money",
          "currency": "KES",
          "website": "https://www.safaricom.co.ke",
          "api_documentation_url": "https://developer.safaricom.co.ke",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developer.safaricom.co.ke",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "70",
            "71",
            "72",
            "740",
            "741",
            "742",
            "743",
            "745",
            "746",
            "748",
            "757",
            "758",
            "759",
            "768",
            "769",
            "79",
            "110",
            "111",
            "112",
            "113",
            "114",
            "115"
          ],
          "ussd_code": "*334#"
        },
        {
          "id": "ke-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Networks Kenya",
          "country": "KE",
          "country_name": "Kenya",
          "category": "mobile_money",
          "currency": "KES",
          "website": "https://www.airtelkenya.com",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "73",
            "750",
            "751",
            "752",
            "753",
            "754",
            "755",
            "756",
            "762",
            "78",
            "100",
            "101",
            "102"
          ],
          "ussd_code": "*334#"
        }
      ]
    },
    "KM": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "KM",
      "country_name": "Comoros",
      "currencies": [
        "KMF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "km-mvola",
          "name": "MVola",
          "brand": "MVola",
          "operator": "Telma Comores (AXIAN Telecom)",
          "country": "KM",
          "country_name": "Comoros",
          "category": "mobile_money",
          "currency": "KMF",
          "website": "https://www.axian-telecom.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.axian-telecom.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "MVola mobile money service operating in Comoros."
        },
        {
          "id": "km-holo",
          "name": "Holo",
          "brand": "Holo",
          "operator": "Banque de Développement des Comores (BDC)",
          "country": "KM",
          "country_name": "Comoros",
          "category": "bank_wallet",
          "currency": "KMF",
          "website": "https://holobdc.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://holobdc.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Bank-led mobile wallet operated by BDC."
        }
      ]
    },
    "LR": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "LR",
      "country_name": "Liberia",
      "currencies": [
        "LRD",
        "USD"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "lr-mtn-momo",
          "name": "MTN Mobile Money",
          "brand": "MTN",
          "operator": "Lonestar Cell MTN",
          "country": "LR",
          "country_name": "Liberia",
          "category": "mobile_money",
          "currency": "LRD",
          "supported_currencies": [
            "LRD",
            "USD"
          ],
          "website": "https://www.lonestarcell.com",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "555",
            "880",
            "881",
            "886",
            "887",
            "888"
          ]
        },
        {
          "id": "lr-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Liberia",
          "country": "LR",
          "country_name": "Liberia",
          "category": "mobile_money",
          "currency": "LRD",
          "supported_currencies": [
            "LRD",
            "USD"
          ],
          "website": "https://www.orange.com.lr",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "770",
            "772",
            "775",
            "776",
            "777",
            "778",
            "779"
          ]
        }
      ]
    },
    "LS": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "LS",
      "country_name": "Lesotho",
      "currencies": [
        "LSL",
        "ZAR"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ls-mpesa",
          "name": "M-Pesa",
          "brand": "M-Pesa",
          "operator": "Vodacom Lesotho",
          "country": "LS",
          "country_name": "Lesotho",
          "category": "mobile_money",
          "currency": "LSL",
          "website": "https://www.vodacom.co.ls",
          "api_documentation_url": "https://openapiportal.m-pesa.com",
          "integration_status": "api_available",
          "supported_operations": [
            "collect",
            "disburse",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://openapiportal.m-pesa.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "57",
            "58",
            "59",
            "63"
          ]
        },
        {
          "id": "ls-ecocash",
          "name": "EcoCash",
          "brand": "EcoCash",
          "operator": "Econet Telecom Lesotho",
          "country": "LS",
          "country_name": "Lesotho",
          "category": "mobile_money",
          "currency": "LSL",
          "website": "https://etl.co.ls",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://etl.co.ls",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "50",
            "62"
          ]
        },
        {
          "id": "ls-mywallet",
          "name": "MyWallet",
          "brand": "Smartel Money",
          "operator": "Smartel Money",
          "country": "LS",
          "country_name": "Lesotho",
          "category": "digital_wallet",
          "currency": "LSL",
          "website": "https://smartelmoney.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://smartelmoney.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Central Bank of Lesotho licensed digital wallet operated by Smartel Money."
        }
      ]
    },
    "LY": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "LY",
      "country_name": "Libya",
      "currencies": [
        "LYD"
      ],
      "mobile_money_available": true,
      "research_status": "partial",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ly-sadad",
          "name": "Sadad",
          "brand": "Almadar",
          "operator": "Almadar Aljadeed",
          "country": "LY",
          "country_name": "Libya",
          "category": "mobile_money",
          "currency": "LYD",
          "website": "https://sadad.almadar.ly",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://sadad.almadar.ly",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Telecom-operated electronic mobile payment service under Central Bank of Libya oversight."
        }
      ]
    },
    "MA": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "MA",
      "country_name": "Morocco",
      "currencies": [
        "MAD"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ma-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Maroc (Orange Money Maroc)",
          "country": "MA",
          "country_name": "Morocco",
          "category": "mobile_money",
          "currency": "MAD",
          "website": "https://www.orange.ma",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.orange.ma",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          }
        },
        {
          "id": "ma-al-barid-bank",
          "name": "Barid Bank Mobile",
          "brand": "Al Barid Bank",
          "operator": "Al Barid Bank",
          "country": "MA",
          "country_name": "Morocco",
          "category": "bank_wallet",
          "currency": "MAD",
          "website": "https://www.albaridbank.ma",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.albaridbank.ma",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Bank-led mobile banking and wallet service."
        },
        {
          "id": "ma-inwi-money",
          "name": "Inwi Money",
          "brand": "Inwi",
          "operator": "Inwi (Wana Corporate)",
          "country": "MA",
          "country_name": "Morocco",
          "category": "mobile_money",
          "currency": "MAD",
          "website": "https://www.inwi.ma",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.inwi.ma",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          }
        }
      ]
    },
    "MG": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "MG",
      "country_name": "Madagascar",
      "currencies": [
        "MGA"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "mg-mvola",
          "name": "MVola",
          "brand": "MVola",
          "operator": "MVola S.A. (AXIAN Group)",
          "country": "MG",
          "country_name": "Madagascar",
          "category": "mobile_money",
          "currency": "MGA",
          "website": "https://www.mvola.mg",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.mvola.mg",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "34",
            "38"
          ]
        },
        {
          "id": "mg-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Madagascar",
          "country": "MG",
          "country_name": "Madagascar",
          "category": "mobile_money",
          "currency": "MGA",
          "website": "https://www.orange.mg",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "32",
            "37"
          ]
        },
        {
          "id": "mg-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Madagascar",
          "country": "MG",
          "country_name": "Madagascar",
          "category": "mobile_money",
          "currency": "MGA",
          "website": "https://www.airtel.mg",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "33"
          ]
        }
      ]
    },
    "ML": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "ML",
      "country_name": "Mali",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ml-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Mali",
          "country": "ML",
          "country_name": "Mali",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.orangemali.com",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "70",
            "71",
            "72",
            "73",
            "74",
            "75",
            "76",
            "77",
            "78",
            "79"
          ]
        },
        {
          "id": "ml-moov-money",
          "name": "Moov Money",
          "brand": "Moov",
          "operator": "Moov Africa Malitel",
          "country": "ML",
          "country_name": "Mali",
          "category": "mobile_money",
          "currency": "XOF",
          "website": null,
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": null,
            "confidence": "medium"
          },
          "notes": "Operated by Moov Africa Malitel.",
          "msisdn_prefixes": [
            "65",
            "66",
            "67",
            "68",
            "69"
          ]
        },
        {
          "id": "ml-wizall",
          "name": "Wizall Money",
          "brand": "Wizall",
          "operator": "Wizall Money Mali",
          "country": "ML",
          "country_name": "Mali",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://wizall.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://wizall.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "ml-wave",
          "name": "Wave",
          "brand": "Wave",
          "operator": "Wave Mali",
          "country": "ML",
          "country_name": "Mali",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://www.wave.com",
          "api_documentation_url": "https://docs.wave.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://docs.wave.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "MR": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "MR",
      "country_name": "Mauritania",
      "currencies": [
        "MRU"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "mr-bankily",
          "name": "Bankily",
          "brand": "Bankily",
          "operator": "Banque Populaire de Mauritanie (BPM)",
          "country": "MR",
          "country_name": "Mauritania",
          "category": "bank_wallet",
          "currency": "MRU",
          "website": "https://www.bankily.mr",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.bankily.mr",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "mr-masrivi",
          "name": "Masrivi",
          "brand": "Masrivi",
          "operator": "BMCI (Banque Mauritanienne pour le Commerce International)",
          "country": "MR",
          "country_name": "Mauritania",
          "category": "bank_wallet",
          "currency": "MRU",
          "website": "https://masrvi.mr",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://masrvi.mr",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "mr-moov-money",
          "name": "Moov Money",
          "brand": "Moov",
          "operator": "Moov Africa Mauritel",
          "country": "MR",
          "country_name": "Mauritania",
          "category": "mobile_money",
          "currency": "MRU",
          "website": "https://www.moov-money.mr",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.moov-money.mr",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "MU": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "MU",
      "country_name": "Mauritius",
      "currencies": [
        "MUR"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "mu-myt-money",
          "name": "my.t money",
          "brand": "my.t",
          "operator": "Mauritius Telecom",
          "country": "MU",
          "country_name": "Mauritius",
          "category": "mobile_money",
          "currency": "MUR",
          "website": "https://www.myt.mu",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.myt.mu",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "MW": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "MW",
      "country_name": "Malawi",
      "currencies": [
        "MWK"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "mw-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Malawi",
          "country": "MW",
          "country_name": "Malawi",
          "category": "mobile_money",
          "currency": "MWK",
          "website": "https://www.airtel.mw",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "98",
            "99"
          ]
        },
        {
          "id": "mw-tnm-mpamba",
          "name": "TNM Mpamba",
          "brand": "TNM",
          "operator": "Telekom Networks Malawi (TNM)",
          "country": "MW",
          "country_name": "Malawi",
          "category": "mobile_money",
          "currency": "MWK",
          "website": "https://www.tnm.co.mw",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.tnm.co.mw",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "88"
          ]
        }
      ]
    },
    "MZ": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "MZ",
      "country_name": "Mozambique",
      "currencies": [
        "MZN"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "mz-mpesa",
          "name": "M-Pesa",
          "brand": "M-Pesa",
          "operator": "Vodacom Mozambique",
          "country": "MZ",
          "country_name": "Mozambique",
          "category": "mobile_money",
          "currency": "MZN",
          "website": "https://www.vm.co.mz",
          "api_documentation_url": "https://openapiportal.m-pesa.com",
          "integration_status": "api_available",
          "supported_operations": [
            "collect",
            "disburse",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://openapiportal.m-pesa.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "84",
            "85"
          ]
        },
        {
          "id": "mz-emola",
          "name": "e-Mola",
          "brand": "Movitel",
          "operator": "Movitel Mozambique",
          "country": "MZ",
          "country_name": "Mozambique",
          "category": "mobile_money",
          "currency": "MZN",
          "website": "https://www.movitel.co.mz",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.movitel.co.mz",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "86",
            "87"
          ]
        },
        {
          "id": "mz-mkesh",
          "name": "mKesh",
          "brand": "Tmcel",
          "operator": "Carteira Móvel (Tmcel)",
          "country": "MZ",
          "country_name": "Mozambique",
          "category": "mobile_money",
          "currency": "MZN",
          "website": "https://www.tmcel.mz",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.tmcel.mz",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "82",
            "83"
          ]
        },
        {
          "id": "mz-zeepay",
          "name": "Zeepay",
          "brand": "Zeepay",
          "operator": "Zeepay Mozambique",
          "country": "MZ",
          "country_name": "Mozambique",
          "category": "payment_service",
          "currency": "MZN",
          "website": "https://www.myzeepay.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.myzeepay.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "NA": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "NA",
      "country_name": "Namibia",
      "currencies": [
        "NAD",
        "ZAR"
      ],
      "mobile_money_available": true,
      "research_status": "partial",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "na-mtc-maris",
          "name": "MTC Maris",
          "brand": "MTC",
          "operator": "MTC Namibia (Windhoek General Administrators)",
          "country": "NA",
          "country_name": "Namibia",
          "category": "mobile_money",
          "currency": "NAD",
          "website": "https://www.mtc.com.na",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.mtc.com.na",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Telecom-backed mobile money wallet operating under Bank of Namibia oversight."
        }
      ]
    },
    "NE": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "NE",
      "country_name": "Niger",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ne-zamani-cash",
          "name": "Zamani Cash",
          "brand": "Zamani",
          "operator": "Zamani Telecom Niger",
          "country": "NE",
          "country_name": "Niger",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.zamanitelecom.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.zamanitelecom.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "90",
            "91",
            "92",
            "93"
          ]
        },
        {
          "id": "ne-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Niger",
          "country": "NE",
          "country_name": "Niger",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.airtel.ne",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "80",
            "81",
            "88",
            "89",
            "98",
            "99"
          ]
        },
        {
          "id": "ne-moov-money",
          "name": "Moov Money",
          "brand": "Moov",
          "operator": "Moov Africa Niger",
          "country": "NE",
          "country_name": "Niger",
          "category": "mobile_money",
          "currency": "XOF",
          "website": null,
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": null,
            "confidence": "medium"
          },
          "notes": "Operated by Moov Africa Niger.",
          "msisdn_prefixes": [
            "94",
            "95",
            "96",
            "97"
          ]
        }
      ]
    },
    "NG": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "NG",
      "country_name": "Nigeria",
      "currencies": [
        "NGN"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ng-mtn-momo",
          "name": "MTN MoMo PSB",
          "brand": "MTN",
          "operator": "MoMo Payment Service Bank Limited (MTN Nigeria)",
          "country": "NG",
          "country_name": "Nigeria",
          "category": "mobile_money",
          "currency": "NGN",
          "website": "https://www.mtn.ng",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "CBN-licensed Payment Service Bank subsidiary of MTN Nigeria.",
          "msisdn_prefixes": [
            "703",
            "706",
            "803",
            "806",
            "810",
            "813",
            "814",
            "816",
            "903",
            "906",
            "913",
            "916"
          ],
          "ussd_code": "*671#"
        },
        {
          "id": "ng-smartcash",
          "name": "SmartCash PSB",
          "brand": "Airtel",
          "operator": "SmartCash Payment Service Bank Limited (Airtel Nigeria)",
          "country": "NG",
          "country_name": "Nigeria",
          "category": "bank_wallet",
          "currency": "NGN",
          "website": "https://smartcashpsb.ng",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://smartcashpsb.ng",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "CBN-licensed Payment Service Bank operated by Airtel Nigeria.",
          "msisdn_prefixes": [
            "701",
            "708",
            "802",
            "808",
            "812",
            "901",
            "902",
            "904",
            "907",
            "912"
          ],
          "ussd_code": "*939#"
        },
        {
          "id": "ng-palmpay",
          "name": "PalmPay",
          "brand": "PalmPay",
          "operator": "PalmPay Limited",
          "country": "NG",
          "country_name": "Nigeria",
          "category": "digital_wallet",
          "currency": "NGN",
          "website": "https://www.palmpay.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.palmpay.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "CBN-licensed Mobile Money Operator (MMO) and digital wallet."
        }
      ]
    },
    "RW": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "RW",
      "country_name": "Rwanda",
      "currencies": [
        "RWF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "rw-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "Mobile Money Rwanda Ltd (MTN Rwanda)",
          "country": "RW",
          "country_name": "Rwanda",
          "category": "mobile_money",
          "currency": "RWF",
          "website": "https://www.mtn.co.rw",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "78",
            "79"
          ]
        },
        {
          "id": "rw-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Rwanda",
          "country": "RW",
          "country_name": "Rwanda",
          "category": "mobile_money",
          "currency": "RWF",
          "website": "https://www.airtel.co.rw",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "72",
            "73"
          ]
        }
      ]
    },
    "SC": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "SC",
      "country_name": "Seychelles",
      "currencies": [
        "SCR"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "sc-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Seychelles",
          "country": "SC",
          "country_name": "Seychelles",
          "category": "mobile_money",
          "currency": "SCR",
          "website": "https://www.airtel.sc",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "SD": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "SD",
      "country_name": "Sudan",
      "currencies": [
        "SDG"
      ],
      "mobile_money_available": true,
      "research_status": "partial",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "sd-bede",
          "name": "Bede",
          "brand": "Zain",
          "operator": "Zain Sudan",
          "country": "SD",
          "country_name": "Sudan",
          "category": "mobile_money",
          "currency": "SDG",
          "website": "https://bede.sd",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://bede.sd",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "sd-mtn-momo",
          "name": "MTN Mobile Money Sudan",
          "brand": "MTN",
          "operator": "MTN Sudan",
          "country": "SD",
          "country_name": "Sudan",
          "category": "mobile_money",
          "currency": "SDG",
          "website": null,
          "api_documentation_url": null,
          "integration_status": "inactive",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": "2026-12-02",
            "confidence": "medium"
          },
          "notes": "Marked inactive due to severe telecom and mobile-money operational disruption amid ongoing conflict in Sudan since 2023."
        }
      ]
    },
    "SL": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "SL",
      "country_name": "Sierra Leone",
      "currencies": [
        "SLE"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "sl-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Sierra Leone",
          "country": "SL",
          "country_name": "Sierra Leone",
          "category": "mobile_money",
          "currency": "SLE",
          "website": "https://www.orange.sl",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "72",
            "73",
            "74",
            "75",
            "76",
            "78",
            "79"
          ]
        },
        {
          "id": "sl-afrimoney",
          "name": "Afrimoney",
          "brand": "Africell",
          "operator": "Africell Sierra Leone",
          "country": "SL",
          "country_name": "Sierra Leone",
          "category": "mobile_money",
          "currency": "SLE",
          "website": "https://www.africell.com/afrimoney",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.africell.com/afrimoney",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "30",
            "77",
            "88",
            "90",
            "99"
          ]
        },
        {
          "id": "sl-zeepay",
          "name": "Zeepay",
          "brand": "Zeepay",
          "operator": "Zeepay Sierra Leone",
          "country": "SL",
          "country_name": "Sierra Leone",
          "category": "payment_service",
          "currency": "SLE",
          "website": "https://www.myzeepay.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.myzeepay.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "SN": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "SN",
      "country_name": "Senegal",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "sn-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Sonatel",
          "country": "SN",
          "country_name": "Senegal",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.orange.sn",
          "api_documentation_url": "https://developer.orange.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://developer.orange.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "77",
            "78"
          ]
        },
        {
          "id": "sn-wave",
          "name": "Wave",
          "brand": "Wave",
          "operator": "Wave Senegal",
          "country": "SN",
          "country_name": "Senegal",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://www.wave.com",
          "api_documentation_url": "https://docs.wave.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://docs.wave.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "sn-mixx-by-yas",
          "name": "Mixx by Yas",
          "brand": "Yas",
          "operator": "Yas Senegal (AXIAN Telecom)",
          "country": "SN",
          "country_name": "Senegal",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.axian-telecom.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.axian-telecom.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Formerly Free Money Senegal; unified under the Mixx by Yas brand.",
          "msisdn_prefixes": [
            "76"
          ]
        },
        {
          "id": "sn-wizall",
          "name": "Wizall Money",
          "brand": "Wizall",
          "operator": "Wizall Money Senegal",
          "country": "SN",
          "country_name": "Senegal",
          "category": "digital_wallet",
          "currency": "XOF",
          "website": "https://wizall.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://wizall.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "SO": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "SO",
      "country_name": "Somalia",
      "currencies": [
        "SOS",
        "USD"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "so-evc-plus",
          "name": "EVC Plus",
          "brand": "Hormuud",
          "operator": "Hormuud Telecom",
          "country": "SO",
          "country_name": "Somalia",
          "category": "mobile_money",
          "currency": "USD",
          "supported_currencies": [
            "USD",
            "SOS"
          ],
          "website": "https://www.hormuud.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.hormuud.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Primarily USSD-based mobile money service widely denominated in USD."
        },
        {
          "id": "so-zaad",
          "name": "ZAAD",
          "brand": "Telesom",
          "operator": "Telesom",
          "country": "SO",
          "country_name": "Somalia",
          "category": "mobile_money",
          "currency": "USD",
          "supported_currencies": [
            "USD",
            "SOS"
          ],
          "website": "https://www.telesom.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.telesom.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "so-sahal",
          "name": "Sahal",
          "brand": "Golis",
          "operator": "Golis Telecom Somalia",
          "country": "SO",
          "country_name": "Somalia",
          "category": "mobile_money",
          "currency": "USD",
          "supported_currencies": [
            "USD",
            "SOS"
          ],
          "website": null,
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": null,
            "confidence": "medium"
          },
          "notes": "Mobile money service operated by Golis Telecom in Puntland/Somalia."
        }
      ]
    },
    "SS": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "SS",
      "country_name": "South Sudan",
      "currencies": [
        "SSP"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ss-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN South Sudan",
          "country": "SS",
          "country_name": "South Sudan",
          "category": "mobile_money",
          "currency": "SSP",
          "website": "https://www.mtn.ss",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "ss-mgurush",
          "name": "m-Gurush",
          "brand": "m-Gurush",
          "operator": "Trinity Technologies / Zain South Sudan",
          "country": "SS",
          "country_name": "South Sudan",
          "category": "mobile_money",
          "currency": "SSP",
          "website": "https://mgurush.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://mgurush.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "ST": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "ST",
      "country_name": "São Tomé and Príncipe",
      "currencies": [
        "STN"
      ],
      "mobile_money_available": false,
      "research_status": "requires_further_research",
      "last_verified_at": "2026-12-02",
      "notes": "Nascent digital finance ecosystem dominated by commercial banks. No standalone mainstream mobile-money operator has been verified.",
      "providers": []
    },
    "SZ": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "SZ",
      "country_name": "Eswatini",
      "currencies": [
        "SZL",
        "ZAR"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "sz-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN Eswatini",
          "country": "SZ",
          "country_name": "Eswatini",
          "category": "mobile_money",
          "currency": "SZL",
          "website": "https://www.mtn.co.sz",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "76",
            "78"
          ]
        }
      ]
    },
    "TD": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "TD",
      "country_name": "Chad",
      "currencies": [
        "XAF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "td-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Chad",
          "country": "TD",
          "country_name": "Chad",
          "category": "mobile_money",
          "currency": "XAF",
          "website": "https://www.airtel.td",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "td-konoom",
          "name": "Konoom",
          "brand": "Konoom",
          "operator": "Konoom S.A.",
          "country": "TD",
          "country_name": "Chad",
          "category": "digital_wallet",
          "currency": "XAF",
          "website": "https://konoom.td",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://konoom.td",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Active Chadian digital payment and e-wallet service; signed a 2026 digital public-payment framework agreement with Chad's Ministry of Finances."
        }
      ]
    },
    "TG": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "TG",
      "country_name": "Togo",
      "currencies": [
        "XOF"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "tg-mixx-by-yas",
          "name": "Mixx by Yas",
          "brand": "Yas",
          "operator": "Yas Togo (AXIAN Telecom)",
          "country": "TG",
          "country_name": "Togo",
          "category": "mobile_money",
          "currency": "XOF",
          "website": "https://www.axian-telecom.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.axian-telecom.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Formerly TMoney by Togocom; unified under the Mixx by Yas brand.",
          "msisdn_prefixes": [
            "70",
            "71",
            "72",
            "73",
            "90",
            "91",
            "92",
            "93"
          ]
        },
        {
          "id": "tg-flooz",
          "name": "Flooz",
          "brand": "Moov",
          "operator": "Moov Africa Togo",
          "country": "TG",
          "country_name": "Togo",
          "category": "mobile_money",
          "currency": "XOF",
          "website": null,
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": null,
            "source_type": null,
            "last_verified_at": null,
            "confidence": "medium"
          },
          "notes": "Mobile money service operated by Moov Africa Togo; dedicated product URL pending verification.",
          "msisdn_prefixes": [
            "78",
            "79",
            "96",
            "97",
            "98",
            "99"
          ]
        }
      ]
    },
    "TN": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "TN",
      "country_name": "Tunisia",
      "currencies": [
        "TND"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "tn-d17",
          "name": "D17",
          "brand": "La Poste Tunisienne",
          "operator": "La Poste Tunisienne",
          "country": "TN",
          "country_name": "Tunisia",
          "category": "bank_wallet",
          "currency": "TND",
          "website": "https://www.poste.tn",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.poste.tn",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Postal digital wallet and mobile payment platform."
        },
        {
          "id": "tn-edinar",
          "name": "e-Dinar",
          "brand": "La Poste Tunisienne",
          "operator": "La Poste Tunisienne",
          "country": "TN",
          "country_name": "Tunisia",
          "category": "bank_wallet",
          "currency": "TND",
          "website": "https://www.poste.tn",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.poste.tn",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Electronic payment card and digital wallet system operated by La Poste Tunisienne."
        },
        {
          "id": "tn-orange-money",
          "name": "Orange Money",
          "brand": "Orange",
          "operator": "Orange Tunisie",
          "country": "TN",
          "country_name": "Tunisia",
          "category": "mobile_money",
          "currency": "TND",
          "website": "https://www.orange.tn",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.orange.tn",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "high"
          },
          "msisdn_prefixes": [
            "50",
            "51",
            "52",
            "53",
            "54",
            "55",
            "56",
            "57",
            "58"
          ]
        }
      ]
    },
    "TZ": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "TZ",
      "country_name": "Tanzania",
      "currencies": [
        "TZS"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "tz-mpesa",
          "name": "M-Pesa",
          "brand": "M-Pesa",
          "operator": "Vodacom Tanzania PLC",
          "country": "TZ",
          "country_name": "Tanzania",
          "category": "mobile_money",
          "currency": "TZS",
          "website": "https://vodacom.co.tz",
          "api_documentation_url": "https://openapiportal.m-pesa.com",
          "integration_status": "api_available",
          "supported_operations": [
            "collect",
            "disburse",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": null,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://openapiportal.m-pesa.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "74",
            "75",
            "76"
          ],
          "ussd_code": "*150*00#"
        },
        {
          "id": "tz-mixx-by-yas",
          "name": "Mixx by Yas",
          "brand": "Yas",
          "operator": "Yas Tanzania (AXIAN Telecom)",
          "country": "TZ",
          "country_name": "Tanzania",
          "category": "mobile_money",
          "currency": "TZS",
          "website": "https://mixx.co.tz",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://mixx.co.tz",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Formerly Tigo Pesa; unified under the Mixx by Yas brand.",
          "msisdn_prefixes": [
            "65",
            "67",
            "77"
          ],
          "ussd_code": "*150*01#"
        },
        {
          "id": "tz-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Tanzania",
          "country": "TZ",
          "country_name": "Tanzania",
          "category": "mobile_money",
          "currency": "TZS",
          "website": "https://www.airtel.co.tz",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "68",
            "69",
            "78"
          ],
          "ussd_code": "*150*60#"
        },
        {
          "id": "tz-halopesa",
          "name": "HaloPesa",
          "brand": "Halotel",
          "operator": "Viettel Tanzania (Halotel)",
          "country": "TZ",
          "country_name": "Tanzania",
          "category": "mobile_money",
          "currency": "TZS",
          "website": "https://www.halopesa.co.tz",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.halopesa.co.tz",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        },
        {
          "id": "tz-tpesa",
          "name": "T-Pesa",
          "brand": "TTCL",
          "operator": "Tanzania Telecommunications Corporation (TTCL)",
          "country": "TZ",
          "country_name": "Tanzania",
          "category": "mobile_money",
          "currency": "TZS",
          "website": "https://www.ttcl.co.tz",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.ttcl.co.tz",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "State-owned mobile money service, also accessed via the TTCL Pesa app."
        }
      ]
    },
    "UG": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "UG",
      "country_name": "Uganda",
      "currencies": [
        "UGX"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "ug-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN Mobile Money Uganda Limited",
          "country": "UG",
          "country_name": "Uganda",
          "category": "mobile_money",
          "currency": "UGX",
          "website": "https://www.mtn.co.ug",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "76",
            "77",
            "78",
            "79"
          ],
          "ussd_code": "*165#"
        },
        {
          "id": "ug-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Mobile Commerce Uganda Limited",
          "country": "UG",
          "country_name": "Uganda",
          "category": "mobile_money",
          "currency": "UGX",
          "website": "https://www.airtel.co.ug",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "70",
            "74",
            "75"
          ],
          "ussd_code": "*185#"
        },
        {
          "id": "ug-wave",
          "name": "Wave",
          "brand": "Wave",
          "operator": "Wave Uganda",
          "country": "UG",
          "country_name": "Uganda",
          "category": "digital_wallet",
          "currency": "UGX",
          "website": "https://www.wave.com",
          "api_documentation_url": "https://docs.wave.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://docs.wave.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "ZA": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "ZA",
      "country_name": "South Africa",
      "currencies": [
        "ZAR"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "za-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN South Africa",
          "country": "ZA",
          "country_name": "South Africa",
          "category": "mobile_money",
          "currency": "ZAR",
          "website": "https://www.mtn.co.za",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "73",
            "78",
            "83"
          ]
        }
      ]
    },
    "ZM": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "ZM",
      "country_name": "Zambia",
      "currencies": [
        "ZMW"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "zm-mtn-momo",
          "name": "MTN MoMo",
          "brand": "MTN",
          "operator": "MTN Mobile Money Zambia",
          "country": "ZM",
          "country_name": "Zambia",
          "category": "mobile_money",
          "currency": "ZMW",
          "website": "https://www.mtn.zm",
          "api_documentation_url": "https://momodeveloper.mtn.com",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": null
          },
          "verification": {
            "source_url": "https://momodeveloper.mtn.com",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "96",
            "76",
            "56"
          ]
        },
        {
          "id": "zm-airtel-money",
          "name": "Airtel Money",
          "brand": "Airtel",
          "operator": "Airtel Mobile Commerce Zambia",
          "country": "ZM",
          "country_name": "Zambia",
          "category": "mobile_money",
          "currency": "ZMW",
          "website": "https://www.airtel.co.zm",
          "api_documentation_url": "https://developers.airtel.africa",
          "integration_status": "connector_built",
          "supported_operations": [
            "collect",
            "disburse",
            "balance_inquiry",
            "transaction_status",
            "refund"
          ],
          "capabilities": {
            "collect": true,
            "disburse": true,
            "balance_inquiry": true,
            "transaction_status": true,
            "refund": true
          },
          "verification": {
            "source_url": "https://developers.airtel.africa",
            "source_type": "official_api_docs",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "97",
            "77",
            "57"
          ]
        },
        {
          "id": "zm-zamtel-money",
          "name": "Zamtel Money",
          "brand": "Zamtel",
          "operator": "Zambia Telecommunications Company (Zamtel)",
          "country": "ZM",
          "country_name": "Zambia",
          "category": "mobile_money",
          "currency": "ZMW",
          "website": "https://www.zamtel.zm",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.zamtel.zm",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "msisdn_prefixes": [
            "95",
            "75"
          ]
        },
        {
          "id": "zm-zeepay",
          "name": "Zeepay",
          "brand": "Zeepay",
          "operator": "Zeepay Zambia",
          "country": "ZM",
          "country_name": "Zambia",
          "category": "payment_service",
          "currency": "ZMW",
          "website": "https://www.myzeepay.com",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://www.myzeepay.com",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          }
        }
      ]
    },
    "ZW": {
      "$schema": "../../schema/mobile-money.schema.json",
      "country": "ZW",
      "country_name": "Zimbabwe",
      "currencies": [
        "ZWG",
        "USD"
      ],
      "mobile_money_available": true,
      "research_status": "verified",
      "last_verified_at": "2026-12-02",
      "providers": [
        {
          "id": "zw-ecocash",
          "name": "EcoCash",
          "brand": "EcoCash",
          "operator": "EcoCash Holdings Zimbabwe",
          "country": "ZW",
          "country_name": "Zimbabwe",
          "category": "mobile_money",
          "currency": "ZWG",
          "supported_currencies": [
            "ZWG",
            "USD"
          ],
          "website": "https://ecocash.co.zw",
          "api_documentation_url": null,
          "integration_status": "directory_only",
          "supported_operations": [],
          "capabilities": {
            "collect": null,
            "disburse": null,
            "balance_inquiry": null,
            "transaction_status": null,
            "refund": null
          },
          "verification": {
            "source_url": "https://ecocash.co.zw",
            "source_type": "official_website",
            "last_verified_at": "2026-12-02",
            "confidence": "verified"
          },
          "notes": "Operates under Zimbabwe multi-currency regime supporting ZWG (ZiG) and USD.",
          "msisdn_prefixes": [
            "77",
            "78"
          ]
        }
      ]
    }
  }
};

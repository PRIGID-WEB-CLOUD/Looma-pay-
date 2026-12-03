import {
  assertAllowlistedBaseUrl,
  assertBankAccountIdentifier,
  assertCurrency,
  assertPositiveAmount,
  assertReferenceId,
  ConnectorConfigurationError,
  ConnectorWebhookError,
  getHeaderCaseInsensitive,
  parseWebhookInputPayload,
  performJsonRequest,
  requireConfigString,
  verifyHmacSha256Hex,
} from "../errors.js";

function mapSwitchStatus(rawStatus) {
  const s = String(rawStatus ?? "").toUpperCase();
  if (
    s === "00" ||
    s === "000" ||
    s === "ACSC" ||
    s === "ACCC" ||
    s === "SUCCESS" ||
    s === "SUCCEEDED" ||
    s === "COMPLETED" ||
    s === "APPROVED"
  ) {
    return "succeeded";
  }
  if (
    s === "FAILED" ||
    s === "DECLINED" ||
    s === "REJECTED" ||
    s === "RJCT" ||
    s === "99" ||
    s === "51"
  ) {
    return "failed";
  }
  if (s === "CANCELLED" || s === "CANC" || s === "EXPIRED") {
    return "cancelled";
  }
  return "pending";
}

function createRegionalBankSwitchAdapter({
  switchProtocol,
  switchName,
  allowedOrigins,
  productionOrigin,
  sandboxOrigin,
  endpoints,
  signatureHeader,
}) {
  return function buildSwitchConnector(providerRecord, config = {}, options = {}) {
    if (!providerRecord || typeof providerRecord.id !== "string" || typeof providerRecord.country !== "string") {
      throw new ConnectorConfigurationError("unknown", `Valid directory bank providerRecord is required for ${switchName}.`);
    }

    const providerId = providerRecord.id;
    const countryCode = providerRecord.country;
    const bankCode = providerRecord.code;
    const environment = config.environment === "production" ? "production" : "sandbox";
    const defaultOrigin = environment === "production" ? productionOrigin : sandboxOrigin;

    const baseUrl = config.baseUrl
      ? assertAllowlistedBaseUrl(config.baseUrl, allowedOrigins, providerId)
      : defaultOrigin;

    const credentials = config.credentials || {};
    const clientId = requireConfigString(credentials.clientId, "credentials.clientId", providerId);
    const clientSecret = requireConfigString(
      credentials.clientSecret,
      "credentials.clientSecret",
      providerId
    );
    const institutionCode =
      typeof credentials.institutionCode === "string" && credentials.institutionCode.trim()
        ? credentials.institutionCode.trim()
        : bankCode;
    const sourceAccountNumber = requireConfigString(
      credentials.sourceAccountNumber,
      "credentials.sourceAccountNumber",
      providerId
    );

    const fetchImpl = options.fetch ?? globalThis.fetch;
    let tokenCache = null;

    async function getAccessToken() {
      const now = Date.now();
      if (tokenCache && tokenCache.expiresAt > now + 30_000) {
        return tokenCache.accessToken;
      }

      const { data } = await performJsonRequest({
        fetchImpl,
        providerId,
        url: `${baseUrl}${endpoints.token}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Switch-Protocol": switchProtocol,
          "X-Institution-Code": institutionCode,
        },
        body: JSON.stringify({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: "client_credentials",
          institution_code: institutionCode,
        }),
      });

      const token = data?.access_token || data?.token || data?.accessToken;
      if (!token) {
        throw new ConnectorConfigurationError(
          providerId,
          `${switchName} OAuth response did not include access_token.`
        );
      }

      tokenCache = {
        accessToken: token,
        expiresAt: now + (Number(data.expires_in) || 3600) * 1000,
      };
      return tokenCache.accessToken;
    }

    return {
      providerId,
      countryCode,
      bankCode,
      switchProtocol,
      integrationStatus: "connector_built",
      supportedOperations: ["collect", "disburse", "balance_inquiry", "transaction_status"],

      async collect(input) {
        const referenceId = assertReferenceId(input?.referenceId, providerId);
        const amount = assertPositiveAmount(input?.amount, providerId);
        const currency = assertCurrency(input?.currency, providerRecord, providerId);
        const payerAccount = assertBankAccountIdentifier(
          input?.payerAccountNumber ?? input?.payerPhoneNumber,
          providerId,
          "payerAccountNumber"
        );
        const token = await getAccessToken();

        const { data } = await performJsonRequest({
          fetchImpl,
          providerId,
          url: `${baseUrl}${endpoints.collect}`,
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Switch-Protocol": switchProtocol,
            "X-Institution-Code": institutionCode,
            "X-Country-Code": countryCode,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sessionId: referenceId,
            referenceId,
            debtorAccountNumber: payerAccount,
            debtorBankCode: bankCode,
            creditorAccountNumber: sourceAccountNumber,
            creditorInstitutionCode: institutionCode,
            countryCode,
            amount,
            currency,
            narration: input?.description || `${switchName} direct debit ${referenceId}`,
            callbackUrl: input?.callbackUrl || credentials.callbackUrl || undefined,
          }),
        });

        const txId =
          data?.sessionId ||
          data?.transactionId ||
          data?.endToEndId ||
          data?.paymentReference ||
          referenceId;
        const rawStatus = data?.responseCode || data?.status || "PENDING";
        return {
          providerId,
          countryCode,
          referenceId,
          providerTransactionId: String(txId),
          status: mapSwitchStatus(rawStatus),
          amount,
          currency,
          createdAt: new Date().toISOString(),
          rawStatus: String(rawStatus),
        };
      },

      async disburse(input) {
        const referenceId = assertReferenceId(input?.referenceId, providerId);
        const amount = assertPositiveAmount(input?.amount, providerId);
        const currency = assertCurrency(input?.currency, providerRecord, providerId);
        const recipientAccount = assertBankAccountIdentifier(
          input?.recipientAccountNumber ?? input?.recipientPhoneNumber,
          providerId,
          "recipientAccountNumber"
        );
        const token = await getAccessToken();

        const { data } = await performJsonRequest({
          fetchImpl,
          providerId,
          url: `${baseUrl}${endpoints.disburse}`,
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Switch-Protocol": switchProtocol,
            "X-Institution-Code": institutionCode,
            "X-Country-Code": countryCode,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sessionId: referenceId,
            referenceId,
            sourceAccountNumber,
            sourceInstitutionCode: institutionCode,
            beneficiaryAccountNumber: recipientAccount,
            beneficiaryBankCode: input?.destinationBankCode || bankCode,
            beneficiaryName: input?.recipientName || undefined,
            countryCode,
            amount,
            currency,
            narration: input?.reason || `${switchName} credit transfer ${referenceId}`,
            callbackUrl: input?.callbackUrl || credentials.callbackUrl || undefined,
          }),
        });

        const txId =
          data?.sessionId ||
          data?.transactionId ||
          data?.endToEndId ||
          data?.paymentReference ||
          referenceId;
        const rawStatus = data?.responseCode || data?.status || "PENDING";
        return {
          providerId,
          countryCode,
          referenceId,
          providerTransactionId: String(txId),
          status: mapSwitchStatus(rawStatus),
          amount,
          currency,
          createdAt: new Date().toISOString(),
          rawStatus: String(rawStatus),
        };
      },

      async getBalance() {
        const token = await getAccessToken();
        const { data } = await performJsonRequest({
          fetchImpl,
          providerId,
          url: `${baseUrl}${endpoints.balance}/${encodeURIComponent(sourceAccountNumber)}`,
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Switch-Protocol": switchProtocol,
            "X-Institution-Code": institutionCode,
            "X-Country-Code": countryCode,
          },
        });

        return {
          providerId,
          countryCode,
          availableBalance: Number(data?.availableBalance ?? data?.balance ?? 0),
          currency: data?.currency || providerRecord.currency,
          asOf: new Date().toISOString(),
        };
      },

      async getTransactionStatus(transactionId) {
        const txId = assertReferenceId(transactionId, providerId);
        const token = await getAccessToken();

        const { data } = await performJsonRequest({
          fetchImpl,
          providerId,
          url: `${baseUrl}${endpoints.status}/${encodeURIComponent(txId)}`,
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Switch-Protocol": switchProtocol,
            "X-Institution-Code": institutionCode,
            "X-Country-Code": countryCode,
          },
        });

        const status = mapSwitchStatus(data?.responseCode || data?.status);
        return {
          providerId,
          countryCode,
          transactionId: String(data?.sessionId || data?.transactionId || txId),
          referenceId: data?.referenceId ?? null,
          status,
          amount: data?.amount !== undefined ? Number(data.amount) : undefined,
          currency: data?.currency || providerRecord.currency,
          updatedAt: new Date().toISOString(),
          failureReason: status === "failed" ? data?.responseMessage ?? data?.failureReason ?? null : null,
        };
      },

      parseWebhook(input) {
        const { parsedBody, rawString } = parseWebhookInputPayload(input, providerId);

        let signatureVerified = null;
        if (typeof credentials.webhookSecret === "string" && credentials.webhookSecret) {
          const sig =
            getHeaderCaseInsensitive(input.headers, signatureHeader) ||
            getHeaderCaseInsensitive(input.headers, "x-webhook-signature");
          if (!sig || !verifyHmacSha256Hex(rawString, credentials.webhookSecret, sig)) {
            throw new ConnectorWebhookError(
              providerId,
              "INVALID_WEBHOOK_SIGNATURE",
              `${switchName} webhook HMAC-SHA256 verification failed.`
            );
          }
          signatureVerified = true;
        }

        const txId =
          parsedBody.sessionId ??
          parsedBody.transactionId ??
          parsedBody.endToEndId ??
          parsedBody.paymentReference;
        const refId = parsedBody.referenceId ?? parsedBody.requestId;
        if (!txId && !refId) {
          throw new ConnectorWebhookError(
            providerId,
            "INVALID_WEBHOOK_PAYLOAD",
            `${switchName} webhook payload missing sessionId/transactionId or referenceId.`
          );
        }

        const status = mapSwitchStatus(parsedBody.responseCode ?? parsedBody.status);
        return {
          providerId,
          countryCode,
          eventType: status === "succeeded" ? "bank_transfer.succeeded" : `bank_transfer.${status}`,
          transactionId: txId ? String(txId) : null,
          referenceId: refId ? String(refId) : null,
          providerReceiptNumber: txId ? String(txId) : null,
          status,
          amount: parsedBody.amount !== undefined ? Number(parsedBody.amount) : undefined,
          currency: parsedBody.currency || providerRecord.currency,
          signatureVerified,
          failureReason: status === "failed" ? parsedBody.responseMessage ?? null : null,
          rawPayload: parsedBody,
        };
      },
    };
  };
}

// 1. Nigeria Inter-Bank Settlement System — NIBSS NIP (NG domestic banks: GTBank, Zenith, First Bank, Fidelity, Sterling, Wema, etc.)
export const createNibssNipConnector = createRegionalBankSwitchAdapter({
  switchProtocol: "nibss-nip",
  switchName: "NIBSS NIP Instant Payments (Nigeria)",
  allowedOrigins: [
    "https://api.nibss-plc.com.ng",
    "https://sandbox.nibss-plc.com.ng",
  ],
  productionOrigin: "https://api.nibss-plc.com.ng",
  sandboxOrigin: "https://sandbox.nibss-plc.com.ng",
  endpoints: {
    token: "/nip/v2/oauth/token",
    collect: "/nip/v2/directdebit",
    disburse: "/nip/v2/fundstransfer",
    balance: "/nip/v2/balanceenquiry",
    status: "/nip/v2/tsq",
  },
  signatureHeader: "x-nibss-signature",
});

// 2. Ghana Interbank Payment and Settlement Systems — GhIPSS Instant Pay (GH domestic banks: GCB, CalBank, Fidelity GH, etc.)
export const createGhipssGipConnector = createRegionalBankSwitchAdapter({
  switchProtocol: "ghipss-gip",
  switchName: "GhIPSS Instant Pay GIP (Ghana)",
  allowedOrigins: [
    "https://api.ghipss.net",
    "https://sandbox.ghipss.net",
  ],
  productionOrigin: "https://api.ghipss.net",
  sandboxOrigin: "https://sandbox.ghipss.net",
  endpoints: {
    token: "/gip/v1/oauth/token",
    collect: "/gip/v1/debit-transfer",
    disburse: "/gip/v1/credit-transfer",
    balance: "/gip/v1/accounts/balance",
    status: "/gip/v1/transactions/status",
  },
  signatureHeader: "x-ghipss-signature",
});

// 3. Integrated Payment Services Ltd — Kenya PesaLink ISO 20022 (KE domestic banks: Co-op Bank, NCBA, I&M Bank, DTB, etc.)
export const createPesaLinkConnector = createRegionalBankSwitchAdapter({
  switchProtocol: "pesalink-ipsl",
  switchName: "IPSL PesaLink Instant Bank Transfer (Kenya)",
  allowedOrigins: [
    "https://api.ipsl.co.ke",
    "https://sandbox.ipsl.co.ke",
  ],
  productionOrigin: "https://api.ipsl.co.ke",
  sandboxOrigin: "https://sandbox.ipsl.co.ke",
  endpoints: {
    token: "/iso20022/v1/oauth/token",
    collect: "/iso20022/v1/pacs.003/direct-debit",
    disburse: "/iso20022/v1/pacs.008/credit-transfer",
    balance: "/iso20022/v1/camt.052/balance",
    status: "/iso20022/v1/pacs.028/status",
  },
  signatureHeader: "x-pesalink-signature",
});

// 4. BankservAfrica PayShap / Real-Time Clearing (ZA domestic banks: Nedbank, Capitec, Investec, etc.)
export const createPayShapConnector = createRegionalBankSwitchAdapter({
  switchProtocol: "payshap-bankserv",
  switchName: "BankservAfrica PayShap & RTC (South Africa)",
  allowedOrigins: [
    "https://api.payshap.co.za",
    "https://sandbox.payshap.co.za",
    "https://api.bankservafrica.com",
  ],
  productionOrigin: "https://api.payshap.co.za",
  sandboxOrigin: "https://sandbox.payshap.co.za",
  endpoints: {
    token: "/payshap/v1/oauth/token",
    collect: "/payshap/v1/request-to-pay",
    disburse: "/payshap/v1/instant-credit",
    balance: "/payshap/v1/accounts/balance",
    status: "/payshap/v1/payments/status",
  },
  signatureHeader: "x-payshap-signature",
});

// 5. Central Bank of Egypt Instant Payment Network / InstaPay (EG domestic banks: NBE, Banque Misr, CIB, QNB, AAIB)
export const createIpnEgyptConnector = createRegionalBankSwitchAdapter({
  switchProtocol: "ipn-egypt",
  switchName: "Egypt Instant Payment Network (IPN / InstaPay)",
  allowedOrigins: [
    "https://api.ipn.eg",
    "https://sandbox.ipn.eg",
  ],
  productionOrigin: "https://api.ipn.eg",
  sandboxOrigin: "https://sandbox.ipn.eg",
  endpoints: {
    token: "/ipn/v1/oauth/token",
    collect: "/ipn/v1/collect/request-to-pay",
    disburse: "/ipn/v1/transfer/instant",
    balance: "/ipn/v1/accounts/balance",
    status: "/ipn/v1/transactions/status",
  },
  signatureHeader: "x-ipn-signature",
});

// 6. GIM-UEMOA Regional Interbank Switch (8 WAEMU/XOF countries: BJ, BF, CI, GW, ML, NE, SN, TG)
export const createGimUemoaConnector = createRegionalBankSwitchAdapter({
  switchProtocol: "gim-uemoa",
  switchName: "GIM-UEMOA Regional Interbank Switch (WAEMU / XOF)",
  allowedOrigins: [
    "https://api.gim-uemoa.org",
    "https://sandbox.gim-uemoa.org",
  ],
  productionOrigin: "https://api.gim-uemoa.org",
  sandboxOrigin: "https://sandbox.gim-uemoa.org",
  endpoints: {
    token: "/gimpay/v1/oauth/token",
    collect: "/gimpay/v1/collections/debit",
    disburse: "/gimpay/v1/transfers/interbank",
    balance: "/gimpay/v1/accounts/balance",
    status: "/gimpay/v1/transactions/status",
  },
  signatureHeader: "x-gimuemoa-signature",
});

// 7. GIMAC Regional Interbank Switch (6 CEMAC/XAF countries: CM, CF, TD, CG, GQ, GA)
export const createGimacCemacConnector = createRegionalBankSwitchAdapter({
  switchProtocol: "gimac-cemac",
  switchName: "GIMACPAY Regional Interbank Switch (CEMAC / XAF)",
  allowedOrigins: [
    "https://api.gimac-afrique.org",
    "https://sandbox.gimac-afrique.org",
  ],
  productionOrigin: "https://api.gimac-afrique.org",
  sandboxOrigin: "https://sandbox.gimac-afrique.org",
  endpoints: {
    token: "/gimacpay/v1/oauth/token",
    collect: "/gimacpay/v1/collections/debit",
    disburse: "/gimacpay/v1/transfers/interbank",
    balance: "/gimacpay/v1/accounts/balance",
    status: "/gimacpay/v1/transactions/status",
  },
  signatureHeader: "x-gimac-signature",
});

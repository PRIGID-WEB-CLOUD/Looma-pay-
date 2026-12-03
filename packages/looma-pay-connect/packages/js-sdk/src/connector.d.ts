/**
 * Credential-Free Connector Interface for Looma Pay Connect
 *
 * Listing a provider or providing an adapter in Looma Pay Connect does NOT store
 * provider credentials, execute transactions autonomously, or maintain a ledger.
 * Looma Pay injects merchant credentials at runtime, authorizes transactions,
 * verifies outcomes, and manages wallet/ledger updates.
 */

export type ProviderCategory =
  | "mobile_money"
  | "digital_wallet"
  | "telecom_wallet"
  | "bank_wallet"
  | "payment_service";

export type IntegrationStatus =
  | "directory_only"
  | "api_available"
  | "connector_built"
  | "sandbox_verified"
  | "production_verified"
  | "inactive"
  | "deprecated";

export type SupportedOperation =
  | "collect"
  | "disburse"
  | "balance_inquiry"
  | "transaction_status"
  | "refund";

export interface CollectInput {
  /** Idempotency / merchant reference ID */
  referenceId: string;
  /** Transaction amount in major currency units */
  amount: number;
  /** ISO 4217 currency code (e.g. GHS, KES, UGX, XOF) */
  currency: string;
  /** Customer MSISDN in E.164 or national digits */
  payerPhoneNumber: string;
  /** Human-readable payment description */
  description?: string;
  /** Optional webhook callback URL (configured by Looma Pay) */
  callbackUrl?: string;
  /** Redirect URL after hosted checkout success (for WebPay/Checkout providers) */
  successUrl?: string;
  /** Redirect URL after hosted checkout failure/cancel (for WebPay/Checkout providers) */
  errorUrl?: string;
  /** Provider-specific metadata */
  metadata?: Record<string, string>;
}

export interface DisbursementInput {
  /** Idempotency / merchant reference ID */
  referenceId: string;
  /** Payout amount in major currency units */
  amount: number;
  /** ISO 4217 currency code */
  currency: string;
  /** Recipient MSISDN */
  recipientPhoneNumber: string;
  /** Optional recipient display name */
  recipientName?: string;
  /** Human-readable payout reason */
  reason?: string;
  /** Provider-specific metadata */
  metadata?: Record<string, string>;
}

export type PaymentState =
  | "pending"
  | "processing"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "expired";

export interface PaymentResult {
  providerId: string;
  countryCode: string;
  referenceId: string;
  providerTransactionId: string | null;
  status: PaymentState;
  amount: number;
  currency: string;
  createdAt: string;
  rawStatus?: string;
  checkoutUrl?: string | null;
}

export interface TransactionStatus {
  providerId: string;
  countryCode: string;
  transactionId: string;
  referenceId: string | null;
  status: PaymentState;
  amount?: number;
  currency?: string;
  updatedAt: string;
  failureReason?: string | null;
}

export interface BalanceResult {
  providerId: string;
  countryCode: string;
  availableBalance: number;
  currency: string;
  retrievedAt: string;
}

export interface RefundInput {
  referenceId: string;
  originalTransactionId: string;
  amount?: number;
  currency: string;
  reason?: string;
}

export interface WebhookInput {
  /** HTTP request headers from the provider callback */
  headers?: Record<string, string | undefined>;
  /** Raw UTF-8 request body string (required for cryptographic signature verification) */
  rawBody?: string;
  /** Parsed JSON body (if rawBody is omitted) */
  body?: unknown;
}

export interface WebhookEvent {
  providerId: string;
  countryCode: string;
  eventType: string;
  transactionId: string | null;
  referenceId: string | null;
  providerReceiptNumber?: string | null;
  status: PaymentState;
  amount?: number;
  currency?: string;
  signatureVerified: boolean | null;
  failureReason?: string | null;
  rawPayload: unknown;
}

/**
 * Standardized credential-free adapter contract implemented by provider connectors.
 * Looma Pay supplies credentials at instantiation and executes/verifies transactions.
 */
export interface MobileMoneyConnector {
  readonly providerId: string;
  readonly countryCode: string;
  readonly integrationStatus: Exclude<IntegrationStatus, "directory_only">;
  readonly supportedOperations?: readonly SupportedOperation[];

  collect(input: CollectInput): Promise<PaymentResult>;

  disburse(input: DisbursementInput): Promise<PaymentResult>;

  getTransactionStatus(
    transactionId: string,
    options?: { product?: "collection" | "disbursement" }
  ): Promise<TransactionStatus>;

  parseWebhook(input: WebhookInput): WebhookEvent;

  getBalance?(options?: { product?: "collection" | "disbursement" }): Promise<BalanceResult>;

  refund?(input: RefundInput): Promise<PaymentResult>;
}

export interface ConnectorRegistry {
  register(connector: MobileMoneyConnector): void;
  get(providerId: string): MobileMoneyConnector | null;
  has(providerId: string): boolean;
  list(): Array<{
    providerId: string;
    countryCode: string;
    integrationStatus: string;
    supportedOperations: SupportedOperation[];
  }>;
}

export declare class ConnectorNotImplementedError extends Error {
  readonly code: "CONNECTOR_NOT_IMPLEMENTED";
  readonly providerId: string;
  constructor(providerId: string);
}

export declare class ConnectorUnsupportedOperationError extends Error {
  readonly code: "OPERATION_NOT_SUPPORTED";
  readonly providerId: string;
  readonly operation: string;
  constructor(providerId: string, operation: string);
}

export declare function createConnectorRegistry(): ConnectorRegistry;

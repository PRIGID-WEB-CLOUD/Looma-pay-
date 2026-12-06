// @looma-pay/sdk — Official Looma Pay TypeScript / Node.js Core API SDK (Programme 12)
// Zero external dependencies; works in Node 18+, Cloudflare Workers, Deno, and Bun.

import crypto from 'crypto';

export interface LoomaPayClientOptions {
  apiKey: string;
  baseUrl?: string;
  loomaAccount?: string;
  fetchImpl?: typeof globalThis.fetch;
  timeoutMs?: number;
}

export class LoomaPayApiError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly requestId?: string;
  constructor(message: string, status: number, code?: string, requestId?: string) {
    super(message);
    this.name = 'LoomaPayApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export class LoomaPayClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly loomaAccount?: string;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly timeoutMs: number;

  constructor(options: LoomaPayClientOptions) {
    if (!options.apiKey?.trim()) {
      throw new Error('LoomaPayClient requires a non-empty apiKey.');
    }
    this.apiKey = options.apiKey.trim();
    this.baseUrl = (options.baseUrl || 'https://api.loomapay.com').replace(/\/$/, '');
    this.loomaAccount = options.loomaAccount;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.timeoutMs = options.timeoutMs ?? 20_000;
  }

  public async request<T = any>(
    method: string,
    path: string,
    body?: Record<string, unknown>,
    opts?: { idempotencyKey?: string; loomaAccount?: string }
  ): Promise<T> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      'User-Agent': 'looma-pay-node-sdk/1.0.0',
    };
    if (opts?.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    const acct = opts?.loomaAccount ?? this.loomaAccount;
    if (acct) headers['Looma-Account'] = acct;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      const json = (await response.json().catch(() => ({}))) as any;
      if (!response.ok) {
        throw new LoomaPayApiError(
          json?.error || `HTTP ${response.status}`,
          response.status,
          json?.code,
          response.headers.get('x-request-id') || undefined
        );
      }
      return json as T;
    } finally {
      clearTimeout(timer);
    }
  }

  // Payments & Checkout
  public readonly checkout = {
    createSession: (payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', '/v1/checkout/sessions', payload, { idempotencyKey }),
    retrieveSession: (id: string) => this.request('GET', `/v1/checkout/sessions/${encodeURIComponent(id)}`),
  };

  public readonly payments = {
    authorize: (id: string, payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', `/v1/payment-intents/${encodeURIComponent(id)}/authorize`, payload, { idempotencyKey }),
    capture: (id: string, payload?: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', `/v1/payment-intents/${encodeURIComponent(id)}/capture`, payload || {}, { idempotencyKey }),
    void: (id: string, reason?: string) =>
      this.request('POST', `/v1/payment-intents/${encodeURIComponent(id)}/void`, { reason }),
    refund: (id: string, payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', `/v1/payment-intents/${encodeURIComponent(id)}/refund`, payload, { idempotencyKey }),
  };

  public readonly invoices = {
    list: () => this.request('GET', '/v1/invoices'),
    create: (payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', '/v1/invoices', payload, { idempotencyKey }),
    send: (id: string) => this.request('POST', `/v1/invoices/${encodeURIComponent(id)}/send`),
    void: (id: string) => this.request('POST', `/v1/invoices/${encodeURIComponent(id)}/void`),
    createCreditNote: (id: string, payload: Record<string, unknown>) =>
      this.request('POST', `/v1/invoices/${encodeURIComponent(id)}/credit-notes`, payload),
  };

  public readonly fx = {
    capabilities: () => this.request('GET', '/v1/currencies/capabilities'),
    createQuote: (payload: Record<string, unknown>) => this.request('POST', '/v1/fx/quotes', payload),
    lockQuote: (id: string) => this.request('POST', `/v1/fx/quotes/${encodeURIComponent(id)}/lock`),
    executeConversion: (payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', '/v1/fx/conversions', payload, { idempotencyKey }),
  };

  public readonly marketplace = {
    createConnectedAccount: (payload: Record<string, unknown>) =>
      this.request('POST', '/v1/connected-accounts', payload),
    listConnectedAccounts: () => this.request('GET', '/v1/connected-accounts'),
    createSplitPayment: (payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', '/v1/marketplace/splits', payload, { idempotencyKey }),
    transfer: (payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', '/v1/marketplace/transfers', payload, { idempotencyKey }),
  };

  public readonly disputes = {
    list: () => this.request('GET', '/v1/disputes'),
    submitEvidence: (id: string, payload: Record<string, unknown>) =>
      this.request('POST', `/v1/disputes/${encodeURIComponent(id)}/evidence`, payload),
  };

  public readonly virtualAccounts = {
    list: () => this.request('GET', '/v1/virtual-accounts'),
    create: (payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', '/v1/virtual-accounts', payload, { idempotencyKey }),
  };

  public readonly issuing = {
    createCardholder: (payload: Record<string, unknown>) =>
      this.request('POST', '/v1/issuing/cardholders', payload),
    issueCard: (payload: Record<string, unknown>, idempotencyKey?: string) =>
      this.request('POST', '/v1/issuing/cards', payload, { idempotencyKey }),
    listCards: () => this.request('GET', '/v1/issuing/cards'),
  };

  public static verifyWebhookSignature(params: {
    rawBody: string;
    signatureHeader: string;
    secret: string;
    toleranceSeconds?: number;
  }): boolean {
    const parts = Object.fromEntries(
      params.signatureHeader.split(',').map((kv) => {
        const idx = kv.indexOf('=');
        return idx > 0 ? [kv.slice(0, idx).trim(), kv.slice(idx + 1).trim()] : ['', ''];
      })
    );
    const ts = Number(parts.t);
    const v1 = parts.v1;
    if (!Number.isFinite(ts) || !v1) return false;
    const tol = params.toleranceSeconds ?? 300;
    if (Math.abs(Math.floor(Date.now() / 1000) - ts) > tol) return false;
    const expected = crypto
      .createHmac('sha256', params.secret)
      .update(`${ts}.${params.rawBody}`, 'utf8')
      .digest('hex');
    const a = Buffer.from(v1, 'hex');
    const b = Buffer.from(expected, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
}

// LOOMA PAY — Sliding-Window Rate Limiter & Structured API Request/Usage Telemetry Middleware (Programme 12)
// Never logs Authorization headers, API secret keys, cookies, or payment credentials.

import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RateLimitConfig {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
}

interface BucketEntry {
  count: number;
  resetAtMs: number;
}

export class SlidingWindowRateLimiter {
  private buckets = new Map<string, BucketEntry>();

  public check(key: string, config: RateLimitConfig, nowMs = Date.now()): {
    allowed: boolean;
    limit: number;
    remaining: number;
    resetAtMs: number;
  } {
    const existing = this.buckets.get(key);
    if (!existing || nowMs >= existing.resetAtMs) {
      const next: BucketEntry = { count: 1, resetAtMs: nowMs + config.windowMs };
      this.buckets.set(key, next);
      return {
        allowed: true,
        limit: config.maxRequests,
        remaining: Math.max(0, config.maxRequests - 1),
        resetAtMs: next.resetAtMs,
      };
    }

    existing.count += 1;
    const allowed = existing.count <= config.maxRequests;
    return {
      allowed,
      limit: config.maxRequests,
      remaining: Math.max(0, config.maxRequests - existing.count),
      resetAtMs: existing.resetAtMs,
    };
  }

  public reset(): void {
    this.buckets.clear();
  }
}

export const globalRateLimiter = new SlidingWindowRateLimiter();

export function extractClientIp(req: Request): string {
  const cfIp = req.headers['cf-connecting-ip'];
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || req.ip || 'unknown';
}

export function createRateLimitMiddleware(config: RateLimitConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const actorFingerprint = authHeader
      ? crypto.createHash('sha256').update(authHeader).digest('hex').slice(0, 16)
      : extractClientIp(req);
    const key = `${config.keyPrefix || 'api'}:${actorFingerprint}`;
    const result = globalRateLimiter.check(key, config);

    res.setHeader('X-RateLimit-Limit', String(result.limit));
    res.setHeader('X-RateLimit-Remaining', String(result.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(result.resetAtMs / 1000)));

    if (!result.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((result.resetAtMs - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Rate limit exceeded. Retry after the reset window.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: retryAfterSec,
      });
    }
    return next();
  };
}

export interface ApiRequestLogRecord {
  id: string;
  requestId: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  ipAddress: string;
  authenticated: boolean;
  errorCode?: string;
  createdAt: string;
}

export class ApiTelemetryService {
  private logs: ApiRequestLogRecord[] = [];
  private readonly maxLogs = 2000;

  public record(entry: Omit<ApiRequestLogRecord, 'id' | 'createdAt'>): ApiRequestLogRecord {
    const rec: ApiRequestLogRecord = {
      ...entry,
      id: `reqlog_${crypto.randomBytes(6).toString('hex')}`,
      createdAt: new Date().toISOString(),
    };
    this.logs.unshift(rec);
    if (this.logs.length > this.maxLogs) {
      this.logs.length = this.maxLogs;
    }
    return rec;
  }

  public listLogs(limit = 100, statusFilter?: '2xx' | '4xx' | '5xx'): ApiRequestLogRecord[] {
    let filtered = this.logs;
    if (statusFilter === '2xx') filtered = filtered.filter((l) => l.statusCode >= 200 && l.statusCode < 300);
    if (statusFilter === '4xx') filtered = filtered.filter((l) => l.statusCode >= 400 && l.statusCode < 500);
    if (statusFilter === '5xx') filtered = filtered.filter((l) => l.statusCode >= 500);
    return filtered.slice(0, Math.min(Math.max(limit, 1), 500));
  }

  public getUsageMetrics() {
    const total = this.logs.length;
    const count2xx = this.logs.filter((l) => l.statusCode >= 200 && l.statusCode < 300).length;
    const count4xx = this.logs.filter((l) => l.statusCode >= 400 && l.statusCode < 500).length;
    const count5xx = this.logs.filter((l) => l.statusCode >= 500).length;
    const durations = this.logs.map((l) => l.durationMs).sort((a, b) => a - b);
    const p95DurationMs =
      durations.length > 0 ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))] : 0;

    const byEndpoint = new Map<string, number>();
    for (const log of this.logs) {
      const key = `${log.method} ${log.path.split('?')[0]}`;
      byEndpoint.set(key, (byEndpoint.get(key) || 0) + 1);
    }

    return {
      totalRequests: total,
      success2xx: count2xx,
      clientError4xx: count4xx,
      serverError5xx: count5xx,
      p95DurationMs,
      topEndpoints: Array.from(byEndpoint.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 15)
        .map(([endpoint, count]) => ({ endpoint, count })),
    };
  }

  public clear(): void {
    this.logs = [];
  }
}

export const apiTelemetryService = new ApiTelemetryService();

export function createApiTelemetryMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestId = `req_${crypto.randomBytes(6).toString('hex')}`;
    const started = Date.now();
    res.setHeader('X-Request-Id', requestId);

    res.on('finish', () => {
      if (req.path.startsWith('/v1/') || req.path.startsWith('/api/')) {
        apiTelemetryService.record({
          requestId,
          method: req.method,
          path: req.originalUrl || req.path,
          statusCode: res.statusCode,
          durationMs: Date.now() - started,
          ipAddress: extractClientIp(req),
          authenticated: Boolean(req.headers.authorization || req.headers.cookie),
          errorCode: res.statusCode >= 400 ? `HTTP_${res.statusCode}` : undefined,
        });
      }
    });
    next();
  };
}

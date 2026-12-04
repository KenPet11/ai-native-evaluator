// Rate limiting with Upstash Redis (distributed, production) + in-memory fallback (dev/demo).
//
// For production scale on Vercel serverless, set UPSTASH_REDIS_REST_URL and
// UPSTASH_REDIS_REST_TOKEN. In-memory is per-instance only and will not prevent
// cross-instance abuse on serverless platforms, but works for local dev.
//
// Upstash is never waited on for long. One check may take UPSTASH_TIMEOUT_MS
// (no retries); if Upstash fails or is too slow, the in-memory limiter answers
// and Upstash is left alone for UPSTASH_COOLDOWN_MS. Before this, a dead
// Upstash database made every server request wait 4 to 9 seconds (the client's
// five retries with backoff) before falling back.
//
// Limits are keyed by identifier (typically IP + route). The limiter returns
// { success, limit, remaining, reset } for standard rate limit headers.

import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getEnv } from "./env";

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number; // Unix ms timestamp
}

// Different routes have different cost profiles — rate limit accordingly.
// These are conservative defaults; tune via env vars if needed.
//
// "burst" is the per-IP secondary floor applied to every authenticated request
// in addition to the tier-specific session-keyed limit. It catches sustained
// abuse from a single IP address that cycles through cleared sessions.
export type RateLimitTier =
  | "auth"
  | "assess"
  | "judge"
  | "testRun"
  | "parseDocument"
  | "default"
  | "burst";

const PROD_TIER_LIMITS: Record<RateLimitTier, { requests: number; windowSec: number }> = {
  auth: { requests: 10, windowSec: 60 },
  assess: { requests: 5, windowSec: 3600 },
  judge: { requests: 10, windowSec: 3600 },
  testRun: { requests: 30, windowSec: 3600 },
  parseDocument: { requests: 30, windowSec: 3600 },
  default: { requests: 60, windowSec: 60 },
  burst: { requests: 120, windowSec: 60 },
};

const DEV_TIER_LIMITS: Record<RateLimitTier, { requests: number; windowSec: number }> = {
  auth: { requests: 1000, windowSec: 60 },
  assess: { requests: 1000, windowSec: 3600 },
  judge: { requests: 1000, windowSec: 3600 },
  testRun: { requests: 1000, windowSec: 3600 },
  parseDocument: { requests: 1000, windowSec: 3600 },
  default: { requests: 1000, windowSec: 60 },
  burst: { requests: 1000, windowSec: 60 },
};

// Selected lazily so env validation doesn't run at module import time —
// `next build` and unit tests can load this module without a fully configured
// environment. The first rate-limit check triggers env parsing via getEnv().
function getTierLimits() {
  return getEnv().NODE_ENV === "production" ? PROD_TIER_LIMITS : DEV_TIER_LIMITS;
}

// ============================================================
// UPSTASH REDIS BACKEND (production)
// ============================================================

/** Longest one rate-limit check waits on Upstash before the in-memory limiter answers. */
export const UPSTASH_TIMEOUT_MS = 1000;
/** After Upstash fails, how long the in-memory limiter answers before Upstash is tried again. */
export const UPSTASH_COOLDOWN_MS = 60_000;

let upstashRedis: Redis | null = null;
const upstashLimiters = new Map<RateLimitTier, Ratelimit>();
let upstashDownUntil = 0;
let lastUpstashFailureAt: number | null = null;

function isUpstashConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN);
}

/** The shared client: no retries, and each request aborted after UPSTASH_TIMEOUT_MS. */
export function getUpstashRedis(): Redis | null {
  if (!isUpstashConfigured()) return null;
  if (!upstashRedis) {
    const env = getEnv();
    upstashRedis = new Redis({
      url: env.UPSTASH_REDIS_REST_URL!,
      token: env.UPSTASH_REDIS_REST_TOKEN!,
      retry: false,
      signal: () => AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
    });
  }
  return upstashRedis;
}

function getUpstashLimiter(tier: RateLimitTier): Ratelimit | null {
  if (Date.now() < upstashDownUntil) return null;
  if (!getUpstashRedis()) return null;

  if (!upstashLimiters.has(tier)) {
    const { requests, windowSec } = getTierLimits()[tier];
    upstashLimiters.set(
      tier,
      new Ratelimit({
        redis: upstashRedis!,
        limiter: Ratelimit.slidingWindow(requests, `${windowSec} s`),
        analytics: true,
        prefix: `ratelimit:${tier}`,
        // 0 = no built-in timeout. Its timeout lets every request through;
        // a slow Upstash should fall back to the in-memory limit instead.
        timeout: 0,
      })
    );
  }

  return upstashLimiters.get(tier)!;
}

// ============================================================
// IN-MEMORY FALLBACK (dev / demo)
// ============================================================

// Per-instance sliding window. Will NOT share state across serverless instances.
// Acceptable for development and low-traffic demos.

interface WindowEntry {
  count: number;
  windowStart: number;
}

const inMemoryStore = new Map<string, WindowEntry>();
const IN_MEMORY_CLEANUP_INTERVAL_MS = 60_000;
let lastCleanup = Date.now();

function cleanupExpired() {
  const now = Date.now();
  if (now - lastCleanup < IN_MEMORY_CLEANUP_INTERVAL_MS) return;
  lastCleanup = now;

  for (const [key, entry] of inMemoryStore.entries()) {
    // Remove entries older than 1 hour
    if (now - entry.windowStart > 3600_000) {
      inMemoryStore.delete(key);
    }
  }
}

function checkInMemory(key: string, tier: RateLimitTier): RateLimitResult {
  cleanupExpired();

  const { requests: limit, windowSec } = getTierLimits()[tier];
  const windowMs = windowSec * 1000;
  const now = Date.now();

  const entry = inMemoryStore.get(key);

  if (!entry || now - entry.windowStart >= windowMs) {
    // New window
    inMemoryStore.set(key, { count: 1, windowStart: now });
    return {
      success: true,
      limit,
      remaining: limit - 1,
      reset: now + windowMs,
    };
  }

  entry.count++;
  const remaining = Math.max(0, limit - entry.count);
  const reset = entry.windowStart + windowMs;

  return {
    success: entry.count <= limit,
    limit,
    remaining,
    reset,
  };
}

// ============================================================
// PUBLIC API
// ============================================================

/**
 * Check rate limit for an identifier.
 * @param identifier Usually IP address or IP + userId
 * @param tier Rate limit tier (different routes have different costs)
 */
export async function checkRateLimit(
  identifier: string,
  tier: RateLimitTier = "default"
): Promise<RateLimitResult> {
  const key = `${tier}:${identifier}`;

  // Try Upstash first (production), unless it failed in the last minute.
  const upstash = getUpstashLimiter(tier);
  if (upstash) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The client aborts its own request; this also covers a client that
      // ignores the abort.
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new UpstashTimeout()), UPSTASH_TIMEOUT_MS + 250);
      });
      const result = await Promise.race([upstash.limit(key), deadline]);
      return {
        success: result.success,
        limit: result.limit,
        remaining: result.remaining,
        reset: result.reset,
      };
    } catch (err) {
      upstashDownUntil = Date.now() + UPSTASH_COOLDOWN_MS;
      lastUpstashFailureAt = Date.now();
      // The error's name only: messages can carry the database address.
      const name = err instanceof Error ? err.name : typeof err;
      console.warn(`[RateLimit] Upstash failed (${name}); in-memory limits for ${UPSTASH_COOLDOWN_MS / 1000}s`);
    } finally {
      clearTimeout(timer);
    }
  }

  // In-memory fallback
  return checkInMemory(key, tier);
}

class UpstashTimeout extends Error {
  name = "UpstashTimeout";
}

export interface RateLimitBackendStatus {
  /** Which limiter answers requests in this server instance now. */
  backend: "upstash" | "memory";
  upstashConfigured: boolean;
  /** When Upstash last failed in this server instance (ISO time); null if never. */
  upstashLastFailure: string | null;
}

/** What this server instance is using, for /api/health. */
export function getRateLimitBackendStatus(): RateLimitBackendStatus {
  const configured = isUpstashConfigured();
  return {
    backend: configured && Date.now() >= upstashDownUntil ? "upstash" : "memory",
    upstashConfigured: configured,
    upstashLastFailure: lastUpstashFailureAt === null ? null : new Date(lastUpstashFailureAt).toISOString(),
  };
}

/**
 * Get a standardized rate limit headers object for responses.
 */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    "X-RateLimit-Limit": result.limit.toString(),
    "X-RateLimit-Remaining": result.remaining.toString(),
    "X-RateLimit-Reset": Math.ceil(result.reset / 1000).toString(),
  };
}

/**
 * Build an identifier from a request — typically IP address.
 * Falls back to a placeholder if no IP is available (e.g., local dev).
 */
export function getIdentifier(req: Request): string {
  // Vercel provides IP in these headers
  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp;
  return "unknown";
}

// API security helpers — CSRF/origin validation, auth, and combined guards.
//
// CSRF defense strategy (defense in depth):
// 1. Origin/Referer validation — rejects cross-origin mutating requests
// 2. Custom header requirement — `x-access-code` cannot be set by simple forms
// 3. Content-Type requirement — application/json blocks form-based CSRF
//
// This stack matches production patterns used by Stripe and similar APIs.
// Cookies are NOT used for auth, so SameSite attributes are irrelevant here.

import { NextResponse } from "next/server";
import { checkRateLimit, getIdentifier, rateLimitHeaders, RateLimitTier } from "./rate-limit";
import { getSessionIdFromRequest } from "./event-log";
import { getEnv } from "./env";

// ============================================================
// ORIGIN / REFERER VALIDATION
// ============================================================

/**
 * Get allowed origins for this deployment.
 * Includes the current host automatically, plus any overrides from env.
 */
function getAllowedOrigins(req: Request): Set<string> {
  const env = getEnv();
  const allowed = new Set<string>();

  // Add the current host
  const host = req.headers.get("host");
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }

  // Add explicitly allowed origins from env (comma-separated)
  if (env.ALLOWED_ORIGINS) {
    for (const origin of env.ALLOWED_ORIGINS.split(",")) {
      allowed.add(origin.trim());
    }
  }

  // In development, allow localhost variants
  if (env.NODE_ENV !== "production") {
    allowed.add("http://localhost:3000");
    allowed.add("http://localhost:3001");
    allowed.add("http://localhost:3002");
    allowed.add("http://localhost:3003");
    allowed.add("http://127.0.0.1:3000");
  }

  return allowed;
}

/**
 * Validate that a mutating request came from an allowed origin.
 * Checks the Origin header first, then falls back to Referer.
 * Returns null if valid, or an error response if invalid.
 */
export function validateOrigin(req: Request): NextResponse | null {
  // Skip origin check for GET/HEAD — they should be side-effect-free anyway
  if (req.method === "GET" || req.method === "HEAD") return null;

  const allowed = getAllowedOrigins(req);
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");

  // Prefer Origin header (more reliable, harder to spoof)
  if (origin) {
    if (!allowed.has(origin)) {
      return NextResponse.json(
        { error: "Origin not allowed." },
        { status: 403 }
      );
    }
    return null;
  }

  // Fall back to Referer
  if (referer) {
    try {
      const refererOrigin = new URL(referer).origin;
      if (!allowed.has(refererOrigin)) {
        return NextResponse.json(
          { error: "Referer not allowed." },
          { status: 403 }
        );
      }
      return null;
    } catch {
      return NextResponse.json(
        { error: "Invalid referer." },
        { status: 403 }
      );
    }
  }

  // No origin or referer on a mutating request is suspicious — reject it.
  // Legitimate browsers always send at least one of these.
  return NextResponse.json(
    { error: "Missing origin and referer headers." },
    { status: 403 }
  );
}

// ============================================================
// ACCESS CODE VALIDATION
// ============================================================

import { timingSafeEqual } from "crypto";

export type AuthRole = "user" | "admin";

export interface AuthResult {
  valid: boolean;
  role?: AuthRole;
  error?: string;
  /**
   * HTTP status for a refusal: 401 when the code is missing or not accepted
   * (the browser should sign in again), 403 when a valid code lacks the role,
   * 503 when the server has no access code configured.
   */
  status?: 401 | 403 | 503;
}

/**
 * Constant-time string comparison to prevent timing attacks on access codes.
 * Returns false immediately if lengths differ (length is not secret), then
 * uses crypto.timingSafeEqual for the actual comparison.
 */
function safeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function validateAccessCode(req: Request, requiredRole?: AuthRole): AuthResult {
  const code = req.headers.get("x-access-code");
  if (!code) {
    return { valid: false, error: "Access code required.", status: 401 };
  }

  const env = getEnv();
  const userCode = env.ACCESS_CODE;
  const adminCode = env.ADMIN_CODE;

  if (!userCode) {
    return { valid: false, error: "Server not configured.", status: 503 };
  }

  if (adminCode && safeCompare(code, adminCode)) {
    return { valid: true, role: "admin" };
  }

  if (safeCompare(code, userCode)) {
    if (requiredRole === "admin") {
      return { valid: false, error: "Admin access required.", status: 403 };
    }
    return { valid: true, role: "user" };
  }

  return { valid: false, error: "Invalid access code.", status: 401 };
}

// ============================================================
// COMBINED API GUARD
// ============================================================

export interface GuardOptions {
  rateLimitTier: RateLimitTier;
  requireAuth?: boolean;
  requiredRole?: AuthRole;
  skipOriginCheck?: boolean; // Only for public endpoints (e.g., /api/auth)
}

export interface GuardResult {
  allowed: true;
  role?: AuthRole;
  rateLimitHeaders: Record<string, string>;
}

export interface GuardDenial {
  allowed: false;
  response: NextResponse;
}

/**
 * Run all API security checks: rate limiting, origin validation, auth.
 * Returns either { allowed: true } with metadata, or { allowed: false } with
 * a response to return.
 *
 * Rate limiting is keyed primarily by anonymous session UUID (sent in the
 * x-session-id header) so a single shared IP doesn't penalize unrelated users.
 * A secondary per-IP "burst" limit catches sustained abuse from sessions
 * being repeatedly cleared. Routes that have no session id at the time of
 * the call (e.g. /api/auth) fall back to per-IP keying for the tier limit.
 *
 * Usage:
 *   const guard = await apiGuard(request, { rateLimitTier: "assess", requireAuth: true });
 *   if (!guard.allowed) return guard.response;
 */
export async function apiGuard(
  req: Request,
  options: GuardOptions
): Promise<GuardResult | GuardDenial> {
  // 1. Origin validation (CSRF defense)
  if (!options.skipOriginCheck) {
    const originError = validateOrigin(req);
    if (originError) {
      return { allowed: false, response: originError };
    }
  }

  // 2. Rate limiting — session UUID primary, IP burst secondary.
  const ip = getIdentifier(req);
  const sessionId = getSessionIdFromRequest(req);
  const primaryKey = sessionId ? `sess:${sessionId}` : `ip:${ip}`;

  // Tier limit (e.g. 5 assessments per hour). Keyed by session if present,
  // else IP — auth/edge endpoints have no session yet.
  const limitResult = await checkRateLimit(primaryKey, options.rateLimitTier);
  const headers = rateLimitHeaders(limitResult);

  if (!limitResult.success) {
    return {
      allowed: false,
      response: NextResponse.json(
        {
          error: "Rate limit exceeded. Please try again later.",
          retryAfter: Math.ceil((limitResult.reset - Date.now()) / 1000),
        },
        {
          status: 429,
          headers: {
            ...headers,
            "Retry-After": Math.ceil((limitResult.reset - Date.now()) / 1000).toString(),
          },
        }
      ),
    };
  }

  // Burst limit — always per-IP, applies to all routes regardless of tier.
  // This is the floor that catches sustained abuse from a single IP cycling
  // through cleared sessions. Skipped for the "auth" tier since its 10/min
  // limit is already strict and shares the same per-IP key.
  if (options.rateLimitTier !== "auth") {
    const burstResult = await checkRateLimit(`burst:${ip}`, "burst");
    if (!burstResult.success) {
      return {
        allowed: false,
        response: NextResponse.json(
          {
            error: "Too many requests from this network. Please try again later.",
            retryAfter: Math.ceil((burstResult.reset - Date.now()) / 1000),
          },
          {
            status: 429,
            headers: {
              ...rateLimitHeaders(burstResult),
              "Retry-After": Math.ceil((burstResult.reset - Date.now()) / 1000).toString(),
            },
          }
        ),
      };
    }
  }

  // 3. Auth validation
  let role: AuthRole | undefined;
  if (options.requireAuth) {
    const auth = validateAccessCode(req, options.requiredRole);
    if (!auth.valid) {
      return {
        allowed: false,
        response: NextResponse.json(
          { error: auth.error },
          { status: auth.status ?? 401, headers }
        ),
      };
    }
    role = auth.role;
  }

  return { allowed: true, role, rateLimitHeaders: headers };
}

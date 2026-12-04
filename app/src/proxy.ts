// Next.js 16 Proxy (formerly "middleware") — runs before every route handler
// and page render. Three responsibilities, in this order:
//
//   1. Maintenance mode  — when MAINTENANCE_MODE is on, serve the maintenance
//      page for pages and 503 for APIs, so the site can be parked without
//      accruing LLM/API spend.
//   2. Origin validation — CSRF defense on mutating /api/* requests, so per-route
//      handlers don't need to duplicate it.
//   3. The page policy   — every page, the maintenance page included, goes out
//      with a Content-Security-Policy that carries a nonce made for that one
//      response (src/lib/csp.ts). Next.js reads the nonce from the request
//      headers set here and puts it on its own scripts, which is why every
//      page is rendered per request (src/app/layout.tsx).
//
// Rate limiting and auth remain in the route handlers because they need
// route-specific logic and the Upstash SDK.
//
// Runtime note: as of Next.js 16 the proxy runs on the Node.js runtime by
// default (the `runtime` segment option is not available here). It still can't
// import from server-only modules like lib/env.ts without dragging their
// dependency graph into the proxy bundle, so it reads process.env directly.
// lib/csp.ts imports nothing, so it is safe here.

import { NextRequest, NextResponse } from "next/server";
import { buildPagePolicy, makeNonce, originOf } from "@/lib/csp";

export const config = {
  // Everything except Next.js build output. The proxy needs page routes (for
  // the maintenance rewrite) as well as /api/* (for the origin check).
  // Note: /_next/data/* still invokes the proxy even when excluded — that is
  // deliberate Next.js behavior so a protected page's data route can't be
  // reached around the proxy.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

// ---------------------------------------------------------------------------
// Maintenance mode
// ---------------------------------------------------------------------------

/** Path the maintenance rewrite targets. Must match the app route on disk. */
const MAINTENANCE_PATH = "/maintenance";

/** Cookie that carries a validated bypass token. */
const BYPASS_COOKIE = "evaluator_maintenance_bypass";

/** How long a bypass lasts before the operator has to re-present the token. */
const BYPASS_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

/**
 * Paths that stay reachable while parked.
 *
 * /api/health is the only one: it reads env presence booleans, makes no
 * outbound calls, and is how you confirm a deploy actually picked up the
 * MAINTENANCE_MODE flag. Everything else is blocked precisely because any
 * other route can reach a paid API.
 */
const ALWAYS_ALLOWED = new Set(["/api/health"]);

function isMaintenanceMode(): boolean {
  const flag = process.env.MAINTENANCE_MODE;
  return flag === "1" || flag === "true";
}

/**
 * Constant-time string comparison. The bypass token is a secret, so a naive
 * `===` would leak its prefix through response timing. Length is compared
 * first and does leak, which is an accepted tradeoff.
 *
 * Hand-rolled rather than crypto.timingSafeEqual so this file stays free of
 * Node built-ins and keeps working if the proxy is ever moved back to Edge.
 */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Returns a response when the request should be intercepted for maintenance,
 * or `null` to let normal handling proceed.
 */
function handleMaintenance(req: NextRequest): NextResponse | null {
  if (!isMaintenanceMode()) return null;

  const url = req.nextUrl;
  const token = process.env.MAINTENANCE_BYPASS_TOKEN;

  // --- Bypass grant: ?bypass=<token> ---
  // Redirect to the same URL without the query param so the token doesn't
  // linger in the address bar, browser history, or outbound Referer headers.
  const provided = url.searchParams.get("bypass");
  if (provided !== null) {
    if (token && safeEqual(provided, token)) {
      const clean = url.clone();
      clean.searchParams.delete("bypass");
      const res = NextResponse.redirect(clean);
      res.cookies.set(BYPASS_COOKIE, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: BYPASS_MAX_AGE_SECONDS,
      });
      return res;
    }
    // Wrong or absent token — fall through to the block below. Deliberately
    // no "invalid token" message: a parked site shouldn't confirm that a
    // bypass mechanism exists.
  }

  // --- Bypass already granted ---
  const cookie = req.cookies.get(BYPASS_COOKIE)?.value;
  if (token && cookie && safeEqual(cookie, token)) {
    return null; // Operator passes through to the real app.
  }

  // --- Always-allowed paths ---
  if (ALWAYS_ALLOWED.has(url.pathname)) return null;

  // --- Block: APIs get a machine-readable 503 ---
  // This is the line that guarantees zero spend. Every route that can call
  // Anthropic, OpenAI, Tavily, Supabase, or Blob sits behind /api/*, so
  // nothing downstream ever executes while parked.
  if (url.pathname.startsWith("/api/")) {
    return NextResponse.json(
      {
        error: "This service is temporarily unavailable for maintenance.",
        maintenance: true,
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex",
        },
      }
    );
  }

  // --- Block: pages render the maintenance notice ---
  if (url.pathname === MAINTENANCE_PATH) return null; // avoid a rewrite loop

  const res = pageResponse(req, new URL(MAINTENANCE_PATH, req.url));
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex");
  return res;
}

// ---------------------------------------------------------------------------
// Origin validation (CSRF defense)
// ---------------------------------------------------------------------------

// Must match lib/security.ts — kept in sync manually since the proxy can't
// import from server-only modules.
function getAllowedOrigins(req: NextRequest): Set<string> {
  const allowed = new Set<string>();
  const host = req.headers.get("host");
  if (host) {
    allowed.add(`http://${host}`);
    allowed.add(`https://${host}`);
  }
  if (process.env.ALLOWED_ORIGINS) {
    for (const origin of process.env.ALLOWED_ORIGINS.split(",")) {
      allowed.add(origin.trim());
    }
  }
  if (process.env.NODE_ENV !== "production") {
    allowed.add("http://localhost:3000");
    allowed.add("http://localhost:3001");
    allowed.add("http://localhost:3002");
    allowed.add("http://localhost:3003");
    allowed.add("http://127.0.0.1:3000");
  }
  return allowed;
}

function checkOrigin(req: NextRequest): NextResponse {
  // Only validate mutating methods — GET/HEAD should be side-effect-free
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return NextResponse.next();
  }

  const allowed = getAllowedOrigins(req);
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");

  // Prefer Origin (harder to spoof than Referer)
  if (origin) {
    if (!allowed.has(origin)) {
      return NextResponse.json(
        { error: "Origin not allowed." },
        { status: 403 }
      );
    }
    return NextResponse.next();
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
      return NextResponse.next();
    } catch {
      return NextResponse.json(
        { error: "Invalid referer." },
        { status: 403 }
      );
    }
  }

  // Legitimate browsers always send Origin or Referer on POSTs.
  // Missing both is a strong signal of a non-browser or crafted request.
  return NextResponse.json(
    { error: "Missing origin and referer headers." },
    { status: 403 }
  );
}

// ---------------------------------------------------------------------------
// The page policy
// ---------------------------------------------------------------------------

/** The header Next.js reads the nonce from, and the one a server component can read. */
const POLICY_HEADER = "Content-Security-Policy";
const NONCE_HEADER = "x-nonce";

function arrivedOverHttps(req: NextRequest): boolean {
  // Behind a host's own front end the request reaches the app as HTTP, and
  // the first x-forwarded-proto value says how the visitor sent it.
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0].trim();
  return (forwarded ?? req.nextUrl.protocol.replace(":", "")) === "https";
}

/**
 * Origins besides this site that a page's own code calls. Sentry's, when its
 * browser DSN is set. The database's, because a knowledge-base upload goes
 * from the admin dashboard straight to its storage.
 *
 * The same list on every page, never one page's own: the browser keeps the
 * policy of the document it loaded, and the app moves between pages without
 * loading a new one. The dashboard is reached from the sign-in page, so a list
 * only `/admin` carried would never be the one in force there.
 */
function connectSources(): string[] {
  const sources: string[] = [];
  const sentry = originOf(process.env.NEXT_PUBLIC_SENTRY_DSN);
  if (sentry) sources.push(sentry);
  const database = originOf(process.env.SUPABASE_URL);
  if (database) sources.push(database);
  return sources;
}

/**
 * Lets a page request through (or rewrites it to `rewriteTo`) with a fresh
 * nonce: on the request, where Next.js picks it up to mark its scripts, and in
 * the policy on the response, where the browser enforces it.
 */
function pageResponse(req: NextRequest, rewriteTo?: URL): NextResponse {
  const nonce = makeNonce();
  const policy = buildPagePolicy({
    nonce,
    development: process.env.NODE_ENV === "development",
    https: arrivedOverHttps(req),
    connect: connectSources(),
  });

  // Set, never appended: a visitor cannot supply either header.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(POLICY_HEADER, policy);

  const init = { request: { headers: requestHeaders } };
  const res = rewriteTo ? NextResponse.rewrite(rewriteTo, init) : NextResponse.next(init);
  res.headers.set(POLICY_HEADER, policy);
  return res;
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

export function proxy(req: NextRequest) {
  const parked = handleMaintenance(req);
  if (parked) return parked;

  // The matcher covers all routes so maintenance mode can intercept pages.
  // Origin validation is for /api/*; everything else is a page.
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return checkOrigin(req);
  }

  return pageResponse(req);
}

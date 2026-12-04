// The proxy: every page goes out with the page policy and a nonce Next.js can
// read, a parked site keeps both, and API calls are left to the origin check.

import { NextRequest } from "next/server";
import { getRewrittenUrl, isRewrite, unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nonceIn } from "@/lib/csp";
import { config, proxy } from "./proxy";

const SITE = "https://evaluator.example";

function get(path: string, headers: Record<string, string> = {}) {
  return proxy(new NextRequest(`${SITE}${path}`, { headers }));
}

/** What Next.js will see on the request once the proxy has run. */
const forwarded = (res: Response, name: string) => res.headers.get(`x-middleware-request-${name}`);
const policyOf = (res: Response) => res.headers.get("content-security-policy") ?? "";

beforeEach(() => {
  for (const key of ["MAINTENANCE_MODE", "MAINTENANCE_BYPASS_TOKEN", "NEXT_PUBLIC_SENTRY_DSN", "SUPABASE_URL", "ALLOWED_ORIGINS"]) {
    vi.stubEnv(key, "");
  }
  vi.stubEnv("NODE_ENV", "production");
});

afterEach(() => vi.unstubAllEnvs());

describe("the page policy", () => {
  it("goes out with every page, and Next.js is handed the same nonce", () => {
    for (const path of ["/", "/assess", "/assess/report", "/admin", "/privacy", "/no-such-page"]) {
      const res = get(path);
      const policy = policyOf(res);
      const nonce = nonceIn(policy);
      expect(nonce, path).toBeTruthy();
      expect(policy, path).toContain(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic';`);
      expect(forwarded(res, "x-nonce"), path).toBe(nonce);
      expect(forwarded(res, "content-security-policy"), path).toBe(policy);
      expect(isRewrite(res), path).toBe(false);
    }
  });

  it("makes a new nonce for every response", () => {
    const nonces = new Set(Array.from({ length: 50 }, () => nonceIn(policyOf(get("/")))));
    expect(nonces.size).toBe(50);
  });

  it("replaces a nonce or policy the visitor sends", () => {
    const res = get("/", { "x-nonce": "chosen-by-visitor", "content-security-policy": "script-src *" });
    expect(forwarded(res, "x-nonce")).not.toBe("chosen-by-visitor");
    expect(forwarded(res, "content-security-policy")).toBe(policyOf(res));
    expect(policyOf(res)).not.toContain("*");
  });

  it("names Sentry and the database on every page, since the app moves between pages under the first one's policy", () => {
    vi.stubEnv("SUPABASE_URL", "https://ref.supabase.co/rest/v1");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.sentry.io/42");
    for (const path of ["/", "/assess", "/assess/report", "/admin", "/privacy"]) {
      expect(policyOf(get(path)), path).toContain("connect-src 'self' https://o1.ingest.sentry.io https://ref.supabase.co;");
    }
  });

  it("names neither when neither is set", () => {
    expect(policyOf(get("/admin"))).toContain("connect-src 'self';");
  });

  it("ignores a setting that is not a web address", () => {
    vi.stubEnv("SUPABASE_URL", "* 'unsafe-inline'");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "not-a-dsn");
    expect(policyOf(get("/admin"))).toContain("connect-src 'self';");
  });

  it("holds the page to HTTPS when the visitor came over it", () => {
    expect(policyOf(get("/"))).toContain("upgrade-insecure-requests");
    // Behind a host's front end: the request reaches the app as HTTP.
    const behindHost = proxy(new NextRequest("http://10.0.0.5:3000/", { headers: { "x-forwarded-proto": "https" } }));
    expect(policyOf(behindHost)).toContain("upgrade-insecure-requests");
    const local = proxy(new NextRequest("http://localhost:3000/"));
    expect(policyOf(local)).not.toContain("upgrade-insecure-requests");
  });

  it("allows eval and inline styles in next dev only", () => {
    expect(policyOf(get("/"))).not.toContain("unsafe");
    vi.stubEnv("NODE_ENV", "development");
    expect(policyOf(get("/"))).toContain("'unsafe-eval'");
  });

  it("is not put on API calls, which the origin check handles", () => {
    const res = get("/api/health");
    expect(policyOf(res)).toBe("");
    expect(forwarded(res, "x-nonce")).toBeNull();

    const post = proxy(new NextRequest(`${SITE}/api/auth`, { method: "POST", headers: { origin: "https://elsewhere.example" } }));
    expect(post.status).toBe(403);
  });

  it("runs on every page and API route, and not on the build's files", () => {
    for (const url of ["/", "/assess/report", "/api/assess", "/icon.png"]) {
      expect(unstable_doesMiddlewareMatch({ config, url }), url).toBe(true);
    }
    for (const url of ["/_next/static/chunks/main.js", "/_next/image", "/favicon.ico"]) {
      expect(unstable_doesMiddlewareMatch({ config, url }), url).toBe(false);
    }
  });
});

describe("a parked site", () => {
  beforeEach(() => {
    vi.stubEnv("MAINTENANCE_MODE", "1");
    vi.stubEnv("MAINTENANCE_BYPASS_TOKEN", "owner-token");
  });

  it("rewrites every page to the notice, with the policy and its nonce", () => {
    for (const path of ["/", "/assess", "/admin", "/privacy"]) {
      const res = get(path);
      expect(isRewrite(res), path).toBe(true);
      expect(new URL(getRewrittenUrl(res)!).pathname, path).toBe("/maintenance");
      const nonce = nonceIn(policyOf(res));
      expect(nonce, path).toBeTruthy();
      expect(forwarded(res, "x-nonce"), path).toBe(nonce);
      expect(forwarded(res, "content-security-policy"), path).toBe(policyOf(res));
      expect(res.headers.get("cache-control"), path).toBe("no-store");
      expect(res.headers.get("x-robots-tag"), path).toBe("noindex");
    }
  });

  it("serves the notice's own address under the policy too", () => {
    const res = get("/maintenance");
    expect(isRewrite(res)).toBe(false);
    expect(nonceIn(policyOf(res))).toBeTruthy();
  });

  it("answers API calls with a 503, except the health check", async () => {
    const res = proxy(new NextRequest(`${SITE}/api/assess`, { method: "POST", headers: { origin: SITE } }));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ maintenance: true });
    expect(get("/api/health").status).toBe(200);
  });

  it("lets the owner through with the token, then the cookie, under the policy", () => {
    const granted = get("/assess?bypass=owner-token");
    expect(granted.status).toBe(307);
    expect(granted.headers.get("location")).toBe(`${SITE}/assess`);
    expect(granted.headers.get("set-cookie")).toContain("evaluator_maintenance_bypass=owner-token");

    const through = get("/assess", { cookie: "evaluator_maintenance_bypass=owner-token" });
    expect(isRewrite(through)).toBe(false);
    expect(nonceIn(policyOf(through))).toBeTruthy();

    const wrong = get("/assess?bypass=guess");
    expect(isRewrite(wrong)).toBe(true);
    expect(wrong.headers.get("set-cookie")).toBeNull();
  });
});

// The page policy: what it allows, and that nothing configured can widen it
// by accident.

import { describe, expect, it } from "vitest";
import { buildPagePolicy, makeNonce, nonceIn, originOf, STATIC_POLICY } from "./csp";

const base = { nonce: "abc123", development: false, https: true, connect: [] };

describe("makeNonce", () => {
  it("is 128 random bits as base64, new every time", () => {
    const nonces = new Set(Array.from({ length: 200 }, makeNonce));
    expect(nonces.size).toBe(200);
    for (const nonce of nonces) {
      expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
      expect(atob(nonce)).toHaveLength(16);
    }
  });
});

describe("buildPagePolicy", () => {
  it("lets only scripts with the nonce run, and nothing from another site", () => {
    const policy = buildPagePolicy(base);
    expect(policy.split("; ")).toEqual([
      "default-src 'self'",
      "script-src 'self' 'nonce-abc123' 'strict-dynamic'",
      "style-src 'self' 'nonce-abc123'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ]);
  });

  it("never allows inline code or eval on a build", () => {
    const policy = buildPagePolicy(base);
    expect(policy).not.toContain("unsafe-inline");
    expect(policy).not.toContain("unsafe-eval");
    expect(policy).not.toContain("*");
  });

  it("allows what next dev needs, in development only", () => {
    const policy = buildPagePolicy({ ...base, development: true });
    expect(policy).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-eval';");
    expect(policy).toContain("style-src 'self' 'unsafe-inline';");
  });

  it("holds the page to HTTPS only when the request came over it", () => {
    expect(buildPagePolicy({ ...base, https: false })).not.toContain("upgrade-insecure-requests");
  });

  it("adds the other origins the page calls to connect-src and nowhere else", () => {
    const policy = buildPagePolicy({ ...base, connect: ["https://o1.ingest.sentry.io", "https://ref.supabase.co"] });
    expect(policy).toContain("connect-src 'self' https://o1.ingest.sentry.io https://ref.supabase.co;");
    expect(policy.split("https://ref.supabase.co")).toHaveLength(2);
  });

  it("gives back its nonce the way Next.js reads it", () => {
    const nonce = makeNonce();
    expect(nonceIn(buildPagePolicy({ ...base, nonce }))).toBe(nonce);
    expect(nonceIn(STATIC_POLICY)).toBeNull();
  });
});

describe("originOf", () => {
  it("keeps only the origin of a web address", () => {
    expect(originOf("https://key@o1.ingest.us.sentry.io/4500")).toBe("https://o1.ingest.us.sentry.io");
    expect(originOf("https://ref.supabase.co/storage/v1")).toBe("https://ref.supabase.co");
    expect(originOf("http://127.0.0.1:54321")).toBe("http://127.0.0.1:54321");
  });

  it("is null for anything that could widen the policy", () => {
    for (const value of [undefined, "", "not a url", "*", "data:text/html,x", "javascript:alert(1)", "'unsafe-inline'", "https://"]) {
      expect(originOf(value), String(value)).toBeNull();
    }
  });
});

describe("the fixed policy", () => {
  it("lets nothing load, run or be framed", () => {
    expect(STATIC_POLICY).toBe("default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  });
});

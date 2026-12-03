import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const req = (headers: Record<string, string>, method = "POST") =>
  new Request("https://readiness.test/api/assess", { method, headers });

// getEnv() caches the parsed environment, so each test loads a fresh module.
async function load() {
  vi.resetModules();
  return import("./security");
}

beforeEach(() => {
  vi.stubEnv("ACCESS_CODE", "user-code-for-tests");
  vi.stubEnv("ADMIN_CODE", "admin-code-for-tests");
  vi.stubEnv("ALLOWED_ORIGINS", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("validateAccessCode", () => {
  it("requires a code", async () => {
    const { validateAccessCode } = await load();
    expect(validateAccessCode(req({})).valid).toBe(false);
  });

  it("tells a user code from an admin code", async () => {
    const { validateAccessCode } = await load();
    expect(validateAccessCode(req({ "x-access-code": "user-code-for-tests" }))).toEqual({ valid: true, role: "user" });
    expect(validateAccessCode(req({ "x-access-code": "admin-code-for-tests" }))).toEqual({ valid: true, role: "admin" });
  });

  it("refuses a user code where admin is required, and a wrong code", async () => {
    const { validateAccessCode } = await load();
    expect(validateAccessCode(req({ "x-access-code": "user-code-for-tests" }), "admin").valid).toBe(false);
    expect(validateAccessCode(req({ "x-access-code": "wrong" })).valid).toBe(false);
  });
});

describe("apiGuard", () => {
  const signedIn = (code: string) =>
    req({ host: "readiness.test", origin: "https://readiness.test", "x-access-code": code });

  it("answers 401 to a missing or no-longer-accepted code, so the browser asks to sign in again", async () => {
    const { apiGuard } = await load();
    for (const request of [signedIn("an-old-code"), req({ host: "readiness.test", origin: "https://readiness.test" })]) {
      const guard = await apiGuard(request, { rateLimitTier: "parseDocument", requireAuth: true });
      expect(guard.allowed).toBe(false);
      if (!guard.allowed) expect(guard.response.status).toBe(401);
    }
  });

  it("answers 403 to a valid code without the role", async () => {
    const { apiGuard } = await load();
    const guard = await apiGuard(signedIn("user-code-for-tests"), {
      rateLimitTier: "parseDocument",
      requireAuth: true,
      requiredRole: "admin",
    });
    expect(guard.allowed).toBe(false);
    if (!guard.allowed) expect(guard.response.status).toBe(403);
  });

  it("lets a valid code through", async () => {
    const { apiGuard } = await load();
    const guard = await apiGuard(signedIn("user-code-for-tests"), { rateLimitTier: "parseDocument", requireAuth: true });
    expect(guard).toMatchObject({ allowed: true, role: "user" });
  });
});

describe("validateOrigin", () => {
  it("lets GET through", async () => {
    const { validateOrigin } = await load();
    expect(validateOrigin(req({}, "GET"))).toBeNull();
  });

  it("allows a POST from the site itself", async () => {
    const { validateOrigin } = await load();
    expect(validateOrigin(req({ host: "readiness.test", origin: "https://readiness.test" }))).toBeNull();
  });

  it("blocks a POST from another site or with no origin at all", async () => {
    const { validateOrigin } = await load();
    expect(validateOrigin(req({ host: "readiness.test", origin: "https://evil.example" }))?.status).toBe(403);
    expect(validateOrigin(req({ host: "readiness.test" }))?.status).toBe(403);
  });
});

// /api/health must say when a configured service does not answer, not only
// whether its setting is present.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const services = vi.hoisted(() => ({
  ping: vi.fn(),
  dbResult: { error: null as null | { message: string }, count: 20 as number | null },
  dbHangs: false,
}));

vi.mock("@upstash/redis", () => ({
  Redis: class {
    ping = () => services.ping();
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => {
      const query = {
        select: () => query,
        not: () => query,
        abortSignal: () => (services.dbHangs ? new Promise(() => {}) : Promise.resolve(services.dbResult)),
      };
      return query;
    },
  }),
}));

const KEYS = {
  ANTHROPIC_API_KEY: "k",
  OPENAI_API_KEY: "k",
  ACCESS_CODE: "code",
  SUPABASE_URL: "https://example.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "k",
  UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
  UPSTASH_REDIS_REST_TOKEN: "k",
  MAINTENANCE_MODE: "",
};

async function health() {
  vi.resetModules();
  const { GET } = await import("@/app/api/health/route");
  const response = await GET();
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  for (const [k, v] of Object.entries(KEYS)) vi.stubEnv(k, v);
  vi.stubEnv("NODE_ENV", "test");
  services.ping.mockReset();
  services.dbResult = { error: null, count: 20 };
  services.dbHangs = false;
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("GET /api/health", () => {
  it("is ok when every configured service answers", async () => {
    services.ping.mockResolvedValue("PONG");
    const { status, body } = await health();
    expect(status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.services).toEqual({ database: "reachable", rate_limit_store: "reachable" });
    expect(body.knowledge_chapters).toBe(20);
    expect(body.unreachable).toEqual([]);
  });

  it("is degraded when the rate-limit store is configured but gone", async () => {
    services.ping.mockRejectedValue(new TypeError("fetch failed"));
    const { body } = await health();
    expect(body.status).toBe("degraded");
    expect(body.integrations.upstash).toBe(true);
    expect(body.services.rate_limit_store).toBe("unreachable");
    expect(body.unreachable).toEqual(["rate_limit_store"]);
  });

  it("is degraded when the database returns an error", async () => {
    services.ping.mockResolvedValue("PONG");
    services.dbResult = { error: { message: "relation missing" }, count: null };
    const { body } = await health();
    expect(body.status).toBe("degraded");
    expect(body.services.database).toBe("unreachable");
  });

  it("does not wait long on a database that never answers", async () => {
    services.ping.mockResolvedValue("PONG");
    services.dbHangs = true;
    // Load the route on the real clock first. Loading it under the fake clock
    // counted import time as waiting time, and failed on a slow CI machine.
    vi.resetModules();
    const { GET } = await import("@/app/api/health/route");
    const { PROBE_TIMEOUT_MS } = await import("@/lib/service-checks");
    vi.useFakeTimers();
    let settled = false;
    const pending = GET().finally(() => (settled = true));
    let advancedMs = 0;
    while (!settled && advancedMs < 10_000) {
      await vi.advanceTimersByTimeAsync(250);
      advancedMs += 250;
    }
    const body = await (await pending).json();
    expect(body.services.database).toBe("unreachable");
    // The probe gives up 250 ms after its own timeout.
    expect(advancedMs).toBeLessThanOrEqual(PROBE_TIMEOUT_MS + 250);
  });

  it("does not count a service that is not set up as down", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const { body } = await health();
    expect(body.services.rate_limit_store).toBe("not configured");
    expect(body.status).toBe("ok");
    expect(body.rate_limit).toMatchObject({ backend: "memory", upstashConfigured: false });
    expect(services.ping).not.toHaveBeenCalled();
  });

  it("is ok on your own computer with only the two settings a report needs", async () => {
    for (const key of ["OPENAI_API_KEY", "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) {
      vi.stubEnv(key, "");
    }
    const { body } = await health();
    expect(body.status).toBe("ok");
    expect(body.missing_required).toEqual([]);
    expect(body.missing_to_deploy).toEqual(["openai", "supabase"]);
    expect(body.services.database).toBe("not configured");
  });

  it("is degraded when a report cannot run", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    services.ping.mockResolvedValue("PONG");
    const { body } = await health();
    expect(body.status).toBe("degraded");
    expect(body.missing_required).toEqual(["anthropic"]);
    expect(body.missing_to_deploy).toEqual([]);
  });

  it("never shows addresses or keys", async () => {
    services.ping.mockResolvedValue("PONG");
    const { body } = await health();
    const text = JSON.stringify(body);
    expect(text).not.toContain("example.upstash.io");
    expect(text).not.toContain("example.supabase.co");
  });
});

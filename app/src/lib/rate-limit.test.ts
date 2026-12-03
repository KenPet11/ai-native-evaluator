// A dead or slow Upstash database must not slow down the app: the check gives
// up within a second, the in-memory limiter answers, and Upstash is left alone
// for a while.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const upstash = vi.hoisted(() => ({
  limit: vi.fn(),
  redisOptions: [] as Record<string, unknown>[],
  ratelimitOptions: [] as Record<string, unknown>[],
}));

vi.mock("@upstash/redis", () => ({
  Redis: class {
    constructor(options: Record<string, unknown>) {
      upstash.redisOptions.push(options);
    }
  },
}));

vi.mock("@upstash/ratelimit", () => {
  class Ratelimit {
    static slidingWindow = () => "sliding-window";
    constructor(options: Record<string, unknown>) {
      upstash.ratelimitOptions.push(options);
    }
    limit = (key: string) => upstash.limit(key);
  }
  return { Ratelimit };
});

type RateLimitModule = typeof import("./rate-limit");
let rl: RateLimitModule;
const { UPSTASH_COOLDOWN_MS, UPSTASH_TIMEOUT_MS } = await import("./rate-limit");
const checkRateLimit: RateLimitModule["checkRateLimit"] = (...a) => rl.checkRateLimit(...a);
const getRateLimitBackendStatus = () => rl.getRateLimitBackendStatus();

/** getEnv() caches the environment, so each setting change loads fresh modules. */
async function load() {
  vi.resetModules();
  rl = await import("./rate-limit");
}

beforeEach(async () => {
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
  vi.stubEnv("NODE_ENV", "test");
  vi.spyOn(console, "warn").mockImplementation(() => {});
  upstash.limit.mockReset();
  upstash.redisOptions.length = 0;
  upstash.ratelimitOptions.length = 0;
  await load();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const ok = { success: true, limit: 10, remaining: 9, reset: 0 };

describe("checkRateLimit with Upstash", () => {
  it("uses Upstash when it answers, with no retries and a short abort", async () => {
    upstash.limit.mockResolvedValue(ok);
    expect(await checkRateLimit("ip-1", "auth")).toEqual(ok);
    expect(upstash.redisOptions[0]).toMatchObject({ retry: false });
    const signal = (upstash.redisOptions[0].signal as () => AbortSignal)();
    expect(signal).toBeInstanceOf(AbortSignal);
    // Upstash's own timeout would let every request through; it is off.
    expect(upstash.ratelimitOptions[0]).toMatchObject({ timeout: 0 });
    expect(getRateLimitBackendStatus()).toMatchObject({ backend: "upstash", upstashLastFailure: null });
  });

  it("falls back at once when Upstash fails, and leaves it alone during the cooldown", async () => {
    upstash.limit.mockRejectedValue(Object.assign(new Error("fetch failed for https://secret-db.upstash.io"), { name: "TypeError" }));
    const first = await checkRateLimit("ip-2", "auth");
    expect(first.success).toBe(true);
    expect(upstash.limit).toHaveBeenCalledTimes(1);

    await checkRateLimit("ip-2", "auth");
    await checkRateLimit("ip-3", "assess");
    expect(upstash.limit).toHaveBeenCalledTimes(1);
    expect(getRateLimitBackendStatus()).toMatchObject({ backend: "memory", upstashConfigured: true });
    expect(getRateLimitBackendStatus().upstashLastFailure).not.toBeNull();

    // The log line names the error type only, never the message or address.
    const logged = vi.mocked(console.warn).mock.calls.flat().join(" ");
    expect(logged).toContain("TypeError");
    expect(logged).not.toContain("secret-db");
  });

  it("tries Upstash again after the cooldown", async () => {
    vi.useFakeTimers();
    upstash.limit.mockRejectedValueOnce(new Error("down")).mockResolvedValue(ok);
    await checkRateLimit("ip-4", "auth");
    vi.setSystemTime(Date.now() + UPSTASH_COOLDOWN_MS + 1);
    expect(await checkRateLimit("ip-4", "auth")).toEqual(ok);
    expect(upstash.limit).toHaveBeenCalledTimes(2);
  });

  it("gives up on an Upstash that never answers within about a second", async () => {
    vi.useFakeTimers();
    upstash.limit.mockReturnValue(new Promise(() => {}));
    const pending = checkRateLimit("ip-5", "auth");
    await vi.advanceTimersByTimeAsync(UPSTASH_TIMEOUT_MS + 250);
    const result = await pending;
    expect(result.success).toBe(true);
    expect(getRateLimitBackendStatus().backend).toBe("memory");
  });

  it("still limits in memory while Upstash is down", async () => {
    upstash.limit.mockRejectedValue(new Error("down"));
    const results = [];
    // Outside production the auth limit is 1,000 a minute.
    for (let i = 0; i < 1001; i++) results.push(await checkRateLimit("ip-6", "auth"));
    expect(results.slice(0, 1000).every((r) => r.success)).toBe(true);
    expect(results[1000].success).toBe(false);
  });
});

describe("checkRateLimit without Upstash", () => {
  it("uses the in-memory limiter and says so", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    await load();
    expect((await checkRateLimit("ip-7", "auth")).success).toBe(true);
    expect(upstash.limit).not.toHaveBeenCalled();
    expect(getRateLimitBackendStatus()).toEqual({ backend: "memory", upstashConfigured: false, upstashLastFailure: null });
  });
});

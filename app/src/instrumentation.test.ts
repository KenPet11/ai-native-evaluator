// Sentry on the server starts only when it has somewhere to send reports.

import { afterEach, describe, expect, it, vi } from "vitest";

const started = vi.hoisted(() => vi.fn());
vi.mock("../sentry.server.config", () => {
  started("server");
  return {};
});
vi.mock("../sentry.edge.config", () => {
  started("edge");
  return {};
});
vi.mock("@sentry/nextjs", () => ({ captureRequestError: vi.fn() }));

async function register(env: Record<string, string>) {
  vi.resetModules();
  started.mockClear();
  vi.stubEnv("SENTRY_DSN", "");
  vi.stubEnv("NEXT_RUNTIME", "");
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  await (await import("./instrumentation")).register();
  return started.mock.calls.map((call) => call[0]);
}

afterEach(() => vi.unstubAllEnvs());

describe("register", () => {
  it("starts nothing while SENTRY_DSN is not set", async () => {
    expect(await register({ NEXT_RUNTIME: "nodejs" })).toEqual([]);
    expect(await register({ NEXT_RUNTIME: "edge" })).toEqual([]);
  });

  it("starts the runtime's own Sentry once it is set", async () => {
    const dsn = "https://key@o1.ingest.sentry.io/42";
    expect(await register({ SENTRY_DSN: dsn, NEXT_RUNTIME: "nodejs" })).toEqual(["server"]);
    expect(await register({ SENTRY_DSN: dsn, NEXT_RUNTIME: "edge" })).toEqual(["edge"]);
  });
});

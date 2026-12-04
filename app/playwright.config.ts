// Browser tests of the app, against the production build.
//
// Runs the production build (`npm run build` first) with a test access code
// and placeholder keys. It spends nothing: the tests answer /api/assess,
// /api/judge and the admin routes themselves, so no model, search service or
// database is ever reached.
//
// Two servers run from the one build: the app, and the same app parked
// (maintenance mode), which e2e/security.spec.ts uses.
//
// Usage, from app/:   npm run build && npm run test:e2e

import { defineConfig, devices } from "@playwright/test";

export const E2E_ACCESS_CODE = "e2e-access-code";
export const E2E_ADMIN_CODE = "e2e-admin-code";
export const E2E_BYPASS_TOKEN = "e2e-bypass-token";
const PORT = 3100;
const PARKED_PORT = 3101;
export const PARKED_URL = `http://localhost:${PARKED_PORT}`;
// Where the app believes its database is. Nothing listens there: the one call a
// browser makes to it (a knowledge upload) is answered by the test.
export const E2E_DATABASE_URL = "http://127.0.0.1:9";

const SERVER_ENV = {
  ACCESS_CODE: E2E_ACCESS_CODE,
  ADMIN_CODE: E2E_ADMIN_CODE,
  // The production build refuses to start without these. They are
  // placeholders: the test never lets a request reach a provider.
  ANTHROPIC_API_KEY: "e2e-placeholder",
  OPENAI_API_KEY: "e2e-placeholder",
  SUPABASE_URL: E2E_DATABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY: "e2e-placeholder",
  // Set here so a local app/.env.local cannot switch these on.
  TAVILY_API_KEY: "",
  UPSTASH_REDIS_REST_URL: "",
  UPSTASH_REDIS_REST_TOKEN: "",
  SENTRY_DSN: "",
  NEXT_PUBLIC_SENTRY_DSN: "",
  RECORD_RUNS_OUTSIDE_PRODUCTION: "",
  MAINTENANCE_MODE: "",
  MAINTENANCE_BYPASS_TOKEN: "",
  NEXT_TELEMETRY_DISABLED: "1",
};

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: SERVER_ENV,
    },
    {
      // The same build, parked. /api/health is the one route it still answers.
      command: `npx next start -p ${PARKED_PORT}`,
      url: `${PARKED_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { ...SERVER_ENV, MAINTENANCE_MODE: "1", MAINTENANCE_BYPASS_TOKEN: E2E_BYPASS_TOKEN },
    },
  ],
});

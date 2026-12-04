// Browser tests of the app, against the production build.
//
// Runs the production build (`npm run build` first) with a test access code
// and placeholder keys. It spends nothing: the tests answer /api/assess,
// /api/judge and the admin routes themselves, so no model, search service or
// database is ever reached.
//
// Usage, from app/:   npm run build && npm run test:e2e

import { defineConfig, devices } from "@playwright/test";

export const E2E_ACCESS_CODE = "e2e-access-code";
export const E2E_ADMIN_CODE = "e2e-admin-code";
const PORT = 3100;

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
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ACCESS_CODE: E2E_ACCESS_CODE,
      ADMIN_CODE: E2E_ADMIN_CODE,
      // The production build refuses to start without these. They are
      // placeholders: the test never lets a request reach a provider.
      ANTHROPIC_API_KEY: "e2e-placeholder",
      OPENAI_API_KEY: "e2e-placeholder",
      SUPABASE_URL: "http://127.0.0.1:9",
      SUPABASE_SERVICE_ROLE_KEY: "e2e-placeholder",
      // Set here so a local app/.env.local cannot switch these on.
      TAVILY_API_KEY: "",
      UPSTASH_REDIS_REST_URL: "",
      UPSTASH_REDIS_REST_TOKEN: "",
      SENTRY_DSN: "",
      NEXT_PUBLIC_SENTRY_DSN: "",
      RECORD_RUNS_OUTSIDE_PRODUCTION: "",
      MAINTENANCE_MODE: "",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
});

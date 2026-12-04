// Central environment variable validation.
//
// Why this exists: optional keys (TAVILY_API_KEY, UPSTASH_*, ADMIN_CODE, etc.)
// used to be scattered across route handlers as silent `if (!process.env.X)`
// guards. When a key went missing — as TAVILY_API_KEY did at launch — the
// feature it gated (supplementary research) would silently no-op with no
// error, no warning, and no signal in logs. Entire features were inert in
// production for weeks without detection.
//
// This module fixes that class of bug by:
//   1. Parsing all known env vars through a Zod schema (typed + validated)
//   2. Throwing on first access in production if required keys are missing
//   3. Emitting a loud, one-time console warning for each missing optional
//      key, naming the feature that is disabled and the user-visible impact
//   4. Exporting `getIntegrationStatus()` for the /api/health endpoint
//
// Lazy init: validation runs on first `getEnv()` call, not at module import,
// so local `next build` without full env doesn't break. Warnings are cached
// so they fire once per server process, not once per request.
//
// Edge runtime: this module is Node-only (uses console.warn/throw patterns
// that assume server context). The edge proxy at src/proxy.ts continues to
// access process.env directly to avoid cross-runtime complications.

import { z } from "zod";

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  // --- Required for the core assessment flow ---
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  OPENAI_API_KEY: z.string().min(1).optional(),
  ACCESS_CODE: z.string().min(1).optional(),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),

  // --- Optional: feature degrades gracefully if absent ---
  TAVILY_API_KEY: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
  ADMIN_CODE: z.string().min(1).optional(),
  ALLOWED_ORIGINS: z.string().optional(),
  SENTRY_DSN: z.string().optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().optional(),

  // --- Where run data may be saved (see isRunRecordingEnabled) ---
  // VERCEL_ENV is set by Vercel: "production", "preview" or "development".
  VERCEL_ENV: z.string().optional(),
  RECORD_RUNS_OUTSIDE_PRODUCTION: z.string().optional(),

  // --- Maintenance mode ---
  // Enforced in src/proxy.ts, which reads process.env directly. Declared here
  // so the value is validated, typed, and visible on /api/health rather than
  // being an undocumented magic string.
  MAINTENANCE_MODE: z.string().optional(),
  MAINTENANCE_BYPASS_TOKEN: z.string().min(16).optional(),
});

export type Env = z.infer<typeof envSchema>;

// Keys that must be present in production. In development they warn but
// don't throw, so `next build` and local exploration work without full env.
const REQUIRED_IN_PROD = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "ACCESS_CODE",
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
] as const satisfies ReadonlyArray<keyof Env>;

// Keys that are optional but whose absence disables a real feature. Each
// entry explains what gets disabled so the operator sees the blast radius
// at a glance in logs.
const OPTIONAL_FEATURES: ReadonlyArray<{
  key: keyof Env;
  feature: string;
  impact: string;
}> = [
  {
    key: "TAVILY_API_KEY",
    feature: "web searches on the venture's market (Tavily)",
    impact:
      "reports are written without market searches",
  },
  {
    key: "UPSTASH_REDIS_REST_URL",
    feature: "distributed rate limiting (Upstash Redis)",
    impact:
      "rate limits fall back to per-instance in-memory, not effective across serverless instances",
  },
  {
    key: "ADMIN_CODE",
    feature: "admin access",
    impact: "the admin dashboard and test runner are inaccessible",
  },
  {
    key: "SENTRY_DSN",
    feature: "error reporting (Sentry)",
    impact: "runtime errors are logged to console only, not aggregated",
  },
];

// ---------------------------------------------------------------------------
// Where run data may be saved
// ---------------------------------------------------------------------------

/**
 * Only the live deployment saves usage events and quality-check rows. A laptop
 * or a preview deployment often holds the same database keys, and its test runs
 * would otherwise sit among real people's rows with nothing to tell them apart.
 * RECORD_RUNS_OUTSIDE_PRODUCTION=1 opts in, for a test database of your own.
 */
function allowsRunRecording(e: Env): boolean {
  const optedIn = e.RECORD_RUNS_OUTSIDE_PRODUCTION;
  return e.VERCEL_ENV === "production" || optedIn === "1" || optedIn === "true";
}

function hasDatabase(e: Env): boolean {
  return Boolean(e.SUPABASE_URL && e.SUPABASE_SERVICE_ROLE_KEY);
}

// ---------------------------------------------------------------------------
// Lazy-init + one-time warnings
// ---------------------------------------------------------------------------

let _cached: Env | null = null;
let _warnedOnce = false;

function parseEnv(): Env {
  // Treat empty strings ("") as missing. This matters because `.env.local`
  // entries like `TAVILY_API_KEY=` produce empty strings, not undefined, and
  // we want them to flow through the "missing key" path (feature-disabled
  // warning) rather than fail a `.min(1)` validation and crash the server.
  const cleaned: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(process.env)) {
    cleaned[k] = v === "" ? undefined : v;
  }

  const result = envSchema.safeParse(cleaned);
  if (!result.success) {
    // The schema is all-optional apart from NODE_ENV's enum, so this should
    // only fire on malformed values (e.g. SUPABASE_URL isn't a valid URL).
    throw new Error(
      `[env] Invalid environment configuration: ${result.error.issues
        .map((i) => `${i.path.join(".")}: ${i.message}`)
        .join("; ")}`
    );
  }
  return result.data;
}

function warnOrThrow(e: Env): void {
  if (_warnedOnce) return;
  _warnedOnce = true;

  const isProd = e.NODE_ENV === "production";
  const missingRequired = REQUIRED_IN_PROD.filter((k) => !e[k]);

  if (missingRequired.length > 0) {
    const msg = `[env] Not set: ${missingRequired.join(", ")}.`;
    if (isProd) {
      // In production, fail loud. getEnv() throws, route handlers return
      // 500s, and the problem shows up in Vercel logs and Sentry immediately.
      throw new Error(`${msg} A deployment needs every one of them: add them to the host's environment variables.`);
    } else {
      console.warn(
        `${msg} On your own computer the app runs what it can without them ` +
          "(the README's services table says what each adds); a deployment refuses to start."
      );
    }
  }

  // Say it once, so an empty admin dashboard is never a mystery.
  if (hasDatabase(e) && !allowsRunRecording(e)) {
    console.warn(
      "[env] Reports are NOT being saved, so no quality check runs: this is not " +
        "the live deployment (VERCEL_ENV is not \"production\"). To save them from " +
        "your own computer, see app/README.md, \"Run it\", step 7."
    );
  }

  // Optional features — always warn when missing, regardless of env. A
  // developer running locally should still see "Tavily disabled" so they
  // don't get confused by reports that look shorter than production's.
  for (const { key, feature, impact } of OPTIONAL_FEATURES) {
    if (!e[key]) {
      console.warn(
        `[env] ${String(key)} is not set — ${feature} is DISABLED. ` +
          `Impact: ${impact}.`
      );
    }
  }
}

/**
 * Returns the validated environment. First call parses + validates + emits
 * startup warnings; subsequent calls return the cached result.
 *
 * Throws in production if a required key is missing. Call sites in route
 * handlers will propagate this as a 500 response, which is the correct
 * behavior — a misconfigured server should not silently serve degraded
 * assessments.
 */
export function getEnv(): Env {
  if (!_cached) {
    _cached = parseEnv();
    warnOrThrow(_cached);
  }
  return _cached;
}

/**
 * Whether this process saves run data: a database is configured and this is
 * either the live deployment or one that opted in. Every write of usage events
 * or quality-check rows asks this first.
 */
export function isRunRecordingEnabled(): boolean {
  const e = getEnv();
  return hasDatabase(e) && allowsRunRecording(e);
}

// ---------------------------------------------------------------------------
// Which integrations are set up (used by /api/health)
// ---------------------------------------------------------------------------

export interface IntegrationStatus {
  anthropic: boolean;
  openai: boolean;
  tavily: boolean;
  supabase: boolean;
  upstash: boolean;
  sentry: boolean;
  admin: boolean;
  accessCode: boolean;
}

/**
 * Boolean presence map of every integration we care about. Used by the
 * /api/health endpoint for a post-deploy sanity check.
 *
 * Returns booleans only — never leak key values or even lengths.
 */
export function getIntegrationStatus(): IntegrationStatus {
  const e = getEnv();
  return {
    anthropic: Boolean(e.ANTHROPIC_API_KEY),
    openai: Boolean(e.OPENAI_API_KEY),
    tavily: Boolean(e.TAVILY_API_KEY),
    supabase: Boolean(e.SUPABASE_URL && e.SUPABASE_SERVICE_ROLE_KEY),
    upstash: Boolean(e.UPSTASH_REDIS_REST_URL && e.UPSTASH_REDIS_REST_TOKEN),
    sentry: Boolean(e.SENTRY_DSN || e.NEXT_PUBLIC_SENTRY_DSN),
    admin: Boolean(e.ADMIN_CODE),
    accessCode: Boolean(e.ACCESS_CODE),
  };
}

// ---------------------------------------------------------------------------
// Maintenance mode
// ---------------------------------------------------------------------------

export interface MaintenanceStatus {
  /** Whether the site is currently parked. */
  enabled: boolean;
  /**
   * Whether a bypass token is configured. If maintenance is on and this is
   * false, nobody — including the operator — can reach the app. That is a
   * valid choice, but it should be a deliberate one, so surface it.
   */
  bypassConfigured: boolean;
}

/**
 * Maintenance state as reported by /api/health.
 *
 * This is the post-deploy confirmation that the MAINTENANCE_MODE flag actually
 * took effect. /api/health is exempted from the maintenance block in
 * src/proxy.ts precisely so this stays checkable while parked.
 *
 * Source of truth for enforcement is src/proxy.ts, which reads process.env
 * directly. The two must agree on which values count as "on" — "1" and "true".
 */
export function getMaintenanceStatus(): MaintenanceStatus {
  const e = getEnv();
  return {
    enabled: e.MAINTENANCE_MODE === "1" || e.MAINTENANCE_MODE === "true",
    bypassConfigured: Boolean(e.MAINTENANCE_BYPASS_TOKEN),
  };
}

/**
 * What a report needs on any computer: without either, nothing runs, and
 * /api/health reports "degraded".
 */
export const REQUIRED_TO_RUN = [
  "anthropic",
  "accessCode",
] as const satisfies ReadonlyArray<keyof IntegrationStatus>;

/**
 * What a deployment needs as well, for the knowledge base, saved results and
 * the quality check (REQUIRED_IN_PROD above: a production server refuses to
 * start without them). On your own computer /api/health lists them under
 * "missing_to_deploy" and still reports "ok".
 */
export const REQUIRED_TO_DEPLOY = [
  "openai",
  "supabase",
] as const satisfies ReadonlyArray<keyof IntegrationStatus>;

// GET /api/health — a check, after each deploy, that the services are set up.
//
// Returns a boolean map of configured integrations so a missing key shows
// up immediately rather than silently disabling a feature in production
// (which is what happened to TAVILY_API_KEY at launch).
//
// No secrets are leaked: only presence booleans, service states and the
// environment name. Key values, lengths, and URLs are never exposed.
//
// "integrations" says which settings are present. "services" says whether
// the database and the rate-limit store actually answer (src/lib/
// service-checks.ts): a present setting can point at a service that no longer
// exists. A configured service that does not answer makes the status
// "degraded".
//
// No auth required — this endpoint is safe to hit from uptime monitors.
// No rate limit either: GETs bypass the edge origin check anyway, and the
// response is trivial (a few dozen bytes).

import { NextResponse } from "next/server";
import { getRateLimitBackendStatus } from "@/lib/rate-limit";
import { checkServices } from "@/lib/service-checks";
import {
  getEnv,
  getIntegrationStatus,
  getMaintenanceStatus,
  isRunRecordingEnabled,
  REQUIRED_TO_DEPLOY,
  REQUIRED_TO_RUN,
} from "@/lib/env";

// Always evaluate at request time so the response reflects current env state,
// not a build-time snapshot.
export const dynamic = "force-dynamic";

export async function GET() {
  // Wrap in try/catch so a missing required env var in production (getEnv()
  // throws) still yields a structured response instead of an opaque 500.
  // The status explicitly reports "unconfigured" in that case.
  try {
    const env = getEnv();
    const integrations = getIntegrationStatus();
    const maintenance = getMaintenanceStatus();

    // A report needs two settings anywhere. A deployment needs two more, and
    // refuses to start without them (getEnv() above throws), so on your own
    // computer they are listed apart and are not a fault.
    const isDeployment = env.NODE_ENV === "production";
    const missingToDeploy = REQUIRED_TO_DEPLOY.filter((k) => !integrations[k]);
    const missing = [...REQUIRED_TO_RUN.filter((k) => !integrations[k]), ...(isDeployment ? missingToDeploy : [])];
    const { states: services, knowledgeChapters } = await checkServices();
    const unreachable = Object.entries(services)
      .filter(([, state]) => state === "unreachable")
      .map(([name]) => name);
    const status: "ok" | "degraded" | "maintenance" = maintenance.enabled
      ? "maintenance"
      : missing.length === 0 && unreachable.length === 0
        ? "ok"
        : "degraded";

    return NextResponse.json(
      {
        status,
        environment: env.NODE_ENV,
        maintenance,
        integrations,
        services,
        unreachable,
        // The Companion's chapters in the knowledge base: 0 until npm run kb:load.
        knowledge_chapters: knowledgeChapters,
        // Which limiter this server instance is using: "memory" when Upstash
        // is not configured or failed in the last minute.
        rate_limit: getRateLimitBackendStatus(),
        // Must be true on the live site, false everywhere else.
        records_runs: isRunRecordingEnabled(),
        missing_required: missing,
        // On your own computer: what a deployment will also need.
        missing_to_deploy: isDeployment ? [] : missingToDeploy,
        timestamp: new Date().toISOString(),
      },
      {
        // Always 200 — "degraded" is useful information, not an error. An
        // actual 5xx from this endpoint means the handler itself failed.
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (err) {
    // getEnv() throws in production when required env vars are missing. That
    // is itself the signal we want this endpoint to surface.
    return NextResponse.json(
      {
        status: "unconfigured",
        error: err instanceof Error ? err.message : "Unknown configuration error",
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

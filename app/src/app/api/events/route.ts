// POST /api/events — anonymous telemetry endpoint.
//
// Accepts a batch of events (up to 20 per request) keyed by the anonymous
// session UUID from the `x-session-id` header. Writes to the Supabase
// `events` table. NO user input content or generated report text is ever
// accepted here — the Zod schema enforces shallow metadata with scalar
// values only. See production_architecture.md for the privacy model.

import { NextRequest, NextResponse } from "next/server";
import { apiGuard } from "@/lib/security";
import { parseBody, eventsRequestSchema } from "@/lib/schemas";
import { getSupabase } from "@/lib/supabase";
import { isRunRecordingEnabled } from "@/lib/env";
import {
  getSessionIdFromRequest,
  getIpCountry,
  parseUserAgentFamily,
} from "@/lib/event-log";

export const maxDuration = 10;

export async function POST(request: NextRequest) {
  // Security: rate limit (default tier) + auth + origin check.
  // Events fire frequently during an assessment (per-step transitions),
  // but the default 60/min limit is more than enough for normal use and
  // still bounds abuse.
  const guard = await apiGuard(request, {
    rateLimitTier: "default",
    requireAuth: true,
  });
  if (!guard.allowed) return guard.response;

  const sessionId = getSessionIdFromRequest(request);
  if (!sessionId) {
    return NextResponse.json(
      { error: "Missing or invalid x-session-id header." },
      { status: 400, headers: guard.rateLimitHeaders }
    );
  }

  const parsed = await parseBody(request, eventsRequestSchema);
  if (parsed instanceof Response) return parsed;

  // Without a database, or on a run that is not allowed to record (local and
  // preview runs), accept the request but skip the write so the client UX stays
  // functional. getEnv() warns once about either case.
  if (!isRunRecordingEnabled()) {
    return NextResponse.json(
      { ok: true, stored: 0, skipped: parsed.events.length },
      { status: 200, headers: guard.rateLimitHeaders }
    );
  }

  const userAgentFamily = parseUserAgentFamily(request);
  const ipCountry = getIpCountry(request);

  const rows = parsed.events.map((e) => ({
    session_id: sessionId,
    event_type: e.event_type,
    metadata: e.metadata ?? null,
    ip_country: ipCountry,
    user_agent_family: userAgentFamily,
  }));

  try {
    const supabase = getSupabase();
    const { error } = await supabase.from("events").insert(rows);
    if (error) {
      console.error("[events] Supabase insert failed:", error);
      return NextResponse.json(
        { error: "Failed to persist events." },
        { status: 500, headers: guard.rateLimitHeaders }
      );
    }
  } catch (err) {
    console.error("[events] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to persist events." },
      { status: 500, headers: guard.rateLimitHeaders }
    );
  }

  return NextResponse.json(
    { ok: true, stored: rows.length },
    { status: 200, headers: guard.rateLimitHeaders }
  );
}

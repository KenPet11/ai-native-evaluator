// Server-side helper for writing rows to the `events` table.
//
// This is a direct DB path used by server code (e.g. /api/assess, /api/judge)
// that needs to emit events with richer jsonb metadata than the public
// /api/events endpoint allows. The public endpoint constrains client-supplied
// metadata to shallow scalars as a defense-in-depth measure; server code has
// direct access and can include nested objects (e.g. raw engagement signals)
// when appropriate.
//
// Privacy rules still apply: never pass user assessment content here. Metadata
// should be behavioral metrics, counts, durations, model identifiers, and
// error codes — not inputs or generated text.

import { isRunRecordingEnabled } from "./env";
import { getSupabase } from "./supabase";

export interface EventLogRow {
  session_id: string;
  event_type: string;
  metadata?: Record<string, unknown> | null;
  ip_country?: string | null;
  user_agent_family?: string | null;
}

/**
 * Fire-and-forget event write. Logs on failure but never throws — callers
 * must not let telemetry failures break the user-facing flow.
 *
 * No-ops without a database, and on any run that is not allowed to record
 * (local and preview runs; see isRunRecordingEnabled).
 */
export async function logEvent(row: EventLogRow): Promise<void> {
  if (!isRunRecordingEnabled()) return;
  try {
    const supabase = getSupabase();
    const { error } = await supabase.from("events").insert({
      session_id: row.session_id,
      event_type: row.event_type,
      metadata: row.metadata ?? null,
      ip_country: row.ip_country ?? null,
      user_agent_family: row.user_agent_family ?? null,
    });
    if (error) {
      console.error("[event-log] insert failed:", error.message);
    }
  } catch (err) {
    console.error("[event-log] unexpected error:", err);
  }
}

/**
 * Extract the anonymous session UUID from a request header. Returns null if
 * missing or malformed. Mirrors the validation in /api/events so all code
 * paths enforce the same shape.
 */
export function getSessionIdFromRequest(request: Request): string | null {
  const raw = request.headers.get("x-session-id");
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 64) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return null;
  return trimmed;
}

/**
 * Extract user-agent family for telemetry. See /api/events/route.ts for the
 * (deliberately coarse) detection rules.
 */
export function parseUserAgentFamily(request: Request): string {
  const ua = request.headers.get("user-agent");
  if (!ua) return "Unknown";
  if (/Edg\//.test(ua)) return "Edge";
  if (/OPR\/|Opera/.test(ua)) return "Opera";
  if (/Firefox\//.test(ua)) return "Firefox";
  if (/Chrome\//.test(ua)) return "Chrome";
  if (/Safari\//.test(ua)) return "Safari";
  return "Unknown";
}

/**
 * Extract country code from Vercel's edge-injected headers. Null in local dev.
 */
export function getIpCountry(request: Request): string | null {
  return (
    request.headers.get("x-vercel-ip-country") ||
    request.headers.get("x-country") ||
    null
  );
}

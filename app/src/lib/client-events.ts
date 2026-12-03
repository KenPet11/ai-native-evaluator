"use client";

// Lightweight client-side helper for emitting telemetry events to /api/events.
//
// Fire-and-forget by design. Telemetry MUST NOT block or surface errors to
// the user — failures are logged to console only. The /api/events endpoint
// enforces a scalar-only metadata schema, so this helper accepts a narrow
// metadata type to fail at the call site rather than at the network boundary.

import { getOrCreateSessionId } from "./assessment-data";

export type ClientEventType =
  | "assessment_started"
  | "assessment_step_reached"
  | "assessment_completed"
  | "report_started"
  | "report_completed"
  | "report_error"
  | "judge_triggered"
  | "judge_completed"
  | "judge_error";

export type ScalarMetadata = Record<string, number | string | boolean | null>;

/**
 * Fire a single event to the /api/events endpoint. Never throws — errors
 * are logged but swallowed so telemetry can't break the user flow.
 */
export function emitClientEvent(
  eventType: ClientEventType,
  metadata?: ScalarMetadata
): void {
  if (typeof window === "undefined") return;
  const sessionId = getOrCreateSessionId();
  const accessCode = (() => {
    try {
      return localStorage.getItem("accessCode") || "";
    } catch {
      return "";
    }
  })();

  // Cap each event payload — defensive in case a caller passes a giant string
  // by mistake. The server will reject anyway, but failing fast on the client
  // surfaces bugs sooner.
  const meta: ScalarMetadata | undefined = metadata
    ? truncateMetadata(metadata)
    : undefined;

  const body = JSON.stringify({
    events: [
      {
        event_type: eventType,
        metadata: meta,
      },
    ],
  });

  // Use keepalive so events fired right before a navigation still go out.
  fetch("/api/events", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-access-code": accessCode,
      "x-session-id": sessionId,
    },
    body,
    keepalive: true,
  }).catch((err) => {
    console.warn("[client-events] emit failed:", err);
  });
}

function truncateMetadata(meta: ScalarMetadata): ScalarMetadata {
  const out: ScalarMetadata = {};
  for (const [k, v] of Object.entries(meta)) {
    if (typeof v === "string" && v.length > 120) {
      out[k] = v.slice(0, 120);
    } else {
      out[k] = v;
    }
  }
  return out;
}

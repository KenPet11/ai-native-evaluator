// Zod schemas for all API route request bodies.
// Use these to parse and validate incoming data — catches malformed payloads
// early with clear error messages, and provides type inference.

import { z } from "zod";

// ============================================================
// API ROUTE SCHEMAS
// ============================================================

// POST /api/auth
export const authRequestSchema = z.object({
  accessCode: z.string().min(1).max(200),
});

// POST /api/events — anonymous telemetry.
// IMPORTANT: event metadata must only contain counts, durations, and error
// codes. It must never contain user input content, organization identifiers,
// or generated report text. The schema enforces a shallow object with scalar
// values to make accidental content leakage much harder.
export const ALLOWED_EVENT_TYPES = [
  "assessment_started",
  "assessment_step_reached",
  "assessment_completed",
  "assessment_error",
  "report_started",
  "report_completed",
  "report_error",
  "judge_triggered",
  "judge_completed",
  "judge_error",
] as const;
export type AllowedEventType = (typeof ALLOWED_EVENT_TYPES)[number];

// Metadata values are restricted to scalars plus short string enums.
// Arbitrary nested objects and long strings are rejected to keep this path
// from accidentally becoming a content side-channel.
const metadataValueSchema = z.union([
  z.number().finite(),
  z.boolean(),
  z.string().max(120),
  z.null(),
]);

export const eventSchema = z.object({
  event_type: z.enum(ALLOWED_EVENT_TYPES),
  metadata: z.record(z.string().max(60), metadataValueSchema).optional(),
});

export const eventsRequestSchema = z.object({
  events: z.array(eventSchema).min(1).max(20),
});

// POST /api/parse-document handles FormData, not JSON, so no Zod schema here —
// validation happens in the route handler (file type, size).

// ============================================================
// HELPERS
// ============================================================

/**
 * Parse a request body with a Zod schema, returning either the validated data
 * or a Response object with a 400 error. Use like:
 *
 *   const parsed = await parseBody(request, schema);
 *   if (parsed instanceof Response) return parsed;
 *   const data = parsed;
 */
export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<T | Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid JSON body." }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  const result = schema.safeParse(body);
  if (!result.success) {
    return new Response(
      JSON.stringify({
        error: "Invalid request body.",
        issues: result.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  return result.data;
}

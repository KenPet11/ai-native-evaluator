// Zod schemas for all API route request bodies.
// Use these to parse and validate incoming data — catches malformed payloads
// early with clear error messages, and provides type inference.

import { z } from "zod";
import { LIMITS, type Answers } from "./assessment-data";
import { evaluationReportSchema } from "./report";
import { DIMENSION_IDS, allTests, type DimensionId } from "./standard";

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

// POST /api/assess — the founder's answers (assessment-data.ts), within the
// form's limits. Unknown fields and unknown test ids are refused.
const KNOWN_TEST_IDS = new Set(allTests().map((t) => t.id));

const dimensionAnswersSchema = z
  .object({
    reads: z
      .record(z.string(), z.enum(["yes", "no", "not_sure"]))
      .refine((reads) => Object.keys(reads).every((id) => KNOWN_TEST_IDS.has(id)), "Unknown test id."),
    runsToday: z.string().max(LIMITS.runsToday),
    documentText: z.string().max(LIMITS.documentText),
  })
  .strict();

export const answersSchema = z
  .object({
    venture: z
      .object({
        name: z.string().max(LIMITS.name).refine((name) => name.trim().length > 0, "The venture needs a name."),
        oneLine: z.string().max(LIMITS.line),
        serves: z.string().max(LIMITS.line),
        stage: z.enum(["", "idea", "building", "selling"]),
        teamSize: z.enum(["", "1", "2-5", "6-20", "21+"]),
        builtWithAgents: z.enum(["", "yes", "no"]),
        competitors: z.string().max(LIMITS.competitors),
      })
      .strict(),
    dimensions: z
      .object(
        Object.fromEntries(DIMENSION_IDS.map((id) => [id, dimensionAnswersSchema])) as Record<
          DimensionId,
          typeof dimensionAnswersSchema
        >
      )
      .strict(),
  })
  .strict() satisfies z.ZodType<Answers>;

export const assessRequestSchema = z.object({ answers: answersSchema }).strict();

// POST /api/judge: the quality check on a report this browser was given. The
// report is the one /api/assess returned; the route checks its verdicts
// against the saved row before any model call.
export const MAX_REPORT_JSON_CHARS = 100_000;

export const judgeRequestSchema = z
  .object({
    evaluationId: z.uuid(),
    answers: answersSchema,
    report: evaluationReportSchema.refine((report) => JSON.stringify(report).length <= MAX_REPORT_JSON_CHARS, "The report is too long."),
  })
  .strict();

// POST /api/admin/test-runner: one fictional venture from lib/test-cases.
export const testRunRequestSchema = z
  .object({
    caseId: z.string().min(1).max(40),
    withQualityCheck: z.boolean(),
    batchId: z.string().min(1).max(64).nullable(),
  })
  .strict();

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

import { describe, expect, it } from "vitest";
import { emptyAnswers, LIMITS } from "./assessment-data";
import { assessRequestSchema, eventsRequestSchema } from "./schemas";

// The events endpoint must never become a channel for assessment content.
describe("eventsRequestSchema", () => {
  it("accepts an allowed event with short scalar metadata", () => {
    const r = eventsRequestSchema.safeParse({ events: [{ event_type: "assessment_started", metadata: { step: 2 } }] });
    expect(r.success).toBe(true);
  });

  it("rejects event types that are not on the allow-list", () => {
    const r = eventsRequestSchema.safeParse({ events: [{ event_type: "free_text_note" }] });
    expect(r.success).toBe(false);
  });

  it("rejects long strings and nested objects in metadata", () => {
    const long = eventsRequestSchema.safeParse({ events: [{ event_type: "report_error", metadata: { note: "x".repeat(121) } }] });
    const nested = eventsRequestSchema.safeParse({ events: [{ event_type: "report_error", metadata: { org: { name: "Acme" } } }] });
    expect(long.success).toBe(false);
    expect(nested.success).toBe(false);
  });

  it("rejects an empty batch and batches over 20", () => {
    const e = { event_type: "assessment_started" };
    expect(eventsRequestSchema.safeParse({ events: [] }).success).toBe(false);
    expect(eventsRequestSchema.safeParse({ events: Array(21).fill(e) }).success).toBe(false);
  });
});

// /api/assess takes the form's answers and nothing else.
describe("assessRequestSchema", () => {
  const answers = () => {
    const a = emptyAnswers();
    a.venture.name = "Harbor Desk";
    a.dimensions.data.reads = { D1: "yes", "W1+3": "not_sure" };
    return a;
  };

  it("accepts the form's answers", () => {
    expect(assessRequestSchema.safeParse({ answers: answers() }).success).toBe(true);
  });

  it("refuses a venture with no name", () => {
    const a = answers();
    a.venture.name = "   ";
    expect(assessRequestSchema.safeParse({ answers: a }).success).toBe(false);
  });

  it("refuses text over the form's limits", () => {
    const a = answers();
    a.dimensions.value.runsToday = "x".repeat(LIMITS.runsToday + 1);
    expect(assessRequestSchema.safeParse({ answers: a }).success).toBe(false);
    const b = answers();
    b.dimensions.value.documentText = "x".repeat(LIMITS.documentText + 1);
    expect(assessRequestSchema.safeParse({ answers: b }).success).toBe(false);
  });

  it("refuses unknown test ids, unknown fields and unknown values", () => {
    const a = answers();
    a.dimensions.data.reads = { D99: "yes" };
    expect(assessRequestSchema.safeParse({ answers: a }).success).toBe(false);
    expect(assessRequestSchema.safeParse({ answers: { ...answers(), notes: "hi" } }).success).toBe(false);
    expect(assessRequestSchema.safeParse({ answers: answers(), extra: 1 }).success).toBe(false);
    const c = answers();
    (c.venture as { stage: string }).stage = "scaling";
    expect(assessRequestSchema.safeParse({ answers: c }).success).toBe(false);
  });
});

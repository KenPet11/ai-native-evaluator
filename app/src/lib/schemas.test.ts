import { describe, expect, it } from "vitest";
import { emptyAnswers, LIMITS } from "./assessment-data";
import type { EvaluationReport } from "./report";
import { assessRequestSchema, eventsRequestSchema, judgeRequestSchema, MAX_REPORT_JSON_CHARS, testRunRequestSchema } from "./schemas";
import { scoreAnswers } from "./verdict";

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

describe("judgeRequestSchema", () => {
  const answers = emptyAnswers();
  answers.venture.name = "Harbor Desk";
  const report: EvaluationReport = {
    venture: { name: "Harbor Desk", oneLine: "" },
    summary: "",
    scorecard: scoreAnswers(answers, []),
    notes: {},
    nextMoves: [],
    sources: [],
    wordsCutShort: false,
  };
  const ok = { evaluationId: "7b0e6a52-7c6a-4f61-9a39-1f1f2c9b8e11", answers, report };

  it("accepts a report with the id of its row", () => {
    expect(judgeRequestSchema.safeParse(ok).success).toBe(true);
  });

  it("refuses an id that is not a UUID, a report too long to be one the app wrote, and extra fields", () => {
    expect(judgeRequestSchema.safeParse({ ...ok, evaluationId: "1 or 1=1" }).success).toBe(false);
    expect(judgeRequestSchema.safeParse({ ...ok, report: { ...report, summary: "x".repeat(MAX_REPORT_JSON_CHARS) } }).success).toBe(false);
    expect(judgeRequestSchema.safeParse({ ...ok, extra: true }).success).toBe(false);
  });
});

describe("testRunRequestSchema", () => {
  it("takes a case id, the quality check choice and an optional batch", () => {
    expect(testRunRequestSchema.safeParse({ caseId: "thin", withQualityCheck: true, batchId: null }).success).toBe(true);
    expect(testRunRequestSchema.safeParse({ caseId: "", withQualityCheck: true, batchId: null }).success).toBe(false);
    expect(testRunRequestSchema.safeParse({ caseId: "thin", withQualityCheck: "yes", batchId: null }).success).toBe(false);
  });
});

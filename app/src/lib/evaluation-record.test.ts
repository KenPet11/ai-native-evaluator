// The row kept for each report holds codes, never words, and passes the
// table's checks (migration 002).

import { describe, expect, it } from "vitest";
import { emptyAnswers } from "./assessment-data";
import type { EvaluationRun } from "./evaluate";
import { evaluationRow, qualityColumns, verdictsMatch } from "./evaluation-record";
import { QUALITY_RULES, type QualityCheck } from "./quality-check";
import { scoreAnswers } from "./verdict";

const SECRET_WORDS = "Larkspur tenant concierge";

function run(): EvaluationRun {
  const answers = emptyAnswers();
  answers.venture = { ...answers.venture, name: SECRET_WORDS, oneLine: SECRET_WORDS, teamSize: "1", builtWithAgents: "yes" };
  answers.dimensions.data.runsToday = `${SECRET_WORDS} writes every correction to our run log today.`;
  answers.dimensions.data.reads = { D1: "yes", D2: "not_sure" };
  const scorecard = scoreAnswers(answers, [
    { id: "D3", verdict: "yes", quote: `${SECRET_WORDS} writes every correction`, evidence: SECRET_WORDS, question: "" },
    { id: "D1", verdict: "yes", quote: "invented words here", evidence: SECRET_WORDS, question: SECRET_WORDS },
  ]);
  return {
    report: {
      venture: { name: SECRET_WORDS, oneLine: SECRET_WORDS },
      summary: SECRET_WORDS,
      scorecard,
      notes: { data: SECRET_WORDS },
      nextMoves: [{ testId: "D2", chapter: 6, title: SECRET_WORDS, action: SECRET_WORDS }],
      sources: [],
      wordsCutShort: false,
    },
    models: { tests: "model-a", report: "model-a", searchPlan: null },
    promptVersions: { tests: "0123456789abcdef", report: "0123456789abcdef", searchPlan: "0123456789abcdef" },
    usage: { tests: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 }, report: null, searchPlan: null },
    research: "skipped_no_key",
    webSearches: 0,
    chapterPassages: 4,
    durationMs: 61_234.6,
    wordsError: null,
  };
}

/** The database's only_codes(): a flat object of short keys and listed values. */
function onlyCodes(doc: Record<string, unknown>, allowed: string[]): boolean {
  return Object.entries(doc).every(([k, v]) => k.length <= 16 && typeof v === "string" && allowed.includes(v));
}

describe("evaluationRow", () => {
  const row = evaluationRow(run(), { id: "7b0e6a52-7c6a-4f61-9a39-1f1f2c9b8e11", sessionId: "session-1234", isAdminRun: false });

  it("holds none of the founder's or the model's words", () => {
    expect(JSON.stringify(row)).not.toContain("Larkspur");
  });

  it("passes the table's checks", () => {
    expect(onlyCodes(row.test_verdicts, ["yes", "no", "unconfirmed"])).toBe(true);
    expect(onlyCodes(row.founder_reads, ["yes", "no", "not_sure"])).toBe(true);
    expect(onlyCodes(row.dimension_verdicts, ["meets", "falls_short", "unconfirmed"])).toBe(true);
    expect(row.tests_total).toBeGreaterThanOrEqual(row.tests_met);
    expect(Number.isInteger(row.duration_ms)).toBe(true);
  });

  it("records the venture's shape, the verdicts and the counts", () => {
    expect(row).toMatchObject({
      built_with_agents: true,
      team_of_one: true,
      tests_met: 1,
      tests_total: 35,
      quotes_not_found: 1,
      ai_native: false,
      report_cut_short: false,
      chapter_passages: 4,
      duration_ms: 61_235,
    });
    expect(row.test_verdicts).toMatchObject({ D3: "yes", D1: "unconfirmed", "W1+3": "unconfirmed", P2: "unconfirmed" });
    expect(row.founder_reads).toEqual({ D1: "yes", D2: "not_sure" });
    expect(Object.keys(row.dimension_verdicts)).toEqual(["data", "value", "responsible", "workflow", "people", "strategy"]);
  });
});

describe("the quality check's columns", () => {
  const check: QualityCheck = {
    checks: { ...Object.fromEntries(QUALITY_RULES.map((r) => [r.id, "pass"])), Q2: "fail" } as QualityCheck["checks"],
    notes: { Q2: `${SECRET_WORDS} is quoted for a plan.` },
    passed: 9,
    total: 10,
    judgeVerdicts: { D1: "yes", D2: "no", "W1+3": "unconfirmed" },
    agreement: 0.75,
    compared: 33,
    model: "gpt-test",
    promptVersion: "0123456789abcdef",
    durationMs: 40_000.4,
    usage: { answers: { inputTokens: 1, outputTokens: 1 }, rules: { inputTokens: 1, outputTokens: 1 } },
  };
  const columns = qualityColumns(check, new Date("2026-12-03T20:00:00Z"));

  it("keep pass or fail, the check's verdicts and the agreement, never its notes", () => {
    expect(JSON.stringify(columns)).not.toContain("Larkspur");
    expect(onlyCodes(columns.quality_checks, ["pass", "fail"])).toBe(true);
    expect(onlyCodes(columns.judge_test_verdicts, ["yes", "no", "unconfirmed"])).toBe(true);
    expect(columns).toMatchObject({ quality_passed: 9, quality_total: 10, agreement: 0.75, judge_duration_ms: 40_000, judged_at: "2026-12-03T20:00:00.000Z" });
  });
});

describe("verdictsMatch", () => {
  it("is true only for exactly the saved verdicts", () => {
    const scorecard = run().report.scorecard;
    const saved = evaluationRow(run(), { id: "x", sessionId: "s", isAdminRun: false }).test_verdicts;
    expect(verdictsMatch(saved, scorecard)).toBe(true);
    expect(verdictsMatch({ ...saved, D3: "no" }, scorecard)).toBe(false);
    const fewer = { ...saved };
    delete fewer.D3;
    expect(verdictsMatch(fewer, scorecard)).toBe(false);
  });
});

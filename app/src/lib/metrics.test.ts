// The dashboard's overview, worked out from saved rows.

import { describe, expect, it } from "vitest";
import { countEvents, summarizeEvaluations, type MetricsRow } from "./metrics";

function row(change: Partial<MetricsRow> = {}): MetricsRow {
  return {
    is_admin_run: false,
    test_verdicts: { D1: "yes", D2: "no", "W1+3": "unconfirmed" },
    founder_reads: { D1: "yes", D2: "yes" },
    dimension_verdicts: { data: "falls_short", workflow: "unconfirmed" },
    tests_met: 1,
    tests_total: 3,
    quotes_not_found: 1,
    ai_native: false,
    report_cut_short: false,
    duration_ms: 30_000,
    quality_checks: null,
    quality_passed: null,
    quality_total: null,
    judge_test_verdicts: null,
    agreement: null,
    ...change,
  };
}

describe("summarizeEvaluations", () => {
  it("is empty with no reports", () => {
    const m = summarizeEvaluations([]);
    expect(m).toMatchObject({ reports: 0, testsMetShare: null, medianDurationMs: null, tests: [] });
    expect(m.quality).toMatchObject({ checked: 0, passShare: null, meanAgreement: null });
  });

  it("counts reports, verdicts, differing reads and the quality check's agreement", () => {
    const m = summarizeEvaluations([
      row(),
      row({
        is_admin_run: true,
        ai_native: true,
        duration_ms: 90_000,
        quality_checks: { Q1: "pass", Q2: "fail" },
        quality_passed: 1,
        quality_total: 2,
        judge_test_verdicts: { D1: "yes", D2: "unconfirmed" },
        agreement: 0.5,
      }),
      row({ duration_ms: 60_000, report_cut_short: true }),
    ]);
    expect(m).toMatchObject({ reports: 3, adminReports: 1, aiNative: 1, quotesNotFound: 3, wordsCutShort: 1, medianDurationMs: 60_000 });
    expect(m.testsMetShare).toBeCloseTo(3 / 9);
    expect(m.dimensions.data.falls_short).toBe(3);
    const d2 = m.tests.find((t) => t.id === "D2")!;
    expect(d2).toMatchObject({ asked: 3, no: 3, readDiffers: 3, judged: 1, judgeAgreed: 0 });
    const d1 = m.tests.find((t) => t.id === "D1")!;
    expect(d1).toMatchObject({ yes: 3, readDiffers: 0, judged: 1, judgeAgreed: 1 });
    expect(m.tests.find((t) => t.id === "W1+3")?.unconfirmed).toBe(3);
    expect(m.quality).toMatchObject({ checked: 1, passShare: 0.5, meanAgreement: 0.5 });
    expect(m.quality.rules.find((r) => r.id === "Q2")).toMatchObject({ pass: 0, fail: 1 });
  });
});

describe("countEvents", () => {
  it("counts each event type", () => {
    expect(countEvents([{ event_type: "judge_triggered" }, { event_type: "judge_triggered" }, { event_type: "report_started" }])).toEqual({
      judge_triggered: 2,
      report_started: 1,
    });
  });
});

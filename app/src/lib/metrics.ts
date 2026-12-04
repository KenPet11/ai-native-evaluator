// The admin dashboard's overview, worked out from the saved rows: codes and
// counts only, so the overview holds nothing a founder wrote.

import { DIMENSION_IDS, allTests, type DimensionId } from "./standard";
import type { FounderRead } from "./assessment-data";
import { QUALITY_RULES } from "./quality-rules";
import { readDiffers, type DimensionVerdict, type TestVerdict } from "./verdict";

/** The columns the overview reads from `evaluations`. */
export const METRICS_COLUMNS =
  "is_admin_run, test_verdicts, founder_reads, dimension_verdicts, tests_met, tests_total, quotes_not_found, ai_native, report_cut_short, duration_ms, quality_checks, quality_passed, quality_total, judge_test_verdicts, agreement";

export interface MetricsRow {
  is_admin_run: boolean;
  test_verdicts: Record<string, TestVerdict>;
  founder_reads: Record<string, FounderRead>;
  dimension_verdicts: Record<string, DimensionVerdict>;
  tests_met: number;
  tests_total: number;
  quotes_not_found: number;
  ai_native: boolean;
  report_cut_short: boolean;
  duration_ms: number;
  quality_checks: Record<string, "pass" | "fail"> | null;
  quality_passed: number | null;
  quality_total: number | null;
  judge_test_verdicts: Record<string, TestVerdict> | null;
  agreement: number | null;
}

export interface TestMetrics {
  id: string;
  /** Reports that asked this test. */
  asked: number;
  yes: number;
  no: number;
  unconfirmed: number;
  /** Where the founder's own read differs from the verdict. */
  readDiffers: number;
  /** Reports the quality check answered this test on, and how often it agreed. */
  judged: number;
  judgeAgreed: number;
}

export interface Metrics {
  reports: number;
  adminReports: number;
  aiNative: number;
  /** Tests met over tests asked, across every report; null with no reports. */
  testsMetShare: number | null;
  quotesNotFound: number;
  wordsCutShort: number;
  medianDurationMs: number | null;
  dimensions: Record<DimensionId, Record<DimensionVerdict, number>>;
  tests: TestMetrics[];
  quality: {
    checked: number;
    /** Rules passed over rules checked; null when none were checked. */
    passShare: number | null;
    /** The mean of each checked report's agreement; null when none. */
    meanAgreement: number | null;
    rules: { id: string; text: string; pass: number; fail: number }[];
  };
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function summarizeEvaluations(rows: MetricsRow[]): Metrics {
  const dimensions = Object.fromEntries(
    DIMENSION_IDS.map((id) => [id, { meets: 0, falls_short: 0, unconfirmed: 0 }])
  ) as Metrics["dimensions"];
  const tests = new Map<string, TestMetrics>(
    allTests().map((t) => [t.id, { id: t.id, asked: 0, yes: 0, no: 0, unconfirmed: 0, readDiffers: 0, judged: 0, judgeAgreed: 0 }])
  );
  const rules = new Map<string, { id: string; text: string; pass: number; fail: number }>(
    QUALITY_RULES.map((r) => [r.id, { id: r.id, text: r.text, pass: 0, fail: 0 }])
  );

  let testsMet = 0;
  let testsAsked = 0;
  let rulesPassed = 0;
  let rulesChecked = 0;
  const agreements: number[] = [];

  for (const row of rows) {
    testsMet += row.tests_met;
    testsAsked += row.tests_total;
    for (const [id, verdict] of Object.entries(row.dimension_verdicts)) {
      if (id in dimensions && verdict in dimensions[id as DimensionId]) dimensions[id as DimensionId][verdict]++;
    }
    for (const [id, verdict] of Object.entries(row.test_verdicts)) {
      const test = tests.get(id);
      if (!test) continue;
      test.asked++;
      test[verdict]++;
      if (readDiffers(row.founder_reads[id] ?? null, verdict)) test.readDiffers++;
      const judged = row.judge_test_verdicts?.[id];
      if (judged) {
        test.judged++;
        if (judged === verdict) test.judgeAgreed++;
      }
    }
    if (row.quality_checks) {
      for (const [id, result] of Object.entries(row.quality_checks)) {
        const rule = rules.get(id);
        if (rule) rule[result]++;
      }
      rulesPassed += row.quality_passed ?? 0;
      rulesChecked += row.quality_total ?? 0;
      if (row.agreement !== null) agreements.push(row.agreement);
    }
  }

  return {
    reports: rows.length,
    adminReports: rows.filter((r) => r.is_admin_run).length,
    aiNative: rows.filter((r) => r.ai_native).length,
    testsMetShare: testsAsked ? testsMet / testsAsked : null,
    quotesNotFound: rows.reduce((sum, r) => sum + r.quotes_not_found, 0),
    wordsCutShort: rows.filter((r) => r.report_cut_short).length,
    medianDurationMs: median(rows.map((r) => r.duration_ms)),
    dimensions,
    tests: [...tests.values()].filter((t) => t.asked > 0),
    quality: {
      checked: rows.filter((r) => r.quality_checks).length,
      passShare: rulesChecked ? rulesPassed / rulesChecked : null,
      meanAgreement: agreements.length ? agreements.reduce((a, b) => a + b, 0) / agreements.length : null,
      rules: [...rules.values()],
    },
  };
}

/** Events in the period, by type. */
export function countEvents(rows: { event_type: string }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const row of rows) counts[row.event_type] = (counts[row.event_type] ?? 0) + 1;
  return counts;
}

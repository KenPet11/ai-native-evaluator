// Server only: the database rows kept for each report (table `evaluations`,
// migration 002), with its quality check's results, and for each run of the
// admin test runner (table `test_runs`). Codes, counts and model names only:
// never the venture's name, the founder's words, quotes, evidence, questions,
// the report or the quality check's notes. The tables' checks refuse anything
// else.

import { isRunRecordingEnabled } from "./env";
import type { EvaluationRun } from "./evaluate";
import { getSupabase } from "./supabase";
import { FAST_MODEL } from "./models";
import type { QualityCheck } from "./quality-check";
import type { Scorecard } from "./verdict";

export interface EvaluationRow {
  id: string;
  session_id: string;
  is_admin_run: boolean;
  built_with_agents: boolean;
  team_of_one: boolean;
  test_verdicts: Record<string, "yes" | "no" | "unconfirmed">;
  founder_reads: Record<string, "yes" | "no" | "not_sure">;
  dimension_verdicts: Record<string, "meets" | "falls_short" | "unconfirmed">;
  tests_met: number;
  tests_total: number;
  quotes_not_found: number;
  ai_native: boolean;
  report_cut_short: boolean;
  models: Record<string, string | null>;
  prompt_versions: Record<string, string>;
  web_searches: number;
  chapter_passages: number;
  duration_ms: number;
}

export function evaluationRow(run: EvaluationRun, context: { id: string; sessionId: string; isAdminRun: boolean }): EvaluationRow {
  const { scorecard } = run.report;
  const tests = scorecard.dimensions.flatMap((d) => d.tests);
  const founderReads: EvaluationRow["founder_reads"] = {};
  for (const t of tests) if (t.founderRead) founderReads[t.id] = t.founderRead;
  return {
    id: context.id,
    session_id: context.sessionId,
    is_admin_run: context.isAdminRun,
    built_with_agents: scorecard.builtWithAgents,
    team_of_one: scorecard.teamOfOne,
    test_verdicts: Object.fromEntries(tests.map((t) => [t.id, t.verdict])),
    founder_reads: founderReads,
    dimension_verdicts: Object.fromEntries(scorecard.dimensions.map((d) => [d.id, d.verdict])),
    tests_met: scorecard.testsMet,
    tests_total: scorecard.testsTotal,
    quotes_not_found: scorecard.quotesNotFound,
    ai_native: scorecard.aiNative,
    report_cut_short: run.report.wordsCutShort,
    models: { tests: run.models.tests, report: run.models.report, small: run.models.searchPlan ?? FAST_MODEL },
    prompt_versions: run.promptVersions,
    web_searches: run.webSearches,
    chapter_passages: run.chapterPassages,
    duration_ms: Math.round(run.durationMs),
  };
}

/**
 * Save the row. Returns true when it was saved. Never throws: a report the
 * founder can read must not fail because its record could not be kept.
 */
export async function saveEvaluation(row: EvaluationRow): Promise<boolean> {
  if (!isRunRecordingEnabled()) return false;
  try {
    const { error } = await getSupabase().from("evaluations").insert(row);
    if (error) {
      // The code only: a database error can echo the row.
      console.error(`[evaluations] insert failed (code ${error.code ?? "none"})`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[evaluations] insert failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return false;
  }
}

// ============================================================
// The quality check's results, added to a report's row
// ============================================================

export interface QualityColumns {
  quality_checks: Record<string, "pass" | "fail">;
  quality_passed: number;
  quality_total: number;
  judge_test_verdicts: Record<string, "yes" | "no" | "unconfirmed">;
  agreement: number | null;
  judge_model: string;
  judge_prompt_version: string;
  judge_duration_ms: number;
  judged_at: string;
}

/** Codes and counts only: the check's notes are never saved. */
export function qualityColumns(check: QualityCheck, judgedAt: Date = new Date()): QualityColumns {
  return {
    quality_checks: check.checks,
    quality_passed: check.passed,
    quality_total: check.total,
    judge_test_verdicts: check.judgeVerdicts,
    agreement: check.agreement,
    judge_model: check.model,
    judge_prompt_version: check.promptVersion,
    judge_duration_ms: Math.round(check.durationMs),
    judged_at: judgedAt.toISOString(),
  };
}

export type JudgeTarget =
  | { status: "ready"; testVerdicts: EvaluationRow["test_verdicts"] }
  | { status: "not_found" | "already_checked" | "unavailable" };

/**
 * The report's row, when the quality check may run on it: it exists, belongs
 * to this browser's session, and has not been checked yet.
 */
export async function findJudgeTarget(id: string, sessionId: string): Promise<JudgeTarget> {
  if (!isRunRecordingEnabled()) return { status: "unavailable" };
  try {
    const { data, error } = await getSupabase()
      .from("evaluations")
      .select("test_verdicts, judged_at")
      .eq("id", id)
      .eq("session_id", sessionId)
      .maybeSingle();
    if (error) {
      console.error(`[evaluations] lookup failed (code ${error.code ?? "none"})`);
      return { status: "unavailable" };
    }
    if (!data) return { status: "not_found" };
    if (data.judged_at) return { status: "already_checked" };
    return { status: "ready", testVerdicts: data.test_verdicts };
  } catch (err) {
    console.error(`[evaluations] lookup failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return { status: "unavailable" };
  }
}

/** Add the results to the row, once. Returns true when they were saved. Never throws. */
export async function saveQualityCheck(id: string, sessionId: string, columns: QualityColumns): Promise<boolean> {
  if (!isRunRecordingEnabled()) return false;
  try {
    const { data, error } = await getSupabase()
      .from("evaluations")
      .update(columns)
      .eq("id", id)
      .eq("session_id", sessionId)
      .is("judged_at", null)
      .select("id");
    if (error) {
      console.error(`[evaluations] quality update failed (code ${error.code ?? "none"})`);
      return false;
    }
    return (data?.length ?? 0) === 1;
  } catch (err) {
    console.error(`[evaluations] quality update failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return false;
  }
}

// ============================================================
// The admin test runner's rows (table test_runs)
// ============================================================

export interface TestRunRow {
  case_id: string;
  case_name: string;
  run_batch_id: string | null;
  with_quality_check: boolean;
  status: "success" | "error";
  error: string | null;
  test_verdicts: EvaluationRow["test_verdicts"] | null;
  dimension_verdicts: EvaluationRow["dimension_verdicts"] | null;
  tests_met: number | null;
  tests_total: number | null;
  quotes_not_found: number | null;
  ai_native: boolean | null;
  expected_matched: number | null;
  expected_total: number | null;
  quality_checks: QualityColumns["quality_checks"] | null;
  quality_passed: number | null;
  quality_total: number | null;
  agreement: number | null;
  models: Record<string, string | null> | null;
  judge_model: string | null;
  report_duration_ms: number | null;
  judge_duration_ms: number | null;
  total_duration_ms: number;
}

/** Save a test run. Returns its id, or null when it was not saved. Never throws. */
export async function saveTestRun(row: TestRunRow): Promise<string | null> {
  if (!isRunRecordingEnabled()) return null;
  try {
    const { data, error } = await getSupabase().from("test_runs").insert(row).select("id").single();
    if (error) {
      console.error(`[test_runs] insert failed (code ${error.code ?? "none"})`);
      return null;
    }
    return data.id as string;
  } catch (err) {
    console.error(`[test_runs] insert failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return null;
  }
}

/** True when a report's verdicts are exactly those its row saved. */
export function verdictsMatch(saved: EvaluationRow["test_verdicts"], scorecard: Scorecard): boolean {
  const tests = scorecard.dimensions.flatMap((d) => d.tests);
  return tests.length === Object.keys(saved).length && tests.every((t) => saved[t.id] === t.verdict);
}

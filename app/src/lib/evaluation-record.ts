// Server only: the database row kept for each report (table `evaluations`,
// migration 002). Codes, counts and model names only: never the venture's
// name, the founder's words, quotes, evidence, questions or the report. The
// table's checks refuse anything else.

import { isRunRecordingEnabled } from "./env";
import type { EvaluationRun } from "./evaluate";
import { getSupabase } from "./supabase";
import { FAST_MODEL } from "./models";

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

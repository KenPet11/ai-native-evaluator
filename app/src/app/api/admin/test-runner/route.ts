// POST /api/admin/test-runner: evaluate one fictional venture from
// lib/test-cases with the same code as /api/assess, optionally run the quality
// check on it, compare the verdicts with the ones the case expects, and keep a
// test_runs row (codes and counts only). Admin only. "Run all" on the
// dashboard calls this once per case, so each run has its own time limit.
//
// The cases are made up, so the full report and the quality check's notes are
// returned for the screen. Neither is saved.

import { NextRequest } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { MalformedReplyError, ReplyCutShortError } from "@/lib/claude-call";
import { runCostUsd, totalCostUsd } from "@/lib/costs";
import { getEnv } from "@/lib/env";
import { runEvaluation, type EvaluationRun } from "@/lib/evaluate";
import { saveTestRun, type TestRunRow } from "@/lib/evaluation-record";
import { FAST_MODEL, ModelRefusalError } from "@/lib/models";
import { QualityReplyError, runQualityCheck, type QualityCheck } from "@/lib/quality-check";
import { parseBody, testRunRequestSchema } from "@/lib/schemas";
import { apiGuard } from "@/lib/security";
import { compareToExpected, getTestCase } from "@/lib/test-cases";

// An evaluation (up to about three minutes) and then the quality check.
export const maxDuration = 300;

/** A failure as a short code and the error's class: never a model's or founder's words. */
function failure(stage: "evaluation" | "quality_check", err: unknown): string {
  const outcome =
    err instanceof ModelRefusalError
      ? "model_declined"
      : err instanceof ReplyCutShortError
        ? "reply_cut_short"
        : err instanceof MalformedReplyError || err instanceof QualityReplyError
          ? "malformed_reply"
          : "failed";
  const status = (err as { status?: number }).status;
  return `${stage}: ${outcome} (${err instanceof Error ? err.name : "unknown error"}${status ? `, HTTP ${status}` : ""})`.slice(0, 200);
}

export async function POST(request: NextRequest) {
  const guard = await apiGuard(request, { rateLimitTier: "testRun", requireAuth: true, requiredRole: "admin" });
  if (!guard.allowed) return guard.response;

  const body = await parseBody(request, testRunRequestSchema);
  if (body instanceof Response) return body;
  const testCase = getTestCase(body.caseId);
  if (!testCase) return Response.json({ error: "No such test case." }, { status: 404 });

  const env = getEnv();
  if (!env.ANTHROPIC_API_KEY) return Response.json({ error: "The server has no Anthropic API key." }, { status: 503 });
  if (body.withQualityCheck && !env.OPENAI_API_KEY) {
    return Response.json({ error: "The quality check needs an OpenAI API key." }, { status: 503 });
  }

  const started = Date.now();
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });

  let run: EvaluationRun | null = null;
  let quality: QualityCheck | null = null;
  let error: string | null = null;
  try {
    run = await runEvaluation(testCase.answers, {
      client: new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }),
      signal: abort.signal,
      tavilyKey: env.TAVILY_API_KEY,
    });
  } catch (err) {
    if (abort.signal.aborted) return new Response(null, { status: 499 });
    error = failure("evaluation", err);
  }
  if (run && body.withQualityCheck) {
    try {
      quality = await runQualityCheck(new OpenAI({ apiKey: env.OPENAI_API_KEY }), testCase.answers, run.report, {
        signal: abort.signal,
      });
    } catch (err) {
      if (abort.signal.aborted) return new Response(null, { status: 499 });
      error = failure("quality_check", err);
    }
  }

  const scorecard = run?.report.scorecard ?? null;
  const comparison = scorecard ? compareToExpected(testCase, scorecard) : null;
  const tests = scorecard?.dimensions.flatMap((d) => d.tests) ?? [];
  const row: TestRunRow = {
    case_id: testCase.id,
    case_name: testCase.name,
    run_batch_id: body.batchId,
    with_quality_check: body.withQualityCheck,
    status: error ? "error" : "success",
    error,
    test_verdicts: scorecard ? Object.fromEntries(tests.map((t) => [t.id, t.verdict])) : null,
    dimension_verdicts: scorecard ? Object.fromEntries(scorecard.dimensions.map((d) => [d.id, d.verdict])) : null,
    tests_met: scorecard?.testsMet ?? null,
    tests_total: scorecard?.testsTotal ?? null,
    quotes_not_found: scorecard?.quotesNotFound ?? null,
    ai_native: scorecard?.aiNative ?? null,
    expected_matched: comparison?.matched ?? null,
    expected_total: comparison?.total ?? null,
    quality_checks: quality?.checks ?? null,
    quality_passed: quality?.passed ?? null,
    quality_total: quality?.total ?? null,
    agreement: quality?.agreement ?? null,
    models: run ? { tests: run.models.tests, report: run.models.report, small: run.models.searchPlan ?? FAST_MODEL } : null,
    judge_model: quality?.model ?? null,
    report_duration_ms: run ? Math.round(run.durationMs) : null,
    judge_duration_ms: quality ? Math.round(quality.durationMs) : null,
    total_duration_ms: Date.now() - started,
  };
  const id = await saveTestRun(row);

  const costs = {
    evaluation: run ? runCostUsd(run) : null,
    qualityCheck: quality
      ? totalCostUsd([
          { model: quality.model, tokens: quality.usage.answers },
          { model: quality.model, tokens: quality.usage.rules },
        ])
      : null,
  };
  // Counts only, for the server log.
  console.log(
    `[test-runner] ${testCase.id}: ${row.status}${error ? ` (${error})` : ""}; ` +
      `${comparison ? `${comparison.matched}/${comparison.total} dimensions as expected` : "no verdicts"}` +
      (quality ? `, ${quality.passed}/${quality.total} rules passed` : "") +
      `, evaluation ${costs.evaluation === null ? "cost unknown" : `$${costs.evaluation.toFixed(3)}`}` +
      (quality ? `, quality check ${costs.qualityCheck === null ? "cost unknown" : `$${costs.qualityCheck.toFixed(3)}`}` : "")
  );

  return Response.json({
    id,
    saved: id !== null,
    row,
    report: run?.report ?? null,
    comparison,
    quality: quality
      ? {
          checks: quality.checks,
          notes: quality.notes,
          passed: quality.passed,
          total: quality.total,
          agreement: quality.agreement,
          compared: quality.compared,
          judgeVerdicts: quality.judgeVerdicts,
          model: quality.model,
          durationMs: Math.round(quality.durationMs),
        }
      : null,
    costs,
    research: run?.research ?? null,
  });
}

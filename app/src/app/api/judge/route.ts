// POST /api/judge: the quality check on a report (lib/quality-check.ts). The
// report page calls it in the background once a report is written and its row
// saved. The answers and the report are sent to OpenAI and dropped when the
// response ends; only the codes in lib/evaluation-record.ts are added to the
// report's row. The results come back only to an administrator.

import { NextRequest, after } from "next/server";
import OpenAI from "openai";
import { MalformedReplyError, ReplyCutShortError } from "@/lib/claude-call";
import { totalCostUsd } from "@/lib/costs";
import { getEnv } from "@/lib/env";
import { findJudgeTarget, qualityColumns, saveQualityCheck, verdictsMatch } from "@/lib/evaluation-record";
import { getIpCountry, getSessionIdFromRequest, logEvent, parseUserAgentFamily } from "@/lib/event-log";
import { ModelRefusalError } from "@/lib/models";
import { QualityReplyError, runQualityCheck } from "@/lib/quality-check";
import { judgeRequestSchema, parseBody } from "@/lib/schemas";
import { apiGuard } from "@/lib/security";

// Two calls side by side, each up to about a minute.
export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const started = Date.now();
  const sessionId = getSessionIdFromRequest(request);
  const ipCountry = getIpCountry(request);
  const userAgentFamily = parseUserAgentFamily(request);

  /** A usage event, written after the response. Counts and codes only. */
  const logAfter = (eventType: "judge_completed" | "judge_error", metadata: Record<string, unknown>) => {
    if (!sessionId) return;
    after(() =>
      logEvent({
        session_id: sessionId,
        event_type: eventType,
        metadata: { duration_ms: Date.now() - started, ...metadata },
        ip_country: ipCountry,
        user_agent_family: userAgentFamily,
      })
    );
  };

  const guard = await apiGuard(request, { rateLimitTier: "judge", requireAuth: true });
  if (!guard.allowed) return guard.response;

  const body = await parseBody(request, judgeRequestSchema);
  if (body instanceof Response) return body;
  const { evaluationId, answers, report } = body;
  if (!sessionId) return Response.json({ error: "Missing session ID." }, { status: 400 });

  const env = getEnv();
  if (!env.OPENAI_API_KEY) {
    return Response.json({ error: "The quality check is off: the server has no OpenAI API key." }, { status: 503 });
  }

  // Only a report this browser was given, checked once, and exactly as written.
  const target = await findJudgeTarget(evaluationId, sessionId);
  if (target.status !== "ready") {
    const refusals = {
      unavailable: [503, "The quality check is off: reports are not being recorded."],
      not_found: [404, "No such report."],
      already_checked: [409, "This report has already been checked."],
    } as const;
    const [status, error] = refusals[target.status];
    return Response.json({ error }, { status });
  }
  if (!verdictsMatch(target.testVerdicts, report.scorecard)) {
    return Response.json({ error: "The report does not match the one recorded." }, { status: 409 });
  }

  // If the person leaves the page, stop: nobody would see the result.
  const abort = new AbortController();
  request.signal.addEventListener("abort", () => abort.abort(), { once: true });

  try {
    const openai = new OpenAI({ apiKey: env.OPENAI_API_KEY });
    const check = await runQualityCheck(openai, answers, report, { signal: abort.signal });
    const saved = await saveQualityCheck(evaluationId, sessionId, qualityColumns(check));

    logAfter("judge_completed", {
      outcome: saved ? "success" : "not_saved",
      quality_passed: check.passed,
      quality_total: check.total,
      agreement: check.agreement,
      judge_model: check.model,
    });
    const cost = totalCostUsd([
      { model: check.model, tokens: check.usage.answers },
      { model: check.model, tokens: check.usage.rules },
    ]);
    // Counts only, for the server log.
    console.log(
      `[judge] done in ${Math.round(check.durationMs)} ms: ${check.passed}/${check.total} rules passed, ` +
        `agreement ${check.agreement === null ? "n/a" : check.agreement.toFixed(2)} over ${check.compared} tests; ` +
        `answers ${check.usage.answers.inputTokens} in / ${check.usage.answers.outputTokens} out, ` +
        `rules ${check.usage.rules.inputTokens} in / ${check.usage.rules.outputTokens} out` +
        (cost === null ? "" : `, about $${cost.toFixed(3)}`)
    );

    if (guard.role !== "admin") return Response.json({ saved });
    return Response.json({
      saved,
      check: {
        checks: check.checks,
        notes: check.notes,
        passed: check.passed,
        total: check.total,
        agreement: check.agreement,
        compared: check.compared,
        judgeVerdicts: check.judgeVerdicts,
        model: check.model,
        durationMs: Math.round(check.durationMs),
      },
    });
  } catch (err) {
    if (abort.signal.aborted) {
      logAfter("judge_error", { outcome: "client_disconnected" });
      return new Response(null, { status: 499 });
    }
    const outcome =
      err instanceof ModelRefusalError
        ? "model_declined"
        : err instanceof ReplyCutShortError
          ? "reply_cut_short"
          : err instanceof MalformedReplyError || err instanceof QualityReplyError
            ? "malformed_reply"
            : "failed";
    // The class and status only: an error can quote what was sent.
    const status = (err as { status?: number }).status;
    console.error(`[judge] ${outcome}: ${err instanceof Error ? err.name : "unknown error"}${status ? ` (HTTP ${status})` : ""}`);
    logAfter("judge_error", { outcome, error: err instanceof Error ? err.name.slice(0, 120) : "unknown" });
    return Response.json({ error: "The quality check failed." }, { status: 502 });
  }
}

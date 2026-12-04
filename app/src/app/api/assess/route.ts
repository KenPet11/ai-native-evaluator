// POST /api/assess: one evaluation, streamed as server-sent events
// (lib/assess-stream.ts). The answers are read, sent to the model and search
// services, and dropped when the response ends; only the codes in
// lib/evaluation-record.ts are kept.

import { NextRequest, after } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { SSE_KEEP_ALIVE, encodeSseEvent, type AssessStage, type AssessStreamEvent } from "@/lib/assess-stream";
import { MalformedReplyError, ReplyCutShortError } from "@/lib/claude-call";
import { formatUsd, runCostUsd } from "@/lib/costs";
import { getEnv, isRunRecordingEnabled } from "@/lib/env";
import { runEvaluation, type EvaluationRun } from "@/lib/evaluate";
import { evaluationRow, saveEvaluation } from "@/lib/evaluation-record";
import { getIpCountry, getSessionIdFromRequest, logEvent, parseUserAgentFamily } from "@/lib/event-log";
import { ModelRefusalError } from "@/lib/models";
import { assessRequestSchema, parseBody } from "@/lib/schemas";
import { apiGuard } from "@/lib/security";

// A run usually takes under a minute; retries can make it longer. 300 seconds
// is the most a Vercel Hobby plan allows; a Pro plan allows up to 800.
export const maxDuration = 300;

const MESSAGES = {
  refusal:
    "The AI model declined to answer, which can happen when answers touch on topics its safety rules cover. Reword anything that could read that way and try again.",
  cutShort: "The answers were too long to evaluate in one run. Shorten the longest answers or uploaded files and try again.",
  failed: "The evaluation failed. Please try again.",
} as const;

export async function POST(request: NextRequest) {
  const started = Date.now();
  const sessionId = getSessionIdFromRequest(request);
  const ipCountry = getIpCountry(request);
  const userAgentFamily = parseUserAgentFamily(request);

  /** A usage event, written after the response. Counts and codes only. */
  const logAfter = (eventType: "assessment_completed" | "assessment_error", metadata: Record<string, unknown>) => {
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

  const guard = await apiGuard(request, { rateLimitTier: "assess", requireAuth: true });
  if (!guard.allowed) return guard.response;

  const body = await parseBody(request, assessRequestSchema);
  if (body instanceof Response) return body;
  const { answers } = body;

  const env = getEnv();
  if (!env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "The server has no Anthropic API key." }, { status: 500 });
  }
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const encoder = new TextEncoder();

  // If the person leaves the page, stop: a run nobody is reading is pure spend.
  const abort = new AbortController();
  let clientGone = false;
  const onClientGone = () => {
    clientGone = true;
    abort.abort();
  };
  request.signal.addEventListener("abort", onClientGone, { once: true });
  let stage: AssessStage = "scoring";

  const readable = new ReadableStream<Uint8Array>({
    cancel: onClientGone,
    async start(controller) {
      // A write fails only when nobody is reading: treat it as the person leaving.
      const write = (chunk: string) => {
        if (clientGone) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          onClientGone();
        }
      };
      const send = (event: AssessStreamEvent) => write(encodeSseEvent(event));
      // Long calls send nothing until they finish; keep the connection from looking idle.
      const keepAlive = setInterval(() => write(SSE_KEEP_ALIVE), 15_000);

      try {
        const run: EvaluationRun = await runEvaluation(answers, {
          client,
          signal: abort.signal,
          tavilyKey: env.TAVILY_API_KEY,
          onStage: (next) => {
            stage = next;
            send({ type: "progress", stage: next });
          },
        });

        // The record is saved before "done", so the quality check can find it.
        let evaluationId: string | null = null;
        if (sessionId && isRunRecordingEnabled()) {
          const id = crypto.randomUUID();
          const saved = await saveEvaluation(evaluationRow(run, { id, sessionId, isAdminRun: guard.role === "admin" }));
          if (saved) evaluationId = id;
        }

        send({ type: "done", report: run.report, evaluationId });
        logAfter("assessment_completed", {
          outcome: run.report.wordsCutShort ? "words_cut_short" : "success",
          words_error: run.wordsError,
          tests_met: run.report.scorecard.testsMet,
          tests_total: run.report.scorecard.testsTotal,
          quotes_not_found: run.report.scorecard.quotesNotFound,
          research: run.research,
          web_searches: run.webSearches,
          chapter_passages: run.chapterPassages,
          tests_model: run.models.tests,
          report_model: run.models.report,
          input_tokens: run.usage.tests.inputTokens + (run.usage.report?.inputTokens ?? 0) + (run.usage.searchPlan?.inputTokens ?? 0),
          output_tokens: run.usage.tests.outputTokens + (run.usage.report?.outputTokens ?? 0) + (run.usage.searchPlan?.outputTokens ?? 0),
        });
        // Counts only, for the server log.
        console.log(
          `[assess] done in ${run.durationMs} ms: tests ${run.usage.tests.inputTokens} in / ${run.usage.tests.outputTokens} out` +
            (run.usage.report ? `, report ${run.usage.report.inputTokens} in / ${run.usage.report.outputTokens} out` : ", report words missing") +
            (run.usage.searchPlan ? `, search plan ${run.usage.searchPlan.inputTokens} in / ${run.usage.searchPlan.outputTokens} out` : "") +
            `, research ${run.research} (${run.webSearches} searches), ${run.chapterPassages} passages, models about ${formatUsd(runCostUsd(run))}`
        );
      } catch (err) {
        if (clientGone) {
          logAfter("assessment_error", { outcome: "client_disconnected", stage });
          return;
        }
        const outcome =
          err instanceof ModelRefusalError
            ? "model_declined"
            : err instanceof ReplyCutShortError
              ? "reply_cut_short"
              : err instanceof MalformedReplyError
                ? "malformed_reply"
                : "failed";
        // The class only: an error can quote the founder's answers.
        console.error(`[assess] ${outcome} during ${stage}: ${err instanceof Error ? err.name : "unknown error"}`);
        send({
          type: "error",
          message:
            outcome === "model_declined" ? MESSAGES.refusal : outcome === "reply_cut_short" ? MESSAGES.cutShort : MESSAGES.failed,
        });
        logAfter("assessment_error", {
          outcome,
          stage,
          refusal_category: err instanceof ModelRefusalError ? err.category : null,
          error_name: err instanceof Error ? err.name.slice(0, 120) : "unknown",
        });
      } finally {
        clearInterval(keepAlive);
        request.signal.removeEventListener("abort", onClientGone);
        if (!clientGone) controller.close();
      }
    },
  });

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

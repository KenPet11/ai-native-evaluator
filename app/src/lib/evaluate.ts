// Server only: one evaluation, from the founder's answers to the report.
// /api/assess and the admin test runner both call runEvaluation, so a test
// run is the same run a founder gets.
//
//   1. scoring   Sonnet answers every test (prompts.ts), while the market
//                searches run alongside (research.ts). Code checks the quotes
//                and sets the verdicts (verdict.ts).
//   2. research  The Companion passages for the tests not met (knowledge.ts).
//   3. writing   Sonnet writes the report's words. If that call fails, the
//                report keeps its complete scorecard and says its words are
//                missing, rather than losing the whole run.

import type Anthropic from "@anthropic-ai/sdk";
import type { AssessStage } from "./assess-stream";
import type { Answers } from "./assessment-data";
import { structuredCall, type CallUsage } from "./claude-call";
import { retrieveKnowledge, type RetrievedChunk } from "./knowledge";
import { MAX_TOKENS, REPORT_EFFORT, REPORT_MODEL, TESTS_EFFORT } from "./models";
import { promptFingerprint } from "./prompt-fingerprint";
import {
  REPORT_SYSTEM_PROMPT,
  SEARCH_PLAN_SYSTEM_PROMPT,
  reportSchema,
  reportUserMessage,
  testsSchema,
  testsSystemPrompt,
  testsUserMessage,
} from "./prompts";
import { MAX_NEXT_MOVES, testText, type EvaluationReport, type NextMove, type ReportSource } from "./report";
import { runResearch, type ResearchOutcome, type ResearchResult } from "./research";
import { getDimension, testsFor, type DimensionId } from "./standard";
import { failingTests, scoreAnswers, type Scorecard } from "./verdict";

export interface EvaluationRun {
  report: EvaluationReport;
  /** The model that served each call: another model when a decline was handed on. */
  models: { tests: string; report: string | null; searchPlan: string | null };
  /** Fingerprints of the instructions each call sent. */
  promptVersions: { tests: string; report: string; searchPlan: string };
  usage: { tests: CallUsage; report: CallUsage | null; searchPlan: CallUsage | null };
  research: ResearchOutcome;
  webSearches: number;
  chapterPassages: number;
  durationMs: number;
  /** Why the report's words are missing, as an error class name; null when they were written. */
  wordsError: string | null;
}

export interface EvaluationOptions {
  client: Anthropic;
  /** Stops every call when the person leaves. */
  signal: AbortSignal;
  tavilyKey: string | undefined;
  onStage?: (stage: AssessStage) => void;
}

const PASSAGES_PER_DIMENSION = 3;
const MAX_PASSAGES = 12;

export async function runEvaluation(answers: Answers, options: EvaluationOptions): Promise<EvaluationRun> {
  const started = Date.now();
  const { client, signal } = options;

  // 1. The tests, with the searches alongside.
  options.onStage?.("scoring");
  const testsSystem = testsSystemPrompt(answers);
  const researchPromise = runResearch(client, answers, { tavilyKey: options.tavilyKey, signal });
  // Settled now, so a failure of the tests call cannot leave it rejecting unheard.
  researchPromise.catch(() => {});
  const tests = await structuredCall(client, {
    model: REPORT_MODEL,
    maxTokens: MAX_TOKENS.tests,
    effort: TESTS_EFFORT,
    system: testsSystem,
    user: testsUserMessage(answers),
    schema: testsSchema(answers),
    fallback: true,
    signal,
  });
  const scorecard = scoreAnswers(answers, tests.data.answers);

  // 2. The Companion passages for what is not met.
  options.onStage?.("research");
  const [research, passages] = await Promise.all([researchPromise, chapterPassages(scorecard, signal)]);
  signal.throwIfAborted();

  // 3. The report's words.
  options.onStage?.("writing");
  const notMet = failingTests(scorecard);
  let words: Pick<EvaluationReport, "summary" | "notes" | "nextMoves" | "sources"> = { summary: "", notes: {}, nextMoves: [], sources: [] };
  let reportCall: { model: string; usage: CallUsage } | null = null;
  let wordsError: string | null = null;
  try {
    const reply = await structuredCall(client, {
      model: REPORT_MODEL,
      maxTokens: MAX_TOKENS.report,
      effort: REPORT_EFFORT,
      system: REPORT_SYSTEM_PROMPT,
      user: reportUserMessage({ answers, scorecard, notMet, passages, research: research.results }),
      schema: reportSchema,
      fallback: true,
      signal,
    });
    reportCall = { model: reply.model, usage: reply.usage };
    words = reportWords(reply.data, scorecard, research.results);
  } catch (err) {
    if (signal.aborted) throw err;
    wordsError = err instanceof Error ? err.name : "unknown";
    console.warn(`[evaluate] The report's words could not be written: ${wordsError}`);
  }

  return {
    report: {
      venture: { name: answers.venture.name.trim(), oneLine: answers.venture.oneLine.trim() },
      scorecard,
      ...words,
      wordsCutShort: wordsError !== null,
    },
    models: { tests: tests.model, report: reportCall?.model ?? null, searchPlan: research.plan?.model ?? null },
    promptVersions: {
      tests: promptFingerprint(testsSystem),
      report: promptFingerprint(REPORT_SYSTEM_PROMPT),
      searchPlan: promptFingerprint(SEARCH_PLAN_SYSTEM_PROMPT),
    },
    usage: { tests: tests.usage, report: reportCall?.usage ?? null, searchPlan: research.plan?.usage ?? null },
    research: research.outcome,
    webSearches: research.searches,
    chapterPassages: passages.length,
    durationMs: Date.now() - started,
    wordsError,
  };
}

/**
 * Keep only what the scorecard allows: notes for the six dimensions, next
 * moves tied to a test not met (one move per test, at most three, each with
 * its chapter from the standard), and sources the searches really returned.
 */
export function reportWords(
  reply: { summary: string; notes: { dimension: DimensionId; note: string }[]; nextMoves: { testId: string; title: string; action: string }[]; sourcesUsed: number[] },
  scorecard: Scorecard,
  research: ResearchResult[]
): Pick<EvaluationReport, "summary" | "notes" | "nextMoves" | "sources"> {
  const notes: EvaluationReport["notes"] = {};
  for (const { dimension, note } of reply.notes) {
    if (!notes[dimension] && note.trim()) notes[dimension] = note.trim();
  }

  const shape = { builtWithAgents: scorecard.builtWithAgents, teamOfOne: scorecard.teamOfOne };
  const chapterOf = new Map(
    scorecard.dimensions.flatMap((d) => testsFor(getDimension(d.id), shape).map((t) => [t.id, t.chapter] as const))
  );
  const allowed = new Set(failingTests(scorecard).map((t) => t.id));
  const nextMoves: NextMove[] = [];
  for (const move of reply.nextMoves) {
    const testId = move.testId.trim();
    const chapter = chapterOf.get(testId);
    if (!allowed.has(testId) || chapter === undefined || nextMoves.some((m) => m.testId === testId)) continue;
    if (!move.title.trim() || !move.action.trim()) continue;
    nextMoves.push({ testId, chapter, title: move.title.trim(), action: move.action.trim() });
    if (nextMoves.length === MAX_NEXT_MOVES) break;
  }

  const sources: ReportSource[] = [];
  for (const n of new Set(reply.sourcesUsed)) {
    const result = research[n - 1];
    if (result) sources.push({ title: result.title, url: result.url });
  }

  return { summary: reply.summary.trim(), notes, nextMoves, sources };
}

/**
 * The Companion passages that teach the tests not met: one search per
 * dimension that does not meet the standard, made from its tests' wording.
 * Holds none of the founder's words. Returns none on failure: the report is
 * written without them.
 */
export async function chapterPassages(scorecard: Scorecard, signal: AbortSignal): Promise<RetrievedChunk[]> {
  const notMet = failingTests(scorecard);
  const queries = scorecard.dimensions
    .filter((d) => d.verdict !== "meets")
    .map((d) => {
      const own = notMet.filter((t) => d.tests.some((dt) => dt.id === t.id));
      if (own.length === 0) return null;
      return `${getDimension(d.id).name}. ${own.map((t) => testText(t.id)).join(" ")}`;
    })
    .filter((q): q is string => q !== null);

  const results = await Promise.all(
    queries.map((q) =>
      retrieveKnowledge(q, { topK: PASSAGES_PER_DIMENSION }).catch((err: unknown) => {
        console.warn(`[evaluate] A chapter search failed: ${err instanceof Error ? err.name : "unknown error"}`);
        return [] as RetrievedChunk[];
      })
    )
  );
  signal.throwIfAborted();
  const seen = new Set<string>();
  const merged: RetrievedChunk[] = [];
  for (const chunk of results.flat().sort((a, b) => b.rrfScore - a.rrfScore)) {
    if (seen.has(chunk.id)) continue;
    seen.add(chunk.id);
    merged.push(chunk);
  }
  return merged.slice(0, MAX_PASSAGES);
}

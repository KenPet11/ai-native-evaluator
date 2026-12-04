// Server only: the web searches on the venture's market (Tavily), planned by
// the small model. Optional: without TAVILY_API_KEY, or with nothing to
// search for, the report is written without them.
//
// Queries are made from what the venture does, who it serves and the
// competitors the founder names, never its name (see the privacy page).

import type Anthropic from "@anthropic-ai/sdk";
import { structuredCall, type CallUsage } from "./claude-call";
import type { Answers } from "./assessment-data";
import { FAST_EFFORT, FAST_MODEL, MAX_TOKENS } from "./models";
import { SEARCH_PLAN_SYSTEM_PROMPT, searchPlanSchema, searchPlanUserMessage } from "./prompts";

export interface ResearchResult {
  title: string;
  url: string;
  /** The site's host name, for the report's sources. */
  host: string;
  content: string;
}

export type ResearchOutcome = "ran" | "skipped_no_key" | "skipped_nothing_to_search" | "failed";

export interface Research {
  outcome: ResearchOutcome;
  results: ResearchResult[];
  /** Searches sent to Tavily. */
  searches: number;
  /** The planning call, when it ran. */
  plan: { model: string; usage: CallUsage } | null;
}

const MAX_QUERIES = 4;
const MAX_QUERY_LENGTH = 200;
const RESULTS_PER_QUERY = 3;
const MAX_RESULTS = 10;
const CONTENT_CHARS = 600;
const SEARCH_TIMEOUT_MS = 10_000;

/** Run the searches. Never throws, except when the run is stopped (signal). */
export async function runResearch(
  client: Anthropic,
  answers: Answers,
  options: { tavilyKey: string | undefined; signal: AbortSignal }
): Promise<Research> {
  const none = (outcome: ResearchOutcome): Research => ({ outcome, results: [], searches: 0, plan: null });
  if (!options.tavilyKey) return none("skipped_no_key");
  const { oneLine, serves, competitors } = answers.venture;
  if (!oneLine.trim() && !serves.trim() && !competitors.trim()) return none("skipped_nothing_to_search");

  let plan: Research["plan"] = null;
  try {
    const reply = await structuredCall(client, {
      model: FAST_MODEL,
      maxTokens: MAX_TOKENS.searchPlan,
      effort: FAST_EFFORT,
      system: SEARCH_PLAN_SYSTEM_PROMPT,
      user: searchPlanUserMessage(answers),
      schema: searchPlanSchema,
      signal: options.signal,
    });
    plan = { model: reply.model, usage: reply.usage };
    const queries = [...new Set(reply.data.queries.map((q) => q.trim().slice(0, MAX_QUERY_LENGTH)).filter(Boolean))].slice(
      0,
      MAX_QUERIES
    );
    const found = await Promise.all(queries.map((q) => searchTavily(q, options.tavilyKey!, options.signal)));
    const seen = new Set<string>();
    const results: ResearchResult[] = [];
    for (const result of found.flat()) {
      if (seen.has(result.url) || results.length >= MAX_RESULTS) continue;
      seen.add(result.url);
      results.push(result);
    }
    return { outcome: "ran", results, searches: queries.length, plan };
  } catch (err) {
    if (options.signal.aborted) throw err;
    // The class only: an error can quote the venture's description.
    console.warn(`[research] Searches failed: ${err instanceof Error ? err.name : "unknown error"}`);
    return { outcome: "failed", results: [], searches: 0, plan };
  }
}

/** One search. Returns no results on any failure: research is optional. */
export async function searchTavily(query: string, apiKey: string, signal: AbortSignal): Promise<ResearchResult[]> {
  const timeout = AbortSignal.timeout(SEARCH_TIMEOUT_MS);
  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ query, max_results: RESULTS_PER_QUERY, search_depth: "basic", topic: "general" }),
      signal: AbortSignal.any([signal, timeout]),
    });
    if (!res.ok) {
      // The status only: the query is made from the venture's description.
      console.warn(`[research] Tavily returned HTTP ${res.status}`);
      return [];
    }
    const body: unknown = await res.json();
    const raw = (body as { results?: unknown }).results;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((r): ResearchResult[] => {
      const { title, url, content } = (r ?? {}) as Record<string, unknown>;
      if (typeof url !== "string" || typeof content !== "string") return [];
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        return [];
      }
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return [];
      const host = parsed.hostname.replace(/^www\./, "");
      return [{ title: typeof title === "string" && title.trim() ? title.trim() : host, url: parsed.href, host, content: content.slice(0, CONTENT_CHARS) }];
    });
  } catch {
    if (signal.aborted) throw signal.reason;
    return [];
  }
}

// Every model the app calls, and the settings each kind of call uses. Change a
// model here, then follow "Models" in the README.
//
// Claude Sonnet 5.5 and Haiku 5.5 think before they answer unless told not to.
// Thinking counts toward max_tokens, so each budget below leaves room for it,
// and replies are read by block type, never as content[0].

import type Anthropic from "@anthropic-ai/sdk";

/** Answers the tests and writes the report. */
export const REPORT_MODEL = "claude-sonnet-5-5";

/** Small, fast jobs: planning the web searches, and reading PDFs that have no text layer. */
export const FAST_MODEL = "claude-haiku-5-5";

/**
 * The quality check. A different company's model, so the model that wrote a
 * report never checks it.
 */
export const JUDGE_MODEL = "gpt-6.2-sol";

/**
 * Turns text into vectors for the knowledge-base search. A change means
 * reloading every chapter: the stored vectors come from this model.
 */
export const EMBEDDING_MODEL = "text-embedding-3-small";

/**
 * How hard the Claude models think. Answering 36 tests against the founder's
 * words is careful reading, so it gets "medium". Writing the report and the
 * small jobs get "low", Anthropic's starting point for writing and
 * extraction: the model thinks briefly, or not at all on simple requests.
 */
export const TESTS_EFFORT = "medium" as const;
export const REPORT_EFFORT = "low" as const;
export const FAST_EFFORT = "low" as const;

/** Room for thinking on top of what a reply needs. */
export const THINKING_HEADROOM_TOKENS = 8_000;

/**
 * max_tokens for each call: what its reply needs, plus room for thinking.
 * Shared by /api/assess and the admin test runner, so both run the same calls.
 */
export const MAX_TOKENS = {
  /** 36 answers, each with a quote, a line of evidence and maybe a question. */
  tests: 12_000 + 2 * THINKING_HEADROOM_TOKENS,
  /** The summary, six notes and at most three next moves. */
  report: 4_000 + THINKING_HEADROOM_TOKENS,
  /** A handful of search queries. */
  searchPlan: 500 + THINKING_HEADROOM_TOKENS / 4,
} as const;

/**
 * When the report model declines a request in a category Anthropic can hand
 * to another model (for example a venture that builds AI models, which can
 * trip the "frontier_llm" category), the API retries it on that model in the
 * same call. A beta: these settings go through client.beta.messages.
 */
export const REPORT_FALLBACK = {
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
} as const satisfies Pick<
  Anthropic.Beta.Messages.MessageCreateParamsNonStreaming,
  "betas" | "fallbacks"
>;

/** A model declined the request. The category says why; it holds no content. */
export class ModelRefusalError extends Error {
  // A plain field, not a constructor parameter property: scripts load this
  // file with Node's own TypeScript support, which cannot strip those.
  readonly category: string | null;

  constructor(category: string | null) {
    super(`The model declined the request (category: ${category ?? "none"})`);
    this.name = "ModelRefusalError";
    this.category = category;
  }
}

type ReplyLike = {
  stop_reason: string | null;
  stop_details?: { category?: string | null } | null;
  content: ReadonlyArray<{ type: string; text?: string }>;
};

/**
 * The reply's text, from its text blocks. Throws ModelRefusalError when the
 * model declined: a declined reply can hold a partial answer that must not be
 * used as if it were whole.
 */
export function replyText(reply: ReplyLike): string {
  if (reply.stop_reason === "refusal") {
    throw new ModelRefusalError(reply.stop_details?.category ?? null);
  }
  return reply.content
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("");
}

// Every model the app calls, and the settings each kind of call uses. Change a
// model here, then follow "Models" in the README.
//
// Claude Sonnet 5.5 and Haiku 5.5 think before they answer unless told not to.
// Thinking counts toward max_tokens, so each budget below leaves room for it,
// and replies are read by block type, never as content[0].

import type Anthropic from "@anthropic-ai/sdk";

/** Scores the answers and writes the report. */
export const REPORT_MODEL = "claude-sonnet-5-5";

/**
 * Small, fast jobs: search queries, the sector code, the after-report check,
 * and reading PDFs that have no text layer.
 */
export const FAST_MODEL = "claude-haiku-5-5";

/**
 * Grades reports. A different company's model, so the model that wrote a
 * report never grades it.
 */
export const JUDGE_MODEL = "gpt-6.2-sol";

/**
 * Turns text into vectors for the knowledge-base search. A change means
 * re-embedding every source: the stored vectors come from this model.
 */
export const EMBEDDING_MODEL = "text-embedding-3-small";

/**
 * How hard the Claude models think. "low" is Anthropic's starting point for
 * writing, classification and extraction: the model thinks briefly, or not at
 * all on simple requests.
 */
export const REPORT_EFFORT = "low" as const;
export const FAST_EFFORT = "low" as const;

/** Room for thinking on top of what a reply needs. */
export const THINKING_HEADROOM_TOKENS = 8_000;

/**
 * max_tokens for each report call: what its reply needed before the model
 * thought by default, plus room for thinking. Shared by /api/assess and the
 * admin test runner, so both run the same calls.
 */
export const REPORT_MAX_TOKENS = {
  scoring: 8_000 + THINKING_HEADROOM_TOKENS,
  sections1to4: 14_000 + THINKING_HEADROOM_TOKENS,
  sections5to6: 10_000 + THINKING_HEADROOM_TOKENS,
  /** Section 4 alone is ~3-4k tokens worst case; Section 6 alone ~2k. */
  continuation: 8_000 + THINKING_HEADROOM_TOKENS,
  /** One call for a thin answer set. */
  single: 8_000 + THINKING_HEADROOM_TOKENS,
  /** One call when the answers look like a test. */
  singleSuspectedTest: 2_000 + THINKING_HEADROOM_TOKENS,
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

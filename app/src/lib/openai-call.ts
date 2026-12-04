// Server only: one call to the quality check's model (OpenAI, Responses API)
// whose reply is structured data. The counterpart of claude-call.ts.
//
// store is false, so OpenAI does not keep the reply or what it was sent for
// later use. Like every OpenAI API call, it can stay in OpenAI's
// abuse-monitoring logs for up to 30 days unless the organization has Zero
// Data Retention (the privacy page and the README say so).
//
// The reply is checked here rather than by the SDK's parser, so no error
// message ever quotes it: replies quote the founder.

import type OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { MalformedReplyError, ReplyCutShortError } from "./claude-call";
import { ModelRefusalError } from "./models";

/**
 * The quality check's model thinks before it answers, and that thinking counts
 * toward this limit. OpenAI advises leaving at least 25,000 tokens for
 * thinking and the reply; only what is used is billed.
 */
export const JUDGE_MAX_OUTPUT_TOKENS = 25_000;

/** Waits before each retry on a rate limit (HTTP 429). */
const RETRY_WAITS_MS = [3_000, 6_000];

export interface JudgeUsage {
  inputTokens: number;
  /** Includes the model's thinking. */
  outputTokens: number;
}

export interface JudgeCallParams<S extends z.ZodType> {
  model: string;
  effort: "low" | "medium" | "high";
  system: string;
  user: string;
  schema: S;
  /** The reply format's name, shown to the model. */
  name: string;
  signal?: AbortSignal;
}

export async function judgeCall<S extends z.ZodType>(
  openai: OpenAI,
  params: JudgeCallParams<S>
): Promise<{ data: z.infer<S>; model: string; usage: JudgeUsage }> {
  const format = zodTextFormat(params.schema, params.name);
  const request: OpenAI.Responses.ResponseCreateParamsNonStreaming = {
    model: params.model,
    instructions: params.system,
    input: params.user,
    reasoning: { effort: params.effort },
    max_output_tokens: JUDGE_MAX_OUTPUT_TOKENS,
    store: false,
    // The format's plain fields only: the helper also carries its own parser.
    text: { format: { type: format.type, name: format.name, schema: format.schema, strict: true } },
  };

  let response: OpenAI.Responses.Response | undefined;
  for (let attempt = 0; ; attempt++) {
    try {
      response = await openai.responses.create(request, { signal: params.signal });
      break;
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 429 && attempt < RETRY_WAITS_MS.length && !params.signal?.aborted) {
        await new Promise((resolve) => setTimeout(resolve, RETRY_WAITS_MS[attempt]));
        continue;
      }
      throw err;
    }
  }

  if (response.status === "incomplete") {
    if (response.incomplete_details?.reason === "content_filter") throw new ModelRefusalError("content_filter");
    throw new ReplyCutShortError();
  }
  for (const item of response.output) {
    if (item.type === "message" && item.content.some((part) => part.type === "refusal")) throw new ModelRefusalError(null);
  }

  let data: z.infer<S>;
  try {
    const parsed = params.schema.safeParse(JSON.parse(response.output_text));
    if (!parsed.success) throw new Error("shape");
    data = parsed.data;
  } catch {
    throw new MalformedReplyError();
  }
  return {
    data,
    model: response.model,
    usage: { inputTokens: response.usage?.input_tokens ?? 0, outputTokens: response.usage?.output_tokens ?? 0 },
  };
}

// Server only: one call to a Claude model whose reply is structured data.
//
// The reply's shape is given as a Zod schema and sent as a JSON schema, so
// the model answers in exactly that shape. The reply is checked here rather
// than by the SDK's own parser, so that a decline or a reply cut short is
// reported as what it is, and so no error message ever quotes the reply:
// replies quote the founder.

import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { ModelRefusalError, REPORT_FALLBACK, replyText } from "./models";

/** The reply reached max_tokens before it was finished. */
export class ReplyCutShortError extends Error {
  constructor() {
    super("The model's reply reached its length limit before it finished");
    this.name = "ReplyCutShortError";
  }
}

/** The reply was not in the shape asked for. Holds nothing from the reply. */
export class MalformedReplyError extends Error {
  constructor() {
    super("The model's reply was not in the expected shape");
    this.name = "MalformedReplyError";
  }
}

export interface CallUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

export interface StructuredReply<T> {
  data: T;
  /** The model that answered: another model when a decline was handed to it. */
  model: string;
  usage: CallUsage;
  durationMs: number;
}

export interface StructuredCallParams<S extends z.ZodType> {
  model: string;
  maxTokens: number;
  effort: "low" | "medium" | "high";
  system: string;
  user: string;
  schema: S;
  /** Let the API hand a decline in a covered category to another model (REPORT_FALLBACK). */
  fallback?: boolean;
  signal?: AbortSignal;
}

export async function structuredCall<S extends z.ZodType>(
  client: Anthropic,
  params: StructuredCallParams<S>
): Promise<StructuredReply<z.infer<S>>> {
  const format = betaZodOutputFormat(params.schema);
  const started = Date.now();
  // Streamed: a long reply would otherwise risk the request timing out.
  const stream = client.beta.messages.stream(
    {
      model: params.model,
      max_tokens: params.maxTokens,
      output_config: { effort: params.effort, format: { type: format.type, schema: format.schema } },
      ...(params.fallback ? REPORT_FALLBACK : {}),
      system: params.system,
      messages: [{ role: "user", content: params.user }],
    },
    { signal: params.signal }
  );
  const reply = await stream.finalMessage();

  if (reply.stop_reason === "refusal") throw new ModelRefusalError(reply.stop_details?.category ?? null);
  if (reply.stop_reason === "max_tokens") throw new ReplyCutShortError();

  let data: z.infer<S>;
  try {
    data = format.parse(replyText(reply));
  } catch {
    throw new MalformedReplyError();
  }
  return {
    data,
    model: reply.model,
    usage: {
      inputTokens: reply.usage.input_tokens,
      outputTokens: reply.usage.output_tokens,
      cacheReadTokens: reply.usage.cache_read_input_tokens ?? 0,
      cacheWriteTokens: reply.usage.cache_creation_input_tokens ?? 0,
    },
    durationMs: Date.now() - started,
  };
}

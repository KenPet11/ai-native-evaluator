// One structured call: what comes back, and how each failure is named
// without quoting the reply.

import type Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { MalformedReplyError, ReplyCutShortError, structuredCall } from "./claude-call";
import { ModelRefusalError } from "./models";

const schema = z.object({ verdict: z.enum(["yes", "no"]) });

function clientReplying(reply: Record<string, unknown>) {
  const sent: Record<string, unknown>[] = [];
  const client = {
    beta: {
      messages: {
        stream: (body: Record<string, unknown>) => {
          sent.push(body);
          return { finalMessage: async () => reply };
        },
      },
    },
  } as unknown as Anthropic;
  return { client, sent };
}

function reply(text: string, stop_reason = "end_turn", extra: Record<string, unknown> = {}) {
  return {
    model: "claude-test",
    stop_reason,
    content: [{ type: "text", text }],
    usage: { input_tokens: 120, output_tokens: 30, cache_read_input_tokens: 5, cache_creation_input_tokens: null },
    ...extra,
  };
}

const params = { model: "claude-test", maxTokens: 1000, effort: "low" as const, system: "S", user: "U", schema };

describe("structuredCall", () => {
  it("returns the parsed reply, the model that answered and the token counts", async () => {
    const { client, sent } = clientReplying(reply('{"verdict":"yes"}'));
    const result = await structuredCall(client, params);
    expect(result.data).toEqual({ verdict: "yes" });
    expect(result.model).toBe("claude-test");
    expect(result.usage).toEqual({ inputTokens: 120, outputTokens: 30, cacheReadTokens: 5, cacheWriteTokens: 0 });
    expect(sent[0]).toMatchObject({
      model: "claude-test",
      max_tokens: 1000,
      system: "S",
      messages: [{ role: "user", content: "U" }],
      output_config: { effort: "low", format: { type: "json_schema" } },
    });
    expect(sent[0]).not.toHaveProperty("betas");
  });

  it("sends the fallback only when asked", async () => {
    const { client, sent } = clientReplying(reply('{"verdict":"no"}'));
    await structuredCall(client, { ...params, fallback: true });
    expect(sent[0]).toHaveProperty("betas");
    expect(sent[0]).toHaveProperty("fallbacks");
  });

  it("names a decline, with its category", async () => {
    const { client } = clientReplying(reply("", "refusal", { stop_details: { category: "cyber" } }));
    const caught = await structuredCall(client, params).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(ModelRefusalError);
    expect((caught as ModelRefusalError).category).toBe("cyber");
  });

  it("names a reply cut short", async () => {
    const { client } = clientReplying(reply('{"verdict":', "max_tokens"));
    await expect(structuredCall(client, params)).rejects.toBeInstanceOf(ReplyCutShortError);
  });

  it("names a reply in the wrong shape, and never quotes it", async () => {
    const { client } = clientReplying(reply('{"verdict":"Our secret plan is X"}'));
    const caught = await structuredCall(client, params).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(MalformedReplyError);
    expect(String((caught as Error).message)).not.toContain("secret");
    expect((caught as Error).cause).toBeUndefined();
  });
});

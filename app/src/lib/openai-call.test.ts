// One call to the quality check's model: what is sent, what comes back, and
// how each failure is named without quoting the reply.

import type OpenAI from "openai";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { MalformedReplyError, ReplyCutShortError } from "./claude-call";
import { ModelRefusalError } from "./models";
import { judgeCall, JUDGE_MAX_OUTPUT_TOKENS } from "./openai-call";

const schema = z.object({ verdict: z.enum(["pass", "fail"]) });
const params = { model: "judge-test", effort: "medium" as const, system: "S", user: "U", schema, name: "rule" };

function response(output_text: string, extra: Record<string, unknown> = {}) {
  return {
    model: "judge-test-2026-11-20",
    status: "completed",
    output: [{ type: "message", content: [{ type: "output_text", text: output_text }] }],
    output_text,
    usage: { input_tokens: 900, output_tokens: 300 },
    ...extra,
  };
}

function clientAnswering(...replies: (Record<string, unknown> | { status: number })[]) {
  const sent: Record<string, unknown>[] = [];
  const create = vi.fn(async (body: Record<string, unknown>) => {
    sent.push(body);
    const next = replies.shift()!;
    if ("status" in next && typeof next.status === "number") throw Object.assign(new Error("rate limited"), next);
    return next;
  });
  return { client: { responses: { create } } as unknown as OpenAI, sent, create };
}

afterEach(() => vi.useRealTimers());

describe("judgeCall", () => {
  it("asks for strict structured output with nothing stored, and reads the reply", async () => {
    const { client, sent } = clientAnswering(response('{"verdict":"pass"}'));
    const result = await judgeCall(client, params);
    expect(result).toEqual({ data: { verdict: "pass" }, model: "judge-test-2026-11-20", usage: { inputTokens: 900, outputTokens: 300 } });
    expect(sent[0]).toMatchObject({
      model: "judge-test",
      instructions: "S",
      input: "U",
      store: false,
      reasoning: { effort: "medium" },
      max_output_tokens: JUDGE_MAX_OUTPUT_TOKENS,
      text: { format: { type: "json_schema", name: "rule", strict: true } },
    });
  });

  it("retries a rate limit, then answers", async () => {
    vi.useFakeTimers();
    const { client, create } = clientAnswering({ status: 429 }, response('{"verdict":"fail"}'));
    const pending = judgeCall(client, params);
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(pending).resolves.toMatchObject({ data: { verdict: "fail" } });
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("names a reply cut short, and a reply the content filter stopped as a decline", async () => {
    await expect(
      judgeCall(clientAnswering(response("", { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } })).client, params)
    ).rejects.toBeInstanceOf(ReplyCutShortError);
    await expect(
      judgeCall(clientAnswering(response("", { status: "incomplete", incomplete_details: { reason: "content_filter" } })).client, params)
    ).rejects.toBeInstanceOf(ModelRefusalError);
  });

  it("names a decline", async () => {
    const declined = response("", { output: [{ type: "message", content: [{ type: "refusal", refusal: "No." }] }] });
    await expect(judgeCall(clientAnswering(declined).client, params)).rejects.toBeInstanceOf(ModelRefusalError);
  });

  it("names a reply in the wrong shape, and never quotes it", async () => {
    const caught = await judgeCall(clientAnswering(response('{"verdict":"Our secret plan"}')).client, params).catch((e: unknown) => e);
    expect(caught).toBeInstanceOf(MalformedReplyError);
    expect((caught as Error).message).not.toContain("secret");
  });
});

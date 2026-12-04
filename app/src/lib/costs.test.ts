// Cost estimates at list prices.

import { describe, expect, it } from "vitest";
import { callCostUsd, formatUsd, priceFor, PRICES_PER_MILLION_TOKENS, runCostUsd, totalCostUsd } from "./costs";
import { FAST_MODEL, JUDGE_MODEL, REPORT_MODEL } from "./models";

describe("costs", () => {
  it("prices every model the app calls", () => {
    for (const model of [REPORT_MODEL, FAST_MODEL, JUDGE_MODEL]) expect(PRICES_PER_MILLION_TOKENS[model], model).toBeDefined();
  });

  it("knows a model by a dated name, and not a different model", () => {
    expect(priceFor(`${JUDGE_MODEL}-2026-11-20`)).toEqual(PRICES_PER_MILLION_TOKENS[JUDGE_MODEL]);
    expect(priceFor("some-other-model")).toBeNull();
  });

  it("adds up calls, and says unknown when any call has no price", () => {
    const tokens = { inputTokens: 1_000_000, outputTokens: 100_000 };
    expect(callCostUsd(REPORT_MODEL, tokens)).toBeCloseTo(2 + 1);
    expect(totalCostUsd([{ model: REPORT_MODEL, tokens }, { model: FAST_MODEL, tokens }])).toBeCloseTo(3 + 0.15);
    expect(totalCostUsd([{ model: REPORT_MODEL, tokens }, { model: "fallback-model", tokens }])).toBeNull();
    const usage = { inputTokens: 10_000, outputTokens: 1_000, cacheReadTokens: 0, cacheWriteTokens: 0 };
    expect(runCostUsd({ models: { tests: REPORT_MODEL, report: null, searchPlan: null }, usage: { tests: usage, report: null, searchPlan: null } })).toBeCloseTo(0.03);
  });

  it("shows small amounts to four places", () => {
    expect(formatUsd(0.0042)).toBe("$0.0042");
    expect(formatUsd(0.0812)).toBe("$0.08");
    expect(formatUsd(null)).toBe("unknown");
  });
});

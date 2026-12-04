// What the model calls cost, at list prices, for the admin test runner and the
// server log. An estimate: the provider's bill is the record. Update the prices
// with the models in models.ts.

import type { EvaluationRun } from "./evaluate";
import { FAST_MODEL, JUDGE_MODEL, REPORT_MODEL } from "./models";

/** USD per million tokens, list prices checked 2026-12. Output includes thinking. */
export const PRICES_PER_MILLION_TOKENS: Record<string, { input: number; output: number }> = {
  [REPORT_MODEL]: { input: 2, output: 10 },
  [FAST_MODEL]: { input: 0.1, output: 0.5 },
  [JUDGE_MODEL]: { input: 2, output: 10 },
};

export interface TokenCounts {
  inputTokens: number;
  outputTokens: number;
}

/**
 * The price for a model name as the API reports it, which can end in a date
 * (the model's name, then -2026-11-20). null for a model with no price here,
 * such as a fallback model the API chose.
 */
export function priceFor(model: string): { input: number; output: number } | null {
  const known = Object.keys(PRICES_PER_MILLION_TOKENS)
    .filter((name) => model === name || model.startsWith(`${name}-`))
    .sort((a, b) => b.length - a.length)[0];
  return known ? PRICES_PER_MILLION_TOKENS[known] : null;
}

/** Cost in USD of one call; null when the model has no price here. */
export function callCostUsd(model: string, tokens: TokenCounts): number | null {
  const price = priceFor(model);
  if (!price) return null;
  return (tokens.inputTokens * price.input + tokens.outputTokens * price.output) / 1_000_000;
}

/** The sum of several calls' costs; null when any of them has no price. */
export function totalCostUsd(calls: { model: string; tokens: TokenCounts }[]): number | null {
  let total = 0;
  for (const call of calls) {
    const cost = callCostUsd(call.model, call.tokens);
    if (cost === null) return null;
    total += cost;
  }
  return total;
}

export function formatUsd(amount: number | null): string {
  if (amount === null) return "unknown";
  return amount < 0.01 ? `$${amount.toFixed(4)}` : `$${amount.toFixed(2)}`;
}

/** What one evaluation's Claude calls cost: the tests, the report's words and the search plan. */
export function runCostUsd(run: Pick<EvaluationRun, "models" | "usage">): number | null {
  const calls = [{ model: run.models.tests, tokens: run.usage.tests }];
  if (run.models.report && run.usage.report) calls.push({ model: run.models.report, tokens: run.usage.report });
  if (run.models.searchPlan && run.usage.searchPlan) calls.push({ model: run.models.searchPlan, tokens: run.usage.searchPlan });
  return totalCostUsd(calls);
}

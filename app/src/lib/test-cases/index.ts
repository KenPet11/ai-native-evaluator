// The fictional ventures the admin test runner evaluates. Each is written so
// the course's rules settle every dimension's verdict, and names the verdict
// a correct run gives. They are made up: no real venture, founder or customer
// is in them.
//
//   thin         an idea with almost nothing written: little can be confirmed
//   harbor-desk  built with agents: W1+3 replaces W1 and W3
//   stallhand    a marketplace that meets one dimension and falls short on plans
//   clearpath    healthcare: an agent acting without approval fails oversight
//   ledgerline   every test shown running: AI native
//
// To add one: write it beside these, add it to TEST_CASES, and state the
// verdict the rules give each dimension, not the verdict a run happened to give.

import { DIMENSION_IDS, type DimensionId } from "../standard";
import type { DimensionVerdict, Scorecard } from "../verdict";
import type { TestCase } from "./build";
import { clearpath } from "./clearpath";
import { harborDesk } from "./harbor-desk";
import { ledgerline } from "./ledgerline";
import { stallhand } from "./stallhand";
import { thin } from "./thin";

export type { TestCase } from "./build";

export const TEST_CASES: TestCase[] = [thin, harborDesk, stallhand, clearpath, ledgerline];

export function getTestCase(id: string): TestCase | undefined {
  return TEST_CASES.find((c) => c.id === id);
}

export interface ExpectedComparison {
  matched: number;
  total: number;
  byDimension: Record<DimensionId, { expected: DimensionVerdict; actual: DimensionVerdict; matched: boolean }>;
  aiNativeMatched: boolean;
}

/** How a run's dimension verdicts compare with the ones the case expects. */
export function compareToExpected(testCase: TestCase, scorecard: Scorecard): ExpectedComparison {
  const byDimension = {} as ExpectedComparison["byDimension"];
  for (const d of scorecard.dimensions) {
    const expected = testCase.expected[d.id];
    byDimension[d.id] = { expected, actual: d.verdict, matched: expected === d.verdict };
  }
  const matched = Object.values(byDimension).filter((d) => d.matched).length;
  return { matched, total: DIMENSION_IDS.length, byDimension, aiNativeMatched: testCase.expectedAiNative === scorecard.aiNative };
}

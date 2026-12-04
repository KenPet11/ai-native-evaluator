// What every test case is made of. Kept apart from index.ts so the cases can
// import it without importing each other.

import type { Answers, DimensionAnswers, VentureProfile } from "../assessment-data";
import { emptyAnswers } from "../assessment-data";
import { DIMENSION_IDS, type DimensionId } from "../standard";
import type { DimensionVerdict } from "../verdict";

export interface TestCase {
  id: string;
  name: string;
  /** What the case checks, for the test runner's screen. */
  checks: string;
  answers: Answers;
  expected: Record<DimensionId, DimensionVerdict>;
  expectedAiNative: boolean;
}

/** Answers from a venture and each dimension's words and reads. */
export function caseAnswers(
  venture: VentureProfile,
  dimensions: Partial<Record<DimensionId, Pick<DimensionAnswers, "runsToday" | "reads">>>
): Answers {
  const answers = emptyAnswers();
  answers.venture = venture;
  for (const id of DIMENSION_IDS) {
    const given = dimensions[id];
    if (given) answers.dimensions[id] = { ...given, documentText: "" };
  }
  return answers;
}


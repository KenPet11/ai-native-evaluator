// The fictional ventures are valid answers, and what each expects follows the
// course's rules.

import { describe, expect, it } from "vitest";
import { ventureShape } from "../assessment-data";
import { answersSchema } from "../schemas";
import { DIMENSION_IDS, DIMENSIONS, testsFor } from "../standard";
import { scoreAnswers } from "../verdict";
import { compareToExpected, getTestCase, TEST_CASES } from ".";

describe("the test cases", () => {
  it("are five, each with a unique id", () => {
    expect(TEST_CASES).toHaveLength(5);
    expect(new Set(TEST_CASES.map((c) => c.id)).size).toBe(5);
    expect(getTestCase("ledgerline")?.name).toBe("Ledgerline");
    expect(getTestCase("missing")).toBeUndefined();
  });

  it.each(TEST_CASES.map((c) => [c.id, c] as const))("%s is answers the form could send", (_id, testCase) => {
    expect(answersSchema.safeParse(testCase.answers).success).toBe(true);
    expect(Object.keys(testCase.expected).sort()).toEqual([...DIMENSION_IDS].sort());
  });

  it.each(TEST_CASES.map((c) => [c.id, c] as const))("%s expects verdicts the rules allow", (_id, testCase) => {
    const shape = ventureShape(testCase.answers.venture);
    // A dimension can meet the standard only with words to show every test.
    for (const d of DIMENSIONS) {
      if (testCase.expected[d.id] === "meets") expect(testCase.answers.dimensions[d.id].runsToday.trim(), `${testCase.id} ${d.id}`).not.toBe("");
    }
    // A team of one cannot meet People: P2 and P4 wait until it hires.
    if (shape.teamOfOne) expect(testCase.expected.people).not.toBe("meets");
    expect(testCase.expectedAiNative).toBe(DIMENSION_IDS.every((id) => testCase.expected[id] === "meets"));
    // Reads are given only for tests this venture is asked.
    for (const d of DIMENSIONS) {
      const asked = new Set(testsFor(d, shape).map((t) => t.id));
      for (const id of Object.keys(testCase.answers.dimensions[d.id].reads)) expect(asked.has(id), `${testCase.id} ${id}`).toBe(true);
    }
  });
});

describe("compareToExpected", () => {
  it("counts the dimensions whose verdict is the one expected", () => {
    const thin = getTestCase("thin")!;
    const nothingAnswered = scoreAnswers(thin.answers, []);
    const result = compareToExpected(thin, nothingAnswered);
    // Every dimension unconfirmed: all match but Workflow, which the case expects to fall short.
    expect(result.matched).toBe(5);
    expect(result.byDimension.workflow).toEqual({ expected: "falls_short", actual: "unconfirmed", matched: false });
    expect(result.aiNativeMatched).toBe(true);
  });
});

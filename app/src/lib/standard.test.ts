import { describe, expect, it } from "vitest";
import {
  AGENT_NATIVE_WORKFLOW_TEST,
  COMPANION_CHAPTERS,
  DIMENSIONS,
  allTests,
  chapterLabel,
  getDimension,
  isOpenForVenture,
  testsFor,
} from "./standard";

const plain = { builtWithAgents: false, teamOfOne: false };

describe("the standard", () => {
  it("has the six dimensions in the design's order", () => {
    expect(DIMENSIONS.map((d) => d.id)).toEqual(["data", "value", "responsible", "workflow", "people", "strategy"]);
  });

  it("has 36 tests with unique ids, each starting with its dimension's letter", () => {
    const tests = DIMENSIONS.flatMap((d) => d.tests);
    expect(tests).toHaveLength(36);
    expect(new Set(tests.map((t) => t.id)).size).toBe(36);
    const letter = { data: "D", value: "V", responsible: "R", workflow: "W", people: "P", strategy: "S" };
    for (const d of DIMENSIONS) {
      for (const t of d.tests) expect(t.id.startsWith(letter[d.id]), t.id).toBe(true);
    }
  });

  it("takes 25 tests from chapter 2 and 11 from the class's standard", () => {
    const tests = DIMENSIONS.flatMap((d) => d.tests);
    expect(tests.filter((t) => t.source === "chapter-2")).toHaveLength(25);
    expect(tests.filter((t) => t.source === "ai-native-2026")).toHaveLength(11);
  });

  it("points every test at a Companion chapter that exists", () => {
    for (const t of allTests()) {
      expect(COMPANION_CHAPTERS[t.chapter], `${t.id} → chapter ${t.chapter}`).toBeTruthy();
      expect(chapterLabel(t.chapter)).toMatch(/^Chapter \d+/);
    }
  });

  it("gives each dimension a definition and chapter 2's questions", () => {
    for (const d of DIMENSIONS) {
      expect(d.definition.length, d.id).toBeGreaterThan(20);
      expect(d.questions.length, d.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("finds a dimension by id", () => {
    expect(getDimension("people").name).toMatch(/Workforce/);
  });
});

describe("tests for a venture", () => {
  const workflow = getDimension("workflow");

  it("asks a venture that began with people all six workflow tests", () => {
    expect(testsFor(workflow, plain).map((t) => t.id)).toEqual(["W1", "W2", "W3", "W4", "W5", "W6"]);
  });

  it("merges W1 and W3 for a venture built with agents from the start", () => {
    const ids = testsFor(workflow, { ...plain, builtWithAgents: true }).map((t) => t.id);
    expect(ids).toEqual([AGENT_NATIVE_WORKFLOW_TEST.id, "W2", "W4", "W5", "W6"]);
    expect(AGENT_NATIVE_WORKFLOW_TEST.id).toBe("W1+3");
  });

  it("leaves other dimensions alone when built with agents", () => {
    expect(testsFor(getDimension("data"), { ...plain, builtWithAgents: true })).toHaveLength(5);
  });

  it("keeps P2 and P4 open for a team of one, and only for a team of one", () => {
    const solo = { ...plain, teamOfOne: true };
    expect(getDimension("people").tests.filter((t) => isOpenForVenture(t.id, solo)).map((t) => t.id)).toEqual(["P2", "P4"]);
    expect(getDimension("people").tests.some((t) => isOpenForVenture(t.id, plain))).toBe(false);
  });
});

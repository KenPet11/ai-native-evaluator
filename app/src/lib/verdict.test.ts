// The verdict rules: code, not a model, decides what counts.

import { describe, expect, it } from "vitest";
import { emptyAnswers, type Answers } from "./assessment-data";
import {
  dimensionVerdict,
  failingTests,
  quoteIsFounders,
  readDiffers,
  scoreAnswers,
  wordsOnly,
  type ModelTestAnswer,
} from "./verdict";
import { DIMENSIONS } from "./standard";

/** A fictional venture with a few words in two dimensions. */
function harborDesk(change: (a: Answers) => void = () => {}): Answers {
  const answers = emptyAnswers();
  answers.venture = {
    name: "Harbor Desk",
    oneLine: "Agents that answer tenant requests for small property managers",
    serves: "Property managers with under 200 units",
    stage: "selling",
    teamSize: "2-5",
    builtWithAgents: "no",
    competitors: "",
  };
  answers.dimensions.data.runsToday =
    "Every ticket, reply and correction is written to our Postgres run log, and the next run reads the last 50 corrections.\nWe plan to add a glossary next quarter.";
  answers.dimensions.strategy.runsToday = "Our objective: resolve 80% of tenant requests without a person, checked weekly from the ticket records.";
  answers.dimensions.data.reads = { D1: "yes", D3: "yes" };
  change(answers);
  return answers;
}

const yes = (id: string, quote: string): ModelTestAnswer => ({ id, verdict: "yes", quote, evidence: "It runs.", question: "" });

describe("dimensionVerdict", () => {
  it("meets the standard only when every test is Yes", () => {
    expect(dimensionVerdict(["yes", "yes"])).toBe("meets");
    expect(dimensionVerdict(["yes", "unconfirmed"])).toBe("unconfirmed");
    expect(dimensionVerdict(["yes", "no", "unconfirmed"])).toBe("falls_short");
    expect(dimensionVerdict([])).toBe("unconfirmed");
  });
});

describe("readDiffers", () => {
  it("flags reading Yes when it is not, and No when it is", () => {
    expect(readDiffers("yes", "unconfirmed")).toBe(true);
    expect(readDiffers("yes", "no")).toBe(true);
    expect(readDiffers("no", "yes")).toBe(true);
    expect(readDiffers("yes", "yes")).toBe(false);
    expect(readDiffers("no", "unconfirmed")).toBe(false);
    expect(readDiffers("not_sure", "no")).toBe(false);
    expect(readDiffers(null, "yes")).toBe(false);
  });
});

describe("quoteIsFounders", () => {
  const founder = wordsOnly("Every ticket, reply and correction is written to our Postgres run log.\nWe plan to add a glossary.");

  it("finds the founder's words despite case, punctuation and line breaks", () => {
    expect(quoteIsFounders("every ticket reply and correction is written", founder)).toBe(true);
    expect(quoteIsFounders("“Every ticket, reply, and correction” is written", founder)).toBe(true);
    expect(quoteIsFounders("run log. We plan to add", founder)).toBe(true);
  });

  it("accepts parts joined by an ellipsis, in order only", () => {
    expect(quoteIsFounders("Every ticket ... our Postgres run log", founder)).toBe(true);
    expect(quoteIsFounders("our Postgres run log … Every ticket", founder)).toBe(false);
  });

  it("refuses a changed word, a partial word and a quote too short to show anything", () => {
    expect(quoteIsFounders("every ticket and correction is written", founder)).toBe(false);
    expect(quoteIsFounders("ticket reply and correct", founder)).toBe(false);
    expect(quoteIsFounders("run log", founder)).toBe(false);
    expect(quoteIsFounders("", founder)).toBe(false);
  });
});

describe("scoreAnswers", () => {
  it("keeps a Yes whose quote is the founder's, and makes one with an invented quote Unconfirmed", () => {
    const scorecard = scoreAnswers(harborDesk(), [
      yes("D3", "Every ticket, reply and correction is written to our Postgres run log"),
      yes("D1", "People and agents share one Notion knowledge base"),
    ]);
    const data = scorecard.dimensions.find((d) => d.id === "data")!;
    const d3 = data.tests.find((t) => t.id === "D3")!;
    const d1 = data.tests.find((t) => t.id === "D1")!;
    expect(d3).toMatchObject({ verdict: "yes", quoteNotFound: false });
    expect(d3.quote).toContain("Postgres");
    expect(d1).toMatchObject({ verdict: "unconfirmed", quote: null, quoteNotFound: true, founderRead: "yes" });
    expect(d1.question).toBeTruthy();
    expect(scorecard.quotesNotFound).toBe(1);
  });

  it("keeps a No but drops a quote it cannot find, and asks only for Unconfirmed", () => {
    const scorecard = scoreAnswers(harborDesk(), [
      { id: "D2", verdict: "no", quote: "We plan to add a glossary next quarter.", evidence: "Only a plan.", question: "Ignored" },
      { id: "D4", verdict: "no", quote: "We never launch anything quickly", evidence: "Slow.", question: "" },
      { id: "D5", verdict: "unconfirmed", quote: "", evidence: "Not mentioned.", question: "Who owns the knowledge base?" },
    ]);
    const tests = scorecard.dimensions.find((d) => d.id === "data")!.tests;
    expect(tests.find((t) => t.id === "D2")).toMatchObject({ verdict: "no", question: null });
    expect(tests.find((t) => t.id === "D2")!.quote).toContain("glossary");
    expect(tests.find((t) => t.id === "D4")).toMatchObject({ verdict: "no", quote: null, quoteNotFound: false });
    expect(tests.find((t) => t.id === "D5")).toMatchObject({ verdict: "unconfirmed", question: "Who owns the knowledge base?" });
    expect(scorecard.quotesNotFound).toBe(0);
  });

  it("answers a test the model skipped as Unconfirmed, with a question", () => {
    const scorecard = scoreAnswers(harborDesk(), []);
    const all = scorecard.dimensions.flatMap((d) => d.tests);
    expect(all.every((t) => t.verdict === "unconfirmed" && t.question)).toBe(true);
    expect(scorecard.testsTotal).toBe(36);
    expect(scorecard.dimensions.every((d) => d.verdict === "unconfirmed")).toBe(true);
  });

  it("keeps P2 and P4 open for a team of one, whatever the model says", () => {
    const answers = harborDesk((a) => {
      a.venture.teamSize = "1";
      a.dimensions.people.runsToday = "New hires review the agent's replies with me every Friday, and pay follows outcomes owned.";
    });
    const scorecard = scoreAnswers(answers, [
      yes("P2", "New hires review the agent's replies with me every Friday"),
      yes("P4", "pay follows outcomes owned"),
    ]);
    const people = scorecard.dimensions.find((d) => d.id === "people")!;
    for (const id of ["P2", "P4"]) {
      expect(people.tests.find((t) => t.id === id)).toMatchObject({ verdict: "unconfirmed", openUntilHiring: true, quote: null });
    }
    expect(scorecard.teamOfOne).toBe(true);
    expect(failingTests(scorecard).map((t) => t.id)).not.toContain("P2");
  });

  it("asks W1+3 instead of W1 and W3 of a venture built with agents", () => {
    const scorecard = scoreAnswers(harborDesk((a) => (a.venture.builtWithAgents = "yes")), []);
    const ids = scorecard.dimensions.find((d) => d.id === "workflow")!.tests.map((t) => t.id);
    expect(ids).toEqual(["W1+3", "W2", "W4", "W5", "W6"]);
    expect(scorecard.testsTotal).toBe(35);
  });

  it("calls a venture AI native only when every dimension meets the standard", () => {
    const answers = harborDesk((a) => {
      for (const d of DIMENSIONS) a.dimensions[d.id].runsToday = `In ${d.id} everything on the list runs today and is logged.`;
    });
    const all = DIMENSIONS.flatMap((d) => d.tests.map((t) => yes(t.id, `In ${d.id} everything on the list runs today`)));
    expect(scoreAnswers(answers, all).aiNative).toBe(true);
    expect(scoreAnswers(answers, all.slice(1)).aiNative).toBe(false);
  });

  it("lists the tests not met with No first", () => {
    const scorecard = scoreAnswers(harborDesk(), [
      { id: "S1", verdict: "unconfirmed", quote: "", evidence: "", question: "What is it?" },
      { id: "D2", verdict: "no", quote: "We plan to add a glossary", evidence: "", question: "" },
    ]);
    const ids = failingTests(scorecard).map((t) => t.id);
    expect(ids[0]).toBe("D2");
    expect(ids).toContain("S1");
  });
});

// The quality check: what each of its two calls is given, how its answers are
// scored, and how agreement with the evaluator is counted.

import type OpenAI from "openai";
import { describe, expect, it } from "vitest";
import { emptyAnswers, type Answers } from "./assessment-data";
import { agreementBetween, QUALITY_RULES, readRules, RULES_SYSTEM_PROMPT, runQualityCheck, type QualityRuleId } from "./quality-check";
import type { EvaluationReport } from "./report";
import { scoreAnswers } from "./verdict";

function answers(change: (a: Answers) => void = () => {}): Answers {
  const a = emptyAnswers();
  a.venture = {
    name: "Harbor Desk",
    oneLine: "Agents answer carriers' questions overnight",
    serves: "Small freight brokerages",
    stage: "selling",
    teamSize: "2-5",
    builtWithAgents: "no",
    competitors: "",
  };
  a.dimensions.data.runsToday = "Every correction a broker makes is logged and the agents read the log before the next run.";
  change(a);
  return a;
}

function report(a: Answers): EvaluationReport {
  return {
    venture: { name: a.venture.name, oneLine: a.venture.oneLine },
    summary: "You answer carriers overnight.",
    scorecard: scoreAnswers(a, [
      { id: "D3", verdict: "yes", quote: "Every correction a broker makes is logged", evidence: "Logged and used.", question: "" },
      { id: "D1", verdict: "unconfirmed", quote: "", evidence: "Not said.", question: "Who reads the knowledge base?" },
    ]),
    notes: {},
    nextMoves: [],
    sources: [],
    wordsCutShort: false,
  };
}

const allRules = (verdict: "pass" | "fail") => QUALITY_RULES.map((r) => ({ id: r.id, note: verdict === "fail" ? `${r.id} fails.` : "", verdict }));

describe("the rules' instructions", () => {
  it("leave out the tests the app itself sets for a team of one", () => {
    const one = answers((a) => (a.venture.teamSize = "1"));
    const open = scoreAnswers(one, []).dimensions.find((d) => d.id === "people")!.tests.find((t) => t.openUntilHiring)!;
    expect(RULES_SYSTEM_PROMPT).toContain(`"${open.evidence}"`);
  });
});

describe("readRules", () => {
  it("counts passes and keeps notes only for failed rules", () => {
    const rules = allRules("pass").map((r) => (r.id === "Q2" ? { ...r, verdict: "fail" as const, note: " D1 is a plan. " } : { ...r, note: "fine" }));
    expect(readRules({ rules })).toMatchObject({ passed: 9, total: 10, notes: { Q2: "D1 is a plan." } });
  });

  it("refuses a reply that misses a rule or answers one twice", () => {
    expect(readRules({ rules: allRules("pass").slice(1) })).toBeNull();
    const twice = allRules("pass");
    twice[1] = { ...twice[0] };
    expect(readRules({ rules: twice })).toBeNull();
  });
});

describe("agreementBetween", () => {
  it("compares the tests both answer, leaving out tests open until hiring", () => {
    const one = answers((a) => (a.venture.teamSize = "1"));
    const evaluator = scoreAnswers(one, []);
    const judge = scoreAnswers(one, [{ id: "D1", verdict: "no", quote: "", evidence: "", question: "" }]);
    const { agreement, compared } = agreementBetween(evaluator, judge);
    expect(compared).toBe(34); // 36 tests, less P2 and P4
    expect(agreement).toBeCloseTo(33 / 34);
  });
});

describe("runQualityCheck", () => {
  it("answers the tests blind to the report, checks the report against every rule, and scores both", async () => {
    const a = answers();
    const sent: { name: string; input: string; store: unknown }[] = [];
    const openai = {
      responses: {
        create: async (body: { text: { format: { name: string } }; input: string; store: unknown }) => {
          sent.push({ name: body.text.format.name, input: body.input, store: body.store });
          const reply =
            body.text.format.name === "test_answers"
              ? {
                  answers: [
                    { id: "D3", quote: "Every correction a broker makes is logged", evidence: "", verdict: "yes", question: "" },
                    { id: "D1", quote: "words the founder never wrote", evidence: "", verdict: "yes", question: "" },
                  ],
                }
              : { rules: allRules("pass").map((r) => (r.id === ("Q7" as QualityRuleId) ? { ...r, verdict: "fail", note: "Q7 note." } : r)) };
          const text = JSON.stringify(reply);
          return { model: "judge-x", status: "completed", output: [], output_text: text, usage: { input_tokens: 10, output_tokens: 5 } };
        },
      },
    } as unknown as OpenAI;

    const check = await runQualityCheck(openai, a, report(a));

    const testsCall = sent.find((c) => c.name === "test_answers")!;
    const rulesCall = sent.find((c) => c.name === "report_rules")!;
    expect(testsCall.input).not.toContain("<report>");
    expect(rulesCall.input).toContain("<report>");
    expect(rulesCall.input).toContain("Every correction a broker makes is logged");
    expect(sent.every((c) => c.store === false)).toBe(true);

    expect(check).toMatchObject({ passed: 9, total: 10, notes: { Q7: "Q7 note." }, model: "judge-x", compared: 36 });
    expect(check.checks.Q7).toBe("fail");
    // A Yes whose quote is not in the founder's words is scored Unconfirmed, as the evaluator's would be.
    expect(check.judgeVerdicts).toMatchObject({ D3: "yes", D1: "unconfirmed" });
    expect(check.agreement).toBe(1);
    expect(check.promptVersion).toMatch(/^[0-9a-f]{16}$/);
  });
});

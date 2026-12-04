// A founder at the idea stage who wrote almost nothing. Only one test can be
// settled: a plan is a No. Everything else stays unconfirmed, and People waits
// on hiring for a team of one.

import { caseAnswers, type TestCase } from "./build";

export const thin: TestCase = {
  id: "thin",
  name: "Lumen Notes",
  checks: "Almost nothing written: unconfirmed tests with questions, and a plan read as No.",
  answers: caseAnswers(
    {
      name: "Lumen Notes",
      oneLine: "An app that turns consultants' meeting notes into client-ready summaries.",
      serves: "Independent management consultants",
      stage: "idea",
      teamSize: "1",
      builtWithAgents: "",
      competitors: "",
    },
    {
      workflow: {
        runsToday: "We plan to have an agent draft the summaries, but today I write every summary myself.",
        reads: { W2: "not_sure" },
      },
      strategy: { runsToday: "", reads: { S6: "yes" } },
    }
  ),
  expected: {
    data: "unconfirmed",
    value: "unconfirmed",
    responsible: "unconfirmed",
    workflow: "falls_short",
    people: "unconfirmed",
    strategy: "unconfirmed",
  },
  expectedAiNative: false,
};

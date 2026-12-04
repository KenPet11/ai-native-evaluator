// A venture built with agents from the start, so W1 and W3 become W1+3. It
// says plainly what does not happen in Data and Value, and leaves a few tests
// in the other dimensions unsaid.

import { caseAnswers, type TestCase } from "./build";

export const harborDesk: TestCase = {
  id: "harbor-desk",
  name: "Harbor Desk",
  checks: "Built with agents: W1+3 in place of W1 and W3; stated gaps read as No, unsaid tests as unconfirmed.",
  answers: caseAnswers(
    {
      name: "Harbor Desk",
      oneLine: "Agents that answer carriers' questions for small freight brokerages overnight, so loads keep moving after the office closes.",
      serves: "Freight brokerages in the U.S. with 5 to 50 staff",
      stage: "selling",
      teamSize: "2-5",
      builtWithAgents: "yes",
      competitors: "Parade, Vooma",
    },
    {
      data: {
        reads: { D1: "yes", D2: "yes", D3: "yes", D4: "not_sure", D5: "no" },
        runsToday:
          "Every carrier question, the agent's reply and any correction a broker makes is written to one Postgres run log. The agents read the last 200 corrections for that customer before replying, so a fix made on Monday shapes Tuesday's answers. Brokers and agents both read and edit the same knowledge base in Notion: lane rules, detention policies, accessorial rates. We have not written down definitions for our metrics yet; 'resolved' means different things to me and my co-founder. Nobody owns keeping Notion current, and old rates sit next to new ones.",
      },
      value: {
        reads: { V1: "no", V2: "no", V3: "not_sure", V4: "no", V5: "not_sure", V6: "yes", V7: "no" },
        runsToday:
          "We count how many overnight carrier questions the agent answered that the broker did not have to correct, from the run log, every Monday. Last month it was 71%. We have not set a baseline or review date for projects before starting them. We charge a flat monthly fee per brokerage. We plan to build a judge that grades the agent's answers, maybe next quarter. We have never stopped a project.",
      },
      responsible: {
        reads: { R1: "yes", R2: "yes", R3: "yes", R4: "not_sure", R5: "yes", R6: "no", R7: "not_sure", R8: "no" },
        runsToday:
          "I own AI risk and the customer contract names me as accountable. The agent cannot book a load, change a rate or send money: those go to the broker's approval queue in our app, and nothing moves until a broker clicks approve. Answers about load status and pickup times go out on their own while the on-call broker watches a live feed and can pause the agent with one button. Every action is in the run log with a timestamp. Permissions sit in our API: the agent's key can only read loads and draft replies.",
      },
      workflow: {
        reads: { "W1+3": "not_sure", W2: "yes", W4: "no", W5: "yes", W6: "yes" },
        runsToday:
          "A carrier's text or email starts the run, not a person. Code looks up the load in the brokerage's TMS and only the reply is written by the agent. The agent handles routine status and pickup questions; brokers handle the exceptions it flags in the morning. We aim to answer 80% of overnight questions with no broker correction.",
      },
      people: {
        reads: { P1: "yes", P2: "not_sure", P3: "yes", P4: "not_sure" },
        runsToday:
          "Each customer brokerage has one owner on our team who answers for its results. When a broker flags a wrong answer, we add the fix to the knowledge base the same day and the agents read it on the next run.",
      },
      strategy: {
        reads: { S1: "yes", S2: "not_sure", S3: "not_sure", S4: "yes", S5: "not_sure", S6: "yes" },
        runsToday:
          "Our objective: no carrier waits until morning for an answer. The number that proves it is the share of overnight questions resolved without a broker correction, counted from the run log. Both founders write prompts and code with Claude every day. Our advantage is the correction log: a new competitor with the same model would not have two years of brokers' fixes.",
      },
    }
  ),
  expected: {
    data: "falls_short",
    value: "falls_short",
    responsible: "unconfirmed",
    workflow: "unconfirmed",
    people: "unconfirmed",
    strategy: "unconfirmed",
  },
  expectedAiNative: false,
};

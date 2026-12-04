// A venture that shows every test running today, in words the evaluator can
// quote. Every dimension meets the standard, so it is AI native.

import { caseAnswers, type TestCase } from "./build";

const ALL_YES = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, "yes" as const]));

export const ledgerline: TestCase = {
  id: "ledgerline",
  name: "Ledgerline",
  checks: "Every test shown running: all six dimensions meet the standard, and the venture is AI native.",
  answers: caseAnswers(
    {
      name: "Ledgerline",
      oneLine: "AI-run bookkeeping and month-end close for independent restaurants.",
      serves: "Independent restaurants and small restaurant groups in the U.S.",
      stage: "selling",
      teamSize: "6-20",
      builtWithAgents: "yes",
      competitors: "Restaurant365, Bench",
    },
    {
      data: {
        reads: ALL_YES(["D1", "D2", "D3", "D4", "D5"]),
        runsToday:
          "Our bookkeepers and our agents work from one knowledge base in our own Postgres: every restaurant's chart of accounts, vendor rules and close checklist. Both read it and both update it. Every term we report, from 'prime cost' to 'closed month', has one written definition in our glossary, and the dashboards compute from those definitions. Every agent run, every correction a bookkeeper makes and every approval decision is logged, and the next run for that restaurant reads all of it first. Last month we launched a new AI use, matching delivery-app payouts, in four days from decision to live. Our head of operations owns the knowledge base: each fact carries the date it was set, and when a vendor rule changes the new rule replaces the old one; we never keep both.",
      },
      value: {
        reads: ALL_YES(["V1", "V2", "V3", "V4", "V5", "V6", "V7"]),
        runsToday:
          "Before any project starts we write down its measure, the baseline and a review date. Our cost per accepted reconciliation includes model spend and the minutes bookkeepers spend reviewing, and we report it monthly. Each quarter we move budget and engineering hours to the projects whose measured results are best. We charge restaurants per month closed on time and correct, not per seat. Stopping projects is routine: we stopped two last quarter when they missed their review-date targets. Our main measure is the share of transactions categorized correctly as first proposed, counted from the correction log; it was 94% last month. A judge grades every categorization against our written standard, and we checked it against 500 calls the two founders made themselves, where it agreed 96% of the time, so nobody reads every output.",
      },
      responsible: {
        reads: ALL_YES(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"]),
        runsToday:
          "Our COO owns AI risk end to end, and our website's trust page names her as accountable. The agent cannot move money, email a restaurant, delete a record or file anything with a tax authority without a person approving it first. Routine categorizations post on their own while the on-duty bookkeeper watches a live queue and can pause any agent with one switch. Permissions are enforced by our ledger service's access rules, not by prompt instructions, and every quarter we run tests that try each blocked action and confirm the control stops it. Every agent action is written to an audit trail with its inputs and outputs. After a mis-posted payroll entry in March we added an approval step, and we removed the approval on bank-fee categorization after six months without an error. We keep a written action list that sorts everything the agent can do into does alone, needs a person, and never does. A separate checking model, from a different provider, reviews each close before any restaurant sees its numbers.",
      },
      workflow: {
        reads: ALL_YES(["W1+3", "W2", "W4", "W5", "W6"]),
        runsToday:
          "We set the target before we built: close a restaurant's month in two days, and we measure every close against it; last quarter the median was 1.6 days. Agents do the routine categorizing and matching; bookkeepers handle the exceptions the agents flag and improve the rules. When the newest model could read scanned invoices reliably, we redesigned invoice intake around it within a month. Work starts when a bank feed or a point-of-sale export arrives, not when someone types a prompt. Plain code pulls the feeds and does the arithmetic, and agents handle only the steps that need judgment, like categorizing an unfamiliar vendor.",
      },
      people: {
        reads: ALL_YES(["P1", "P2", "P3", "P4"]),
        runsToday:
          "Each restaurant has one named owner on our team who answers for its close, however much of the work the agents did. New hires spend their first month reviewing agent closes side by side with a senior bookkeeper. When anyone catches an agent mistake, the fix goes into the shared rules the same day and every agent uses it on its next run. Our written hiring, pay and promotion criteria reward the closes a person owns and the colleagues they have trained.",
      },
      strategy: {
        reads: ALL_YES(["S1", "S2", "S3", "S4", "S5", "S6"]),
        runsToday:
          "Our objective, in one sentence: every restaurant we serve knows its true numbers within two days of month end. Each team has a written objective that states how it rolls up into that one, and we review them together every quarter. We adopt each AI advance where it makes our closes faster or more accurate, as we did with scanned invoices. The number that proves it is the share of closes delivered correct within two days, checked from our close records. Our advantage is three years of bookkeepers' corrections and our written categorization standard and judge, which a competitor with the same model cannot copy. Both founders build with Claude every day, writing the agents' prompts and code themselves.",
      },
    }
  ),
  expected: {
    data: "meets",
    value: "meets",
    responsible: "meets",
    workflow: "meets",
    people: "meets",
    strategy: "meets",
  },
  expectedAiNative: true,
};

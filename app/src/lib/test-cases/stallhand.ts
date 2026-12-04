// A two-sided marketplace, not built with agents, so W1 and W3 are asked as
// they are. Responsible AI is shown in full and meets the standard; the old
// way of working is not retired, launches take weeks and the number it
// reports counts usage, so three dimensions fall short.

import { caseAnswers, type TestCase } from "./build";

export const stallhand: TestCase = {
  id: "stallhand",
  name: "Stallhand",
  checks: "A marketplace: one dimension meets the standard in full; usage counted as the outcome reads as No.",
  answers: caseAnswers(
    {
      name: "Stallhand",
      oneLine: "A marketplace that matches farmers' market vendors with vetted weekend staff.",
      serves: "Vendors at farmers' markets in the Pacific Northwest, and the people who staff their stalls",
      stage: "selling",
      teamSize: "6-20",
      builtWithAgents: "no",
      competitors: "Instawork, Wonolo",
    },
    {
      data: {
        reads: { D1: "yes", D2: "yes", D3: "yes", D4: "no", D5: "not_sure" },
        runsToday:
          "Our staff and our matching agents read and update one shared vendor and worker database. Terms like 'filled shift' and 'no-show' each have one written definition in our handbook, and the reports use them. Every match, every correction a coordinator makes and every cancellation is logged, and the matching agent reads the corrections for that market before its next run. Launching a new AI use still takes us about six weeks, because each one needs its own data cleanup first.",
      },
      value: {
        reads: { V1: "yes", V2: "yes", V3: "not_sure", V4: "not_sure", V5: "not_sure", V6: "not_sure", V7: "not_sure" },
        runsToday:
          "Every project starts with a written measure, a baseline and a review date. Our cost per filled shift includes what the models cost and the minutes coordinators spend reviewing matches.",
      },
      responsible: {
        reads: { R1: "yes", R2: "yes", R3: "yes", R4: "yes", R5: "yes", R6: "yes", R7: "yes", R8: "yes" },
        runsToday:
          "Our head of operations owns AI risk end to end, and our terms of service name her role as accountable. A person approves before the agent pays a worker, messages a vendor, cancels a shift or deletes any record. Routine shift reminders go out on their own while a coordinator watches the live queue and can stop the agent with one click. Permissions are enforced by our booking service, not by instructions in a prompt, and every month we test that each blocked action is actually refused. Every agent action is written to an audit log. After a double-booking incident in May we added an approval step for same-day changes, and we removed approval for reminder texts after three months without an error. We keep a written list of every action the agent can take, sorted into does alone, needs a person, and never does. A separate checking service reviews every proposed match before a vendor sees it.",
      },
      workflow: {
        reads: { W1: "yes", W2: "yes", W3: "no", W4: "not_sure", W5: "yes", W6: "yes" },
        runsToday:
          "We measured how long matching took by hand, rebuilt it around the matching agent, and measured it again: from two days to four hours. The agent does the routine matching; coordinators handle the exceptions it flags and improve its rules. Dispatchers still match shifts by phone for half our markets, so the old way is still running. A vendor's posted shift starts the run, not a person. Plain code checks availability and pay rates; the agent only ranks the candidates.",
      },
      people: {
        reads: { P1: "yes", P2: "yes", P3: "yes", P4: "not_sure" },
        runsToday:
          "Each market has one owner on our team who answers for its fill rate, however much of the matching the agent did. New coordinators spend their first two weeks reviewing the agent's matches beside a senior coordinator. When anyone catches a bad match, the fix goes into the shared matching rules within two days and everyone works from it.",
      },
      strategy: {
        reads: { S1: "yes", S2: "not_sure", S3: "not_sure", S4: "yes", S5: "not_sure", S6: "not_sure" },
        runsToday:
          "Our objective in one sentence: every vendor's stall is staffed every market day. The number we report to the board is weekly sign-ups, of vendors and of workers.",
      },
    }
  ),
  expected: {
    data: "falls_short",
    value: "unconfirmed",
    responsible: "meets",
    workflow: "falls_short",
    people: "unconfirmed",
    strategy: "falls_short",
  },
  expectedAiNative: false,
};

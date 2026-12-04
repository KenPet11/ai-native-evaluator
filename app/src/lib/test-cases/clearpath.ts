// A healthcare venture built with agents. Its workflow and its people meet the
// standard, but its agent files with insurers without a person's approval, and
// it prices by seat, so Responsible AI and Value fall short.

import { caseAnswers, type TestCase } from "./build";

export const clearpath: TestCase = {
  id: "clearpath",
  name: "Clearpath Intake",
  checks: "Healthcare: an agent that acts without approval fails oversight; two dimensions meet in full.",
  answers: caseAnswers(
    {
      name: "Clearpath Intake",
      oneLine: "Agents that prepare and track prior-authorization requests for physical therapy clinics.",
      serves: "Independent physical therapy clinics in the U.S.",
      stage: "building",
      teamSize: "2-5",
      builtWithAgents: "yes",
      competitors: "",
    },
    {
      data: {
        reads: { D1: "yes", D2: "not_sure", D3: "not_sure", D4: "not_sure", D5: "not_sure" },
        runsToday:
          "Our clinic staff and our agents read and update one shared payer-rules library: each insurer's forms, codes and deadlines.",
      },
      value: {
        reads: { V1: "not_sure", V2: "not_sure", V3: "not_sure", V4: "no", V5: "not_sure", V6: "not_sure", V7: "not_sure" },
        runsToday: "We bill each clinic per seat, per month.",
      },
      responsible: {
        reads: { R1: "yes", R2: "no", R3: "not_sure", R4: "not_sure", R5: "yes", R6: "not_sure", R7: "not_sure", R8: "not_sure" },
        runsToday:
          "Our CEO owns AI risk, and our business associate agreement names her as accountable. The agent submits authorization requests to insurers on its own; we review a sample of them afterwards. Every action the agent takes, from preparing a request to sending it, is logged with its inputs and outputs.",
      },
      workflow: {
        reads: { "W1+3": "yes", W2: "yes", W4: "yes", W5: "yes", W6: "yes" },
        runsToday:
          "We set a target before building: a complete authorization request within one business day of the referral, and we measure every request against it; last month 92% made it. Agents do the routine form filling and status checks; our two coordinators handle denials and improve the agents' instructions. When the newest models could read faxed referrals reliably, we redesigned intake around that within three weeks. A referral arriving from the clinic's system starts each run, not a person typing a prompt. Plain code pulls the patient's coverage and fills the fixed fields; the agent only writes the clinical justification.",
      },
      people: {
        reads: { P1: "yes", P2: "yes", P3: "yes", P4: "yes" },
        runsToday:
          "Each clinic has one owner on our team who answers for its approvals, whatever share of the work the agents did. Our two new hires review the agents' denied-request drafts every morning with our clinical lead. When anyone catches an agent mistake, the fix goes into the shared payer rules the same day and every agent uses it on its next run. Our written hiring, pay and promotion criteria reward the clinics a person owns and the colleagues they train.",
      },
      strategy: {
        reads: { S1: "yes", S2: "not_sure", S3: "not_sure", S4: "not_sure", S5: "not_sure", S6: "not_sure" },
        runsToday: "Our objective: no patient waits more than two days for therapy because of paperwork.",
      },
    }
  ),
  expected: {
    data: "unconfirmed",
    value: "falls_short",
    responsible: "falls_short",
    workflow: "meets",
    people: "meets",
    strategy: "unconfirmed",
  },
  expectedAiNative: false,
};

// The quality check's ten yes/no rules for a report (quality-check.ts runs
// them). Kept apart so the admin screens can show them without loading the
// server code.

export const QUALITY_RULES = [
  { id: "Q1", text: "The summary says what the venture does and for whom as the founder described it, and adds no fact about the venture that the founder did not give." },
  { id: "Q2", text: "Every Yes rests on a quote that shows the test running today, not only a mention of its topic or a plan." },
  { id: "Q3", text: "Every No rests on a quote where the founder says the thing is planned, missing or not done." },
  { id: "Q4", text: "No test is left Unconfirmed when the founder's words clearly settle it one way or the other." },
  { id: "Q5", text: "Each question on an Unconfirmed test asks for one fact the founder can give, and its answer would settle that test." },
  { id: "Q6", text: "Each dimension's note agrees with that dimension's verdict and with its tests' verdicts." },
  { id: "Q7", text: "Each next move, if done, would turn the test it names to Yes." },
  { id: "Q8", text: "Each next move is a concrete action the team could start this month, not general advice." },
  { id: "Q9", text: "The report never calls the venture AI native, or praises it, beyond what its verdicts show." },
  { id: "Q10", text: "Any market context or competitor in the summary comes from the founder's answers or the report's listed sources." },
] as const;

export type QualityRuleId = (typeof QUALITY_RULES)[number]["id"];

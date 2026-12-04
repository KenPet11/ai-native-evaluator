// The standard the evaluator judges a venture against: the six dimensions of
// AI strategy and their yes/no tests.
//
// 25 tests come from the Course Companion's chapter 2, one for each part of a
// dimension's "Meets the standard" row. 11 come from the class's own standard,
// AI native 2026, where it asks for something chapter 2 does not
// (source: "ai-native-2026"). Each test names the Companion chapter that
// teaches how to meet it, for the report's next moves.
//
// A dimension meets the standard only when every one of its tests is Yes. Any
// No means it falls short. Otherwise it is unconfirmed. verdict.ts applies
// that rule in code; no model decides it.

export type DimensionId = "data" | "value" | "responsible" | "workflow" | "people" | "strategy";

export interface StandardTest {
  /** Short id shown with the test, for example "D1". */
  id: string;
  text: string;
  source: "chapter-2" | "ai-native-2026";
  /** The Companion chapter that teaches how to meet it. */
  chapter: number;
}

export interface Dimension {
  id: DimensionId;
  name: string;
  /** Its heading on the venture canvas, and the class that teaches it. */
  canvasHeading: string;
  taughtIn: string;
  /** What the dimension is, from chapter 2. */
  definition: string;
  tests: StandardTest[];
  /** Chapter 2's questions to ask. */
  questions: string[];
}

export const DIMENSIONS: Dimension[] = [
  {
    id: "data",
    name: "Data and infrastructure",
    canvasHeading: "Knowledge",
    taughtIn: "Class 1",
    definition:
      "Whether what the venture knows (its data, documents, decisions and expertise) lives where AI systems can read it, trust it and act on it.",
    tests: [
      { id: "D1", text: "People and agents read and update one shared knowledge base.", source: "chapter-2", chapter: 6 },
      { id: "D2", text: "Key terms and metrics have one definition.", source: "chapter-2", chapter: 6 },
      { id: "D3", text: "Every run, correction and decision is recorded and used in the next run.", source: "chapter-2", chapter: 14 },
      { id: "D4", text: "A new AI use launches in days.", source: "chapter-2", chapter: 8 },
      {
        id: "D5",
        text: "One person owns keeping the knowledge base current: each fact is dated, and a newer fact replaces the old one instead of sitting beside it.",
        source: "ai-native-2026",
        chapter: 6,
      },
    ],
    questions: [
      "Where does the knowledge an AI system would need actually live?",
      "Can a new AI project use it without a cleanup project first?",
      "Does anything an AI system does get written back for the next run?",
    ],
  },
  {
    id: "value",
    name: "Value realization",
    canvasHeading: "Quality",
    taughtIn: "Class 2",
    definition:
      "Whether the venture defines what AI should improve before work starts, measures it against a baseline (how the work ran before you changed it), and lets the results decide what continues.",
    tests: [
      { id: "V1", text: "Every project names its measure, baseline and review date before work starts.", source: "chapter-2", chapter: 18 },
      { id: "V2", text: "The cost per accepted outcome counts model costs and review time.", source: "chapter-2", chapter: 18 },
      { id: "V3", text: "Evidence decides where the next dollar and hour go.", source: "chapter-2", chapter: 15 },
      { id: "V4", text: "Prices follow the outcomes AI delivers.", source: "chapter-2", chapter: 18 },
      { id: "V5", text: "Stopping a project that does not pay off is routine.", source: "chapter-2", chapter: 18 },
      {
        id: "V6",
        text: "At least one measure counts whether the AI's output was right or usable as it came, taken from records, not from usage, hours saved or what users say.",
        source: "ai-native-2026",
        chapter: 9,
      },
      {
        id: "V7",
        text: "A judge that has been checked against the founders' own calls grades the work, so nobody has to read every output.",
        source: "ai-native-2026",
        chapter: 9,
      },
    ],
    questions: [
      "What did the last AI project promise, and did anyone check?",
      "What does one accepted outcome cost, counting the time people spend reviewing?",
      "Has the venture ever stopped an AI project?",
    ],
  },
  {
    id: "responsible",
    name: "Responsible AI",
    canvasHeading: "Oversight",
    taughtIn: "Class 3",
    definition:
      "Whether the venture runs AI through a management system (leadership, policies, oversight and accountability) that matches oversight to risk and makes clear who answers when something goes wrong.",
    tests: [
      { id: "R1", text: "One senior leader owns AI risk end to end, and the venture publishes who is accountable.", source: "chapter-2", chapter: 12 },
      {
        id: "R2",
        text: "A person approves before an AI system spends money, contacts a customer, deletes anything or takes a step that is hard to undo.",
        source: "chapter-2",
        chapter: 12,
      },
      { id: "R3", text: "Lower-risk work runs while people watch and can stop it.", source: "chapter-2", chapter: 12 },
      {
        id: "R4",
        text: "The software enforces permissions, not an instruction in a prompt, and the venture has tested what each control actually stops.",
        source: "chapter-2",
        chapter: 13,
      },
      { id: "R5", text: "Every AI action leaves a trace.", source: "chapter-2", chapter: 14 },
      { id: "R6", text: "Approval points move with the record: tighter after an incident, looser where runs prove safe.", source: "chapter-2", chapter: 15 },
      {
        id: "R7",
        text: "Every action the AI can take is sorted into what it does alone, what needs a person and what it never does.",
        source: "ai-native-2026",
        chapter: 12,
      },
      { id: "R8", text: "Something other than the AI that did the work checks it before anyone relies on it.", source: "ai-native-2026", chapter: 9 },
    ],
    questions: [
      "Who answers if an AI system harms a customer?",
      "What can AI do without a person approving it?",
      "Could the venture reconstruct exactly what an AI system did last week?",
    ],
  },
  {
    id: "workflow",
    name: "Workflow redesign",
    canvasHeading: "Workflows",
    taughtIn: "Class 4",
    definition:
      "Rebuilding how work gets done around what AI can do better than people and what people can do better than AI, so managers can delegate jobs to AI instead of single tasks.",
    tests: [
      { id: "W1", text: "Core processes were measured, rebuilt for agents and measured again against the baseline.", source: "chapter-2", chapter: 11 },
      { id: "W2", text: "Agents do the routine work; people handle exceptions and improve the system.", source: "chapter-2", chapter: 11 },
      { id: "W3", text: "The old way of working is retired.", source: "chapter-2", chapter: 11 },
      { id: "W4", text: "Each new AI capability sets off the next redesign.", source: "chapter-2", chapter: 11 },
      {
        id: "W5",
        text: "The work starts from a trigger, such as a schedule, a file arriving or a customer's request, not from a person typing a prompt.",
        source: "ai-native-2026",
        chapter: 11,
      },
      { id: "W6", text: "Agents run only the steps that need reasoning, and plain code runs the rest.", source: "ai-native-2026", chapter: 11 },
    ],
    questions: [
      "Pick one core process. Did anyone measure it before AI arrived?",
      "Did its steps, roles and handoffs change, or did AI speed up one step?",
      "Who does the routine work today, people or agents?",
    ],
  },
  {
    id: "people",
    name: "Workforce and culture",
    canvasHeading: "People and culture",
    taughtIn: "Class 5",
    definition: "How the venture organizes its people and how they work together as AI systems take on more work.",
    tests: [
      { id: "P1", text: "Each outcome has one owner, who answers for the result whatever share of the work AI does.", source: "chapter-2", chapter: 17 },
      { id: "P2", text: "New hires build judgment by reviewing AI's work alongside someone experienced.", source: "chapter-2", chapter: 17 },
      { id: "P3", text: "When anyone catches an AI failure, the fix becomes how everyone works within days.", source: "chapter-2", chapter: 8 },
      { id: "P4", text: "Hiring, pay and promotion reward the outcomes people own and the colleagues they teach.", source: "ai-native-2026", chapter: 17 },
    ],
    questions: [
      "Who answers when an AI system gets something wrong?",
      "How does a new hire build judgment here?",
      "What happened the last time someone caught an AI failure?",
    ],
  },
  {
    id: "strategy",
    name: "Strategic clarity",
    canvasHeading: "Venture Objective",
    taughtIn: "Demo Day",
    definition:
      "Whether the venture's people and AI systems work toward a measurable objective and learn from the results, so the venture knows where it creates value and how it must improve as AI becomes more capable.",
    tests: [
      { id: "S1", text: "The founders state the objective in one sentence.", source: "chapter-2", chapter: 2 },
      { id: "S2", text: "Every team knows how its own objective rolls up into it.", source: "chapter-2", chapter: 17 },
      { id: "S3", text: "People use each advance in AI to make the venture more valuable.", source: "chapter-2", chapter: 19 },
      {
        id: "S4",
        text: "The founders name the number that proves the objective is being met: an outcome checked from records, not usage, time saved or volume.",
        source: "ai-native-2026",
        chapter: 15,
      },
      {
        id: "S5",
        text: "The venture's advantage is something a competitor with the same model can't get, such as its own data, its written standard and judge, or its record of what failed and what fixed it.",
        source: "ai-native-2026",
        chapter: 6,
      },
      { id: "S6", text: "The founders build with the AI themselves.", source: "ai-native-2026", chapter: 3 },
    ],
    questions: [
      "What is this venture trying to achieve, in one sentence?",
      "Which number would prove it is working?",
      "What would its people do with a much better model tomorrow?",
    ],
  },
];

/**
 * For a venture built with agents from the start, W1 and W3 become this one
 * test: it has no old process to measure or retire (chapter 2).
 */
export const AGENT_NATIVE_WORKFLOW_TEST: StandardTest = {
  id: "W1+3",
  text: "The core workflow has a measured target and results against it.",
  source: "chapter-2",
  chapter: 15,
};

/**
 * For a team of one, these stay Unconfirmed until it hires: the class's
 * standard calls them "open tests until there are people to coach and
 * decisions to make".
 */
export const OPEN_UNTIL_HIRING = new Set(["P2", "P4"]);

/** The Companion's chapters, by number, as the report names them. */
export const COMPANION_CHAPTERS: Record<number, string> = {
  1: "Introduction: the road map",
  2: "Six dimensions of AI strategy",
  3: "The apps you build in",
  4: "How GitHub works",
  5: "The model and its context",
  6: "The knowledge base",
  7: "Search and databases",
  8: "Skills",
  9: "Standards and evaluations",
  10: "Agents",
  11: "Workflows and automation",
  12: "Oversight and permissions",
  13: "Connectors and least privilege",
  14: "Traces, the run log and silent failure",
  15: "The dashboard and the decision log",
  16: "Agents that work as a team",
  17: "Organizing an AI venture",
  18: "The economics of an AI venture",
  19: "Path to production",
  20: "Glossary",
};

export function chapterLabel(chapter: number): string {
  return `Chapter ${chapter}: ${COMPANION_CHAPTERS[chapter]}`;
}

export const DIMENSION_IDS: DimensionId[] = DIMENSIONS.map((d) => d.id);

export function getDimension(id: DimensionId): Dimension {
  const found = DIMENSIONS.find((d) => d.id === id);
  if (!found) throw new Error(`Unknown dimension ${id}`);
  return found;
}

/** What the venture's profile changes about which tests apply. */
export interface VentureShape {
  /** Built with agents from the start: W1 and W3 become one test. */
  builtWithAgents: boolean;
  /** A team of one: P2 and P4 stay Unconfirmed until it hires. */
  teamOfOne: boolean;
}

/** The tests a dimension asks of this venture, in order. */
export function testsFor(dimension: Dimension, shape: VentureShape): StandardTest[] {
  if (dimension.id !== "workflow" || !shape.builtWithAgents) return dimension.tests;
  const tests: StandardTest[] = [];
  for (const test of dimension.tests) {
    if (test.id === "W1") tests.push(AGENT_NATIVE_WORKFLOW_TEST);
    else if (test.id !== "W3") tests.push(test);
  }
  return tests;
}

/** True when the test cannot be answered yet for this venture. */
export function isOpenForVenture(testId: string, shape: VentureShape): boolean {
  return shape.teamOfOne && OPEN_UNTIL_HIRING.has(testId);
}

/** Every test the standard defines, the agent-native variant included. */
export function allTests(): StandardTest[] {
  return [...DIMENSIONS.flatMap((d) => d.tests), AGENT_NATIVE_WORKFLOW_TEST];
}

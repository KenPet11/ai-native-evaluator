# The AI native evaluator: design

A founder answers questions about their venture. The evaluator judges it on the
six dimensions of AI strategy with yes/no tests, then writes a short report with
at most three next moves. It is the example app for the course Building AI
Ventures, and every student brings their own accounts and keys.

## The standard

The tests live in code, in [`app/src/lib/standard.ts`](../app/src/lib/standard.ts):
36 tests, 25 from chapter 2 of the course Companion and 11 from the class's own
standard, AI native 2026. Each test names the Companion chapter that teaches it.

| Dimension | Canvas heading | Tests |
|---|---|---|
| Data and infrastructure | Knowledge | D1 to D5 |
| Value realization | Quality | V1 to V7 |
| Responsible AI | Oversight | R1 to R8 |
| Workflow redesign | Workflows | W1 to W6 |
| Workforce and culture | People and culture | P1 to P4 |
| Strategic clarity | Venture Objective | S1 to S6 |

Each test is answered one of three ways:

- **Yes:** what the founder wrote or uploaded shows it running today.
- **No:** it is only a plan or an intention, or it does not happen.
- **Unconfirmed:** nothing they gave answers it. The report gives the question to ask.

A dimension **meets the standard** only when every test is Yes. Any No means it
**falls short**. Otherwise it is **unconfirmed**. Code applies this rule, not a
model. The report says "AI native" only when all six dimensions meet the standard.
There are no stages and no overall score.

Two kinds of venture are judged a little differently:

- **Built with agents from the start:** W1 and W3 become one test, W1+3, "The
  core workflow has a measured target and results against it." Such a venture
  has no old process to retire.
- **A team of one:** P2 and P4 stay Unconfirmed until it hires.

## What a founder sees

1. A welcome, then the venture: its name, what it does in one sentence, who it
   serves, how far along it is, team size, whether it was built with agents from
   the start, and (optional) competitors to search.
2. Six steps, one per dimension. Each shows the definition, the tests with the
   founder's own read (Yes / No / Not sure), a "What runs today" box, an optional
   upload, and chapter 2's questions as prompts.
3. A review, then the report in under a minute.

The report:

1. The venture in two or three sentences.
2. A scorecard: six rows, each with its verdict and tests met.
3. A short part per dimension: each test's answer with one line of evidence,
   where the founder's own read differs, and the question for each Unconfirmed
   test.
4. At most three next moves, each tied to a failing test and the Companion
   chapter that teaches it.

## The pipeline

- **First call (Claude Sonnet 5.5):** answers every test as structured data,
  quoting the founder. Code checks that each quote is in the founder's text; a
  Yes without a quote it can find becomes Unconfirmed. Code then sets each
  dimension's verdict.
- **Searches (Tavily):** a few on the venture's market and the competitors it names.
- **Knowledge base:** the Companion's 20 chapters, loaded with
  `npm run kb:load -- <companion folder>` and searched by meaning and keyword.
- **Second call (Claude Sonnet 5.5):** writes the report's words. Claude Haiku
  5.5 makes the small calls.
- **Quality check (OpenAI gpt-6.2-sol):** about ten yes/no rules for the report,
  and its own answer to every test, so the dashboard shows where it agrees with
  the evaluator.

## Privacy

Answers and reports stay in the founder's browser. The server sends them to the
model and search services to do the work, and saves only what the privacy page
lists: usage events, and for each report the verdicts, the founder's reads, the
quality check's pass/fail results and agreement, models, instruction versions and
duration. Never the venture's name, the founder's words, quotes, or the report.

## Build order

0. The first commit: the infrastructure of an earlier app by the teaching team, without its history or research.
1. The form, with the privacy page.
2. The database and the knowledge base.
3. Scoring and the report.
4. The quality check, the dashboard, and five fictional ventures as test cases.
5. Real runs on a test project, every screen walked, and the README rewritten.
6. The README followed from a fresh clone with real keys, a clean install and every test run on Windows, macOS and Linux, and a script policy: every page runs only scripts that carry its own nonce.

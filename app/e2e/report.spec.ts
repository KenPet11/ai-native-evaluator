// The report: generated from the review step, shown, kept, and downloaded.
//
// The test answers /api/assess itself with a fictional report, so no model,
// search service or database is reached.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_ACCESS_CODE, E2E_ADMIN_CODE } from "../playwright.config";
import { emptyAnswers, STORAGE_KEY, STEP_KEY, SEEN_WELCOME_KEY, type Answers } from "../src/lib/assessment-data";
import { encodeSseEvent } from "../src/lib/assess-stream";
import type { EvaluationReport } from "../src/lib/report";
import { scoreAnswers } from "../src/lib/verdict";

function harborDesk(): Answers {
  const answers = emptyAnswers();
  answers.venture = {
    name: "Harbor Desk",
    oneLine: "Agents answer freight brokers' carrier questions overnight.",
    serves: "Small freight brokerages",
    stage: "building",
    teamSize: "2-5",
    builtWithAgents: "no",
    competitors: "",
  };
  answers.dimensions.data.runsToday = "Every carrier answer goes into one shared knowledge base that the agents read before replying.";
  answers.dimensions.data.reads = { D1: "yes", D2: "yes" };
  return answers;
}

function harborDeskReport(answers: Answers): EvaluationReport {
  const scorecard = scoreAnswers(answers, [
    {
      id: "D1",
      verdict: "yes",
      quote: "one shared knowledge base that the agents read before replying",
      evidence: "Agents and people share one knowledge base.",
      question: "",
    },
    { id: "D2", verdict: "unconfirmed", quote: "", evidence: "Definitions are not mentioned.", question: "Where are your key terms defined?" },
  ]);
  return {
    venture: { name: "Harbor Desk", oneLine: answers.venture.oneLine },
    summary: "You answer freight brokers' carrier questions with agents overnight.",
    scorecard,
    notes: { data: "D1 runs: one shared knowledge base. D2 to D5 are unconfirmed." },
    nextMoves: [{ testId: "D2", chapter: 6, title: "Define your key terms once", action: "Write one glossary the agents read." }],
    sources: [{ title: "Freight brokerage software", url: "https://example.com/freight" }],
    wordsCutShort: false,
  };
}

async function signInAtReview(page: Page, answers: Answers, { admin = false } = {}) {
  await page.goto("/");
  await page.getByPlaceholder("Enter access code").fill(admin ? E2E_ADMIN_CODE : E2E_ACCESS_CODE);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page).toHaveURL(admin ? /\/admin$/ : /\/assess$/);
  if (admin) await page.goto("/assess");
  // Wait until the form has loaded, or its first save of the step would
  // overwrite the step written here.
  await expect(page.getByRole("progressbar", { name: "Progress through the form" })).toBeAttached();
  await page.evaluate(
    ({ answers, keys }) => {
      localStorage.setItem(keys.answers, JSON.stringify(answers));
      localStorage.setItem(keys.step, "8");
      localStorage.setItem(keys.welcome, "true");
    },
    { answers, keys: { answers: STORAGE_KEY, step: STEP_KEY, welcome: SEEN_WELCOME_KEY } }
  );
  await page.reload();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Review your answers" })).toBeVisible();
}

test("a founder generates the report, comes back to it, and downloads it", async ({ page }) => {
  const answers = harborDesk();
  const report = harborDeskReport(answers);
  const requests: unknown[] = [];
  await page.route("**/api/assess", async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
      body:
        encodeSseEvent({ type: "progress", stage: "scoring" }) +
        encodeSseEvent({ type: "progress", stage: "research" }) +
        encodeSseEvent({ type: "progress", stage: "writing" }) +
        encodeSseEvent({ type: "done", report, evaluationId: null }),
    });
  });

  await signInAtReview(page, answers);
  await page.getByRole("button", { name: "Generate report →" }).click();
  await expect(page).toHaveURL(/\/assess\/report$/);

  // The report, drawn from its data.
  await expect(page.getByRole("heading", { name: "Harbor Desk", level: 1 })).toBeVisible();
  await expect(page.getByText("1 of 36 tests met.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Next moves" })).toBeVisible();
  await expect(page.getByText("Define your key terms once")).toBeVisible();
  await expect(page.getByText("Chapter 6: The knowledge base", { exact: false })).toBeVisible();
  await expect(page.getByText("“one shared knowledge base that the agents read before replying”")).toBeVisible();
  await expect(page.getByText("Your own read was Yes.")).toBeVisible(); // D2: read Yes, unconfirmed
  await expect(page.getByText("Where are your key terms defined?")).toBeVisible();
  await expect(page.getByRole("link", { name: "Freight brokerage software" })).toHaveAttribute("href", "https://example.com/freight");

  // Exactly the answers were sent, once.
  expect(requests).toEqual([{ answers }]);

  // Coming back shows the saved report; nothing runs again.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Harbor Desk", level: 1 })).toBeVisible();
  expect(requests).toHaveLength(1);

  // Download gives the report as markdown.
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("harbor-desk-ai-native-evaluation.md");

  // Changed answers are noticed on the saved report.
  await page.getByRole("button", { name: "Edit answers" }).click();
  await expect(page.getByRole("heading", { name: "Review your answers" })).toBeVisible();
  await page.getByRole("button", { name: "Edit the venture" }).click();
  await page.locator("#venture-serves").fill("Small and mid-size freight brokerages");
  await page.getByRole("button", { name: /Step 8 of 8/ }).click();
  await page.getByRole("button", { name: "See your last report" }).click();
  await expect(page.getByText("Your answers have changed since this report was written.")).toBeVisible();
  expect(requests).toHaveLength(1);
});

test("a failed run says so and offers to try again", async ({ page }) => {
  await page.route("**/api/assess", (route) =>
    route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
      body: encodeSseEvent({ type: "progress", stage: "scoring" }) + encodeSseEvent({ type: "error", message: "The evaluation failed. Please try again." }),
    })
  );
  await signInAtReview(page, harborDesk());
  await page.getByRole("button", { name: "Generate report →" }).click();
  await expect(page.getByRole("heading", { name: "The evaluation did not finish" })).toBeVisible();
  await expect(page.getByText("The evaluation failed. Please try again.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
});

const EVALUATION_ID = "7b0e6a52-7c6a-4f61-9a39-1f1f2c9b8e11";

/** /api/assess answered with a report whose row was saved, so the quality check follows. */
async function answerAssessWithSavedRow(page: Page, report: EvaluationReport) {
  await page.route("**/api/assess", (route) =>
    route.fulfill({
      status: 200,
      headers: { "Content-Type": "text/event-stream" },
      body: encodeSseEvent({ type: "progress", stage: "scoring" }) + encodeSseEvent({ type: "done", report, evaluationId: EVALUATION_ID }),
    })
  );
}

test("the quality check runs in the background, and a founder is not shown it", async ({ page }) => {
  const answers = harborDesk();
  const report = harborDeskReport(answers);
  await answerAssessWithSavedRow(page, report);
  const judged: unknown[] = [];
  await page.route("**/api/judge", async (route) => {
    judged.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ saved: true }) });
  });

  await signInAtReview(page, answers);
  await page.getByRole("button", { name: "Generate report →" }).click();
  await expect(page.getByRole("heading", { name: "Harbor Desk", level: 1 })).toBeVisible();
  await expect.poll(() => judged.length).toBe(1);
  expect(judged[0]).toEqual({ evaluationId: EVALUATION_ID, answers, report });
  await expect(page.getByText("Quality check (administrators only)")).toHaveCount(0);
});

test("an administrator sees the quality check's results, and they are kept with the report", async ({ page }) => {
  const answers = harborDesk();
  const report = harborDeskReport(answers);
  await answerAssessWithSavedRow(page, report);
  await page.route("**/api/judge", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        saved: true,
        check: {
          checks: { Q1: "pass", Q2: "fail" },
          notes: { Q2: "D1's quote shows a plan, not a running practice." },
          passed: 9,
          total: 10,
          agreement: 0.5,
          compared: 2,
          judgeVerdicts: { D1: "yes", D2: "no" },
          model: "judge-model",
          durationMs: 41_000,
        },
      }),
    })
  );

  await signInAtReview(page, answers, { admin: true });
  await page.getByRole("button", { name: "Generate report →" }).click();
  const panel = page.getByRole("region", { name: "Quality check" });
  await expect(panel.getByText("9 of 10 rules passed.")).toBeVisible();
  await expect(panel.getByText("D1's quote shows a plan, not a running practice.")).toBeVisible();
  await expect(panel.getByText("evaluator Unconfirmed, check No")).toBeVisible(); // D2

  await page.reload();
  await expect(page.getByRole("region", { name: "Quality check" }).getByText("9 of 10 rules passed.")).toBeVisible();
});

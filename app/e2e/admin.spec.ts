// The admin dashboard: the overview, the test runner and the knowledge base.
//
// The test answers the admin routes itself, from the app's own code run on a
// fictional case, so no model or database is reached.

import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_ACCESS_CODE, E2E_ADMIN_CODE, E2E_DATABASE_URL } from "../playwright.config";
import { summarizeEvaluations, type MetricsRow } from "../src/lib/metrics";
import { compareToExpected, getTestCase } from "../src/lib/test-cases";
import { scoreAnswers } from "../src/lib/verdict";

async function signInAsAdmin(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Enter access code").fill(E2E_ADMIN_CODE);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

const savedRow: MetricsRow = {
  is_admin_run: true,
  test_verdicts: { D1: "yes", D2: "no" },
  founder_reads: { D1: "yes", D2: "yes" },
  dimension_verdicts: { data: "falls_short" },
  tests_met: 1,
  tests_total: 2,
  quotes_not_found: 0,
  ai_native: false,
  report_cut_short: false,
  duration_ms: 42_000,
  quality_checks: { Q1: "pass", Q2: "fail" },
  quality_passed: 1,
  quality_total: 2,
  judge_test_verdicts: { D1: "yes", D2: "no" },
  agreement: 1,
};

test("an administrator sees the overview, runs a test case and opens the knowledge base", async ({ page }) => {
  await page.route("**/api/admin/metrics", (route) =>
    route.fulfill({
      json: { database: true, periodDays: 90, truncated: false, metrics: summarizeEvaluations([savedRow]), events: { report_started: 3 } },
    })
  );
  await page.route("**/api/admin/test-runs", (route) => route.fulfill({ json: { database: true, runs: [] } }));
  await page.route("**/api/admin/knowledge", (route) =>
    route.fulfill({ json: route.request().method() === "POST" ? { chunkCount: 1 } : { sources: [] } })
  );
  // An upload goes from the browser straight to the database's storage, at an
  // address the server signs. The test stands in for both.
  const signedUrl = `${E2E_DATABASE_URL}/storage/v1/object/upload/sign/knowledge-uploads/e2e-note.txt?token=e2e`;
  await page.route("**/api/admin/knowledge/upload-url", (route) =>
    route.fulfill({ json: { signedUrl, storagePath: "e2e-note.txt" } })
  );
  const stored: string[] = [];
  await page.route(`${E2E_DATABASE_URL}/**`, async (route) => {
    stored.push(`${route.request().method()} ${route.request().url()}`);
    await route.fulfill({ status: 200, headers: { "access-control-allow-origin": "*" }, json: { Key: "e2e-note.txt" } });
  });

  const thin = getTestCase("thin")!;
  const scorecard = scoreAnswers(thin.answers, [
    { id: "W2", verdict: "no", quote: "We plan to have an agent draft the summaries", evidence: "Only a plan.", question: "" },
  ]);
  const runs: unknown[] = [];
  await page.route("**/api/admin/test-runner", async (route) => {
    runs.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        id: null,
        saved: false,
        row: {
          case_id: "thin",
          with_quality_check: true,
          error: null,
          tests_met: scorecard.testsMet,
          tests_total: scorecard.testsTotal,
          quotes_not_found: scorecard.quotesNotFound,
          report_duration_ms: 31_000,
          judge_duration_ms: 40_000,
        },
        report: {
          venture: { name: thin.name, oneLine: thin.answers.venture.oneLine },
          summary: "An idea with little written yet.",
          scorecard,
          notes: {},
          nextMoves: [],
          sources: [],
          wordsCutShort: false,
        },
        comparison: compareToExpected(thin, scorecard),
        quality: null,
        costs: { evaluation: 0.0412, qualityCheck: 0.0631 },
      },
    });
  });

  await signInAsAdmin(page);

  // Overview, from the saved rows' codes.
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByText("1 by administrators")).toBeVisible();
  await expect(page.getByText("1 of 1 reports checked.", { exact: false })).toBeVisible();
  await expect(page.getByRole("cell", { name: "report_started" })).toBeVisible();

  // Test runner: one case, with the quality check.
  await page.getByRole("tab", { name: "Test runner" }).click();
  await expect(page.getByText("No test runs recorded yet.")).toBeVisible();
  await page.getByRole("button", { name: "Run Lumen Notes" }).click();
  await expect(page.getByText("6 of 6 dimensions as expected")).toBeVisible();
  expect(runs).toEqual([{ caseId: "thin", withQualityCheck: true, batchId: null }]);
  await expect(page.getByText("about $0.04", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Show the report" }).click();
  await expect(page.getByRole("heading", { name: "Lumen Notes", level: 1 })).toBeVisible();

  // Knowledge base.
  await page.getByRole("tab", { name: "Knowledge base" }).click();
  await expect(page.getByText("No sources in the knowledge base yet.", { exact: false })).toBeVisible();

  // An upload. The dashboard was reached from the sign-in page without loading
  // a new document, so it is the sign-in page's policy that must let the
  // browser reach the storage.
  await page.locator('input[type="file"]').setInputFiles({
    name: "e2e-note.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("A made-up note."),
  });
  await page.getByPlaceholder(/Source title/).fill("E2E note");
  await page.getByRole("button", { name: "Upload & Ingest" }).click();
  await expect(page.getByText('Ingested "E2E note"', { exact: false })).toBeVisible();
  expect(stored).toEqual([`PUT ${signedUrl}`]);
});

test("a founder cannot open the dashboard", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Enter access code").fill(E2E_ACCESS_CODE);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page).toHaveURL(/\/assess$/);
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/\/admin$/);

  const metrics = await page.request.get("/api/admin/metrics", { headers: { "x-access-code": E2E_ACCESS_CODE } });
  expect(metrics.status()).toBe(403);
  expect(await metrics.json()).toEqual({ error: "Admin access required." });
  const run = await page.request.post("/api/admin/test-runner", {
    headers: { "x-access-code": E2E_ACCESS_CODE, Origin: new URL(page.url()).origin },
    data: { caseId: "thin", withQualityCheck: false, batchId: null },
  });
  expect(run.status()).toBe(403);
});

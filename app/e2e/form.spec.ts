// The form: a founder walks every step, with a fictional venture.
//
// Nothing here reaches a model or a search service: the one upload is a PDF
// with a text layer, which the server reads itself.

import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { E2E_ACCESS_CODE } from "../playwright.config";

const SAMPLE_PDF = path.resolve(__dirname, "..", "src", "lib", "__fixtures__", "sample.pdf");

const stepCounter = (page: Page, step: number) => page.getByText(`${step}/8`, { exact: true });
const next = (page: Page) => page.getByRole("button", { name: "Next →" }).click();
const back = (page: Page) => page.getByRole("button", { name: "← Back" }).click();
const read = (page: Page, testId: string, answer: "Yes" | "No" | "Not sure") =>
  page.getByRole("radiogroup", { name: `${testId}: your read` }).getByRole("radio", { name: answer, exact: true }).click();

test("a founder walks the form, leaves, and comes back to the same step", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Enter access code").fill(E2E_ACCESS_CODE);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page).toHaveURL(/\/assess$/);

  await expect(page.getByRole("heading", { name: "Welcome to the AI native evaluator" })).toBeVisible();
  await page.getByRole("button", { name: "Get started →" }).click();

  // 1. The venture: a team of one, built with agents from the start.
  await expect(stepCounter(page, 1)).toBeVisible();
  await page.locator("#venture-name").fill("Harbor Desk");
  await page.locator("#venture-one-line").fill("Agents answer freight brokers' carrier questions overnight.");
  await page.locator("#venture-serves").fill("Small freight brokerages");
  await page.getByRole("radio", { name: "Building" }).click();
  await page.getByRole("radio", { name: "Just me" }).click();
  await page.getByRole("radiogroup", { name: "Was it built with agents from the start?" }).getByRole("radio", { name: "Yes" }).click();
  await next(page);

  // The section page before the six dimensions.
  await expect(page.getByRole("heading", { name: "The six dimensions" })).toBeVisible();
  await page.getByRole("button", { name: "Continue →" }).click();

  // 2. Data: the founder's reads, what runs today, and a file.
  await expect(stepCounter(page, 2)).toBeVisible();
  await expect(page.getByText("0 of 5 answered")).toBeVisible();
  await read(page, "D1", "Yes");
  await read(page, "D2", "Not sure");
  await expect(page.getByText("2 of 5 answered")).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "D1: your read" }).getByRole("radio", { name: "Yes", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.locator("#runs-today-data").fill("Every carrier answer goes into one shared knowledge base that the agents read before replying.");
  await page.locator('input[type="file"]').setInputFiles(SAMPLE_PDF);
  await expect(page.getByText("sample.pdf")).toBeVisible();

  // The file name belongs to its own step.
  await next(page);
  await expect(stepCounter(page, 3)).toBeVisible();
  await expect(page.getByText("sample.pdf")).toHaveCount(0);
  await back(page);
  await expect(stepCounter(page, 2)).toBeVisible();
  await expect(page.getByText("sample.pdf")).toBeVisible();
  await expect(page.locator("#runs-today-data")).toHaveValue(/one shared knowledge base/);

  // 5. Workflows: built with agents, so W1 and W3 are one test.
  await page.getByRole("button", { name: /Step 5 of 8/ }).click();
  await expect(stepCounter(page, 5)).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "W1+3: your read" })).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "W1: your read" })).toHaveCount(0);
  await expect(page.getByRole("radiogroup", { name: "W3: your read" })).toHaveCount(0);

  // 6. People: a team of one, so P2 and P4 stay open.
  await next(page);
  await expect(stepCounter(page, 6)).toBeVisible();
  await expect(page.getByText("Open until you hire", { exact: false })).toHaveCount(2);
  await read(page, "P1", "No");

  // Leaving and coming back returns to the same step with the answers kept.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(page.getByText("Harbor Desk")).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(stepCounter(page, 6)).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: "P1: your read" }).getByRole("radio", { name: "No", exact: true })).toHaveAttribute("aria-checked", "true");

  // 7, then the section page, then 8: the review.
  await next(page);
  await expect(stepCounter(page, 7)).toBeVisible();
  await next(page);
  await expect(page.getByRole("heading", { name: "Review", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continue →" }).click();
  await expect(stepCounter(page, 8)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review your answers" })).toBeVisible();
  await expect(page.getByText("Built with agents from the start")).toBeVisible();
  // Five dimensions have nothing written; Data has words and a file.
  await expect(page.getByText("Nothing written here", { exact: false })).toHaveCount(5);
  await expect(page.getByText(/1 yes, 0 no, 1 not sure, 3 not answered · 15 words · a file/)).toBeVisible();

  // Edit goes back to that dimension.
  await page.getByRole("button", { name: "Edit Data and infrastructure" }).click();
  await expect(stepCounter(page, 2)).toBeVisible();
});

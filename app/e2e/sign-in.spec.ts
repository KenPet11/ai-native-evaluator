// Signing in: a wrong code is refused, the right one opens the form.

import { expect, test } from "@playwright/test";
import { E2E_ACCESS_CODE } from "../playwright.config";

test("a wrong code is refused and the right one opens the form", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Enter access code").fill("not-the-code");
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page.getByText("Invalid access code.")).toBeVisible();

  await page.getByPlaceholder("Enter access code").fill(E2E_ACCESS_CODE);
  await page.getByRole("button", { name: /Sign in/ }).click();
  await expect(page).toHaveURL(/\/assess$/);
});

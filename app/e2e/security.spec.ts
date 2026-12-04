// The headers every response carries, and the page policy in a real browser:
// each page gets its own nonce, the browser refuses what does not carry it,
// and a parked site (maintenance mode) is under the same policy.

import type { APIRequestContext } from "@playwright/test";
import { E2E_ACCESS_CODE, E2E_BYPASS_TOKEN, PARKED_URL } from "../playwright.config";
import { STATIC_POLICY, nonceIn } from "../src/lib/csp";
import { expect, test } from "./fixtures";

const PAGES = ["/", "/assess", "/assess/report", "/admin", "/privacy", "/maintenance", "/no-such-page"];

/** Fetches a page and checks its policy against its own HTML. Returns the nonce. */
async function pagePolicy(request: APIRequestContext, url: string): Promise<string> {
  const response = await request.get(url);
  const policy = response.headers()["content-security-policy"] ?? "";
  // One policy, not two joined: a second header would show as a second script-src.
  expect(policy.split("script-src").length, `${url}: ${policy}`).toBe(2);
  const nonce = nonceIn(policy);
  expect(nonce, `${url}: ${policy}`).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  expect(policy).toContain(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic';`);
  expect(policy).toContain(`style-src 'self' 'nonce-${nonce}';`);
  expect(policy).toContain("default-src 'self'");
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).not.toContain("unsafe-inline");
  expect(policy).not.toContain("unsafe-eval");

  // Every script the page ships carries this response's nonce.
  const html = await response.text();
  const scripts = html.match(/<script\b[^>]*>/g) ?? [];
  expect(scripts.length, url).toBeGreaterThan(0);
  for (const tag of scripts) expect(tag, url).toContain(`nonce="${nonce}"`);
  // No style attribute in the server's HTML: the policy would refuse it.
  expect(html, url).not.toMatch(/<[a-z][^>]*\sstyle="/i);
  return nonce!;
}

test("every page carries the page policy, with a nonce of its own", async ({ request }) => {
  const seen = new Set<string>();
  for (const path of PAGES) {
    seen.add(await pagePolicy(request, path));
    seen.add(await pagePolicy(request, path));
  }
  // A fresh nonce for every response.
  expect(seen.size).toBe(PAGES.length * 2);

  const headers = (await request.get("/")).headers();
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(headers["permissions-policy"]).toContain("camera=()");
});

test("API replies and the build's files carry the fixed policy", async ({ request }) => {
  const health = await request.get("/api/health");
  expect(health.headers()["content-security-policy"]).toBe(STATIC_POLICY);
  expect(health.headers()["x-content-type-options"]).toBe("nosniff");

  const html = await (await request.get("/")).text();
  const chunk = /src="(\/_next\/static\/[^"]+\.js)"/.exec(html)?.[1];
  expect(chunk).toBeTruthy();
  const file = await request.get(chunk!);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-security-policy"]).toBe(STATIC_POLICY);
});

test.describe("when a page is handed something to run", () => {
  test.use({ allowPolicyViolations: true });

  test("the browser refuses it", async ({ page, policyViolations }) => {
    await page.goto("/");
    await expect(page.getByPlaceholder("Enter access code")).toBeVisible();

    // What text can do if a page ever shows it as HTML: an event handler, a
    // link that is code, and a script inside a frame. (A script the page's own code builds is the
    // one thing 'strict-dynamic' lets through, and text cannot do that.)
    await page.evaluate(() => {
      document.body.insertAdjacentHTML(
        "beforeend",
        '<img src="/icon.png" onload="window.__ranHandler = true">' +
          '<a id="injected-link" href="javascript:void(window.__ranLink = true)">a link</a>' +
          '<iframe id="injected-frame" srcdoc="<script>parent.__ranFrame = true</script>"></iframe>'
      );
    });
    await page.locator("#injected-link").click();
    await expect.poll(() => policyViolations.map((v) => v.directive).sort()).toEqual([
      "script-src-attr", // the handler
      "script-src-elem", // the link
      "script-src-elem", // the script in the frame, which inherits the policy
    ]);
    const ran = await page.evaluate(() => {
      const w = window as unknown as { __ranHandler?: boolean; __ranLink?: boolean; __ranFrame?: boolean };
      return [w.__ranHandler ?? false, w.__ranLink ?? false, w.__ranFrame ?? false];
    });
    expect(ran).toEqual([false, false, false]);

    // The app itself still works under the policy.
    await page.getByPlaceholder("Enter access code").fill(E2E_ACCESS_CODE);
    await page.getByRole("button", { name: /Sign in/ }).click();
    await expect(page).toHaveURL(/\/assess$/);
  });
});

test.describe("a parked site", () => {
  test("shows the notice on every page, under the same policy", async ({ page, request }) => {
    for (const path of ["/", "/assess", "/admin", "/maintenance"]) {
      const response = await request.get(`${PARKED_URL}${path}`);
      expect(response.status(), path).toBe(200);
      expect(await response.text(), path).toContain("Back soon");
      expect(response.headers()["cache-control"], path).toContain("no-store");
      await pagePolicy(request, `${PARKED_URL}${path}`);
    }
    expect((await request.get(`${PARKED_URL}/assess`)).headers()["x-robots-tag"]).toBe("noindex");

    // In a browser: the notice renders, and the policy refuses nothing of it.
    await page.goto(`${PARKED_URL}/assess`);
    await expect(page.getByRole("heading", { name: "Back soon" })).toBeVisible();
    await expect(page).toHaveURL(`${PARKED_URL}/assess`);
  });

  test("answers no API call but the health check", async ({ request }) => {
    const auth = await request.post(`${PARKED_URL}/api/auth`, {
      data: { accessCode: E2E_ACCESS_CODE },
      headers: { origin: PARKED_URL },
    });
    expect(auth.status()).toBe(503);
    expect(await auth.json()).toMatchObject({ maintenance: true });

    const health = await request.get(`${PARKED_URL}/api/health`);
    expect(health.status()).toBe(200);
    expect((await health.json()).status).toBe("maintenance");
  });

  test("opens for its owner, who gets the app under the policy", async ({ page }) => {
    // A wrong token changes nothing and says nothing.
    await page.goto(`${PARKED_URL}/?bypass=not-the-token`);
    await expect(page.getByRole("heading", { name: "Back soon" })).toBeVisible();

    // The right one sets the cookie and leaves the address clean.
    await page.goto(`${PARKED_URL}/?bypass=${E2E_BYPASS_TOKEN}`);
    await expect(page).toHaveURL(`${PARKED_URL}/`);
    await page.getByPlaceholder("Enter access code").fill(E2E_ACCESS_CODE);
    await page.getByRole("button", { name: /Sign in/ }).click();
    await expect(page).toHaveURL(`${PARKED_URL}/assess`);
    await expect(page.getByRole("heading", { name: "Welcome to the AI native evaluator" })).toBeVisible();
  });
});

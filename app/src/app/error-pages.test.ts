// The app's own error pages: they must render without a style attribute, which
// the page policy refuses (it is why they exist), and must never show the
// error's text, which could quote what a founder typed.

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("./globals.css", () => ({}));

const error = new Error("the founder's words: Harbor Desk answers carriers overnight");
const props = { error, retry: () => {} };

describe("the error pages", () => {
  it("render a page that failed without inline styles or the error's text", async () => {
    const { default: PageError } = await import("./error");
    const html = renderToStaticMarkup(createElement(PageError, props));
    expect(html).toContain("Something went wrong on this page");
    expect(html).toContain("Try again");
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).not.toContain("Harbor Desk");
  });

  it("render a failed layout as a whole document, the same way", async () => {
    const { default: GlobalError } = await import("./global-error");
    const html = renderToStaticMarkup(createElement(GlobalError, props));
    expect(html).toMatch(/^<html lang="en"/);
    expect(html).toContain("<body");
    expect(html).toContain("Try again");
    expect(html).not.toMatch(/\sstyle=/);
    expect(html).not.toContain("Harbor Desk");
  });
});

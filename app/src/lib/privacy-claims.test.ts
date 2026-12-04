// What the pages tell people about their data has to keep up with the code.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import PrivacyPage from "@/app/privacy/page";
import * as assessmentData from "./assessment-data";
import { ALLOWED_EVENT_TYPES } from "./schemas";

const src = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(src, file), "utf-8");
const sources = readdirSync(src, { recursive: true, encoding: "utf-8" })
  .filter((file) => /\.tsx?$/.test(file) && !file.includes(".test."))
  .map(read);

const privacy = renderToStaticMarkup(createElement(PrivacyPage));

/** Every browser storage key the app writes: named constants and literals. */
function storageKeys(): string[] {
  const constants = Object.entries(assessmentData)
    .filter(([name]) => name.endsWith("_KEY"))
    .map(([, value]) => String(value));
  const literals = sources.flatMap((text) =>
    [...text.matchAll(/(?:local|session)Storage\.setItem\(\s*["']([^"']+)["']/g)].map((m) => m[1])
  );
  return [...new Set([...constants, ...literals])];
}

describe("the privacy page", () => {
  it("tells people how to remove every storage entry the app writes", () => {
    const keys = storageKeys();
    expect(keys).toContain("accessCode");

    // One instruction covers the shared prefix; every other key is named.
    expect(privacy).toContain(assessmentData.STORAGE_PREFIX);
    for (const key of keys.filter((k) => !k.startsWith(assessmentData.STORAGE_PREFIX))) {
      expect(privacy, `storage key "${key}"`).toContain(`>${key}</code>`);
    }
  });

  it("lists every event the database accepts", () => {
    for (const event of ALLOWED_EVENT_TYPES) {
      expect(privacy, event).toContain(`>${event}</td>`);
    }
  });

  it("names the cookie the code sets", () => {
    const cookie = /BYPASS_COOKIE = "([^"]+)"/.exec(read("proxy.ts"))?.[1];
    expect(cookie).toBeTruthy();
    expect(privacy).toContain(cookie);
  });

  it("names Sentry once error reports can reach it", () => {
    // @sentry/nextjs only starts from an instrumentation file
    // (src/instrumentation.ts, src/instrumentation-client.ts). Once one exists,
    // error reports can reach Sentry and the page must say so.
    const root = path.resolve(src, "..");
    const wired = ["instrumentation.ts", "instrumentation-client.ts"].some(
      (file) => readdirSync(root).includes(file) || readdirSync(src).includes(file)
    );
    if (wired) expect(privacy).toContain("Sentry");
  });

  it("names each outside service and the details saved with each event", () => {
    for (const phrase of ["Anthropic", "OpenAI", "Tavily", "Vercel", "Supabase", "Upstash", "your country", "browser family"]) {
      expect(privacy, phrase).toContain(phrase);
    }
  });
});

describe("the other pages", () => {
  it.each(["app/page.tsx", "components/WelcomeOverlay.tsx", "app/privacy/page.tsx", "app/maintenance/page.tsx"])(
    "%s does not claim answers stay on the device or nothing is kept",
    (file) => {
      expect(read(file)).not.toMatch(/never leaves|(stays|Everything stays) in your browser|nothing is kept|nothing you enter is stored/i);
    }
  );
});

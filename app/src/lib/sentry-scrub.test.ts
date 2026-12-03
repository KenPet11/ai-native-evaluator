import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import {
  DATA_COLLECTION,
  MAX_MESSAGE_CHARS,
  PRIVATE_SENTRY_OPTIONS,
  scrubBreadcrumb,
  scrubEvent,
  scrubSpan,
} from "./sentry-scrub";

// A marker standing in for anything a person typed or a report said.
const CONTENT = "Zyxcontent";

function event(): ErrorEvent {
  return {
    type: undefined,
    message: `Failed: ${"x".repeat(200)}${CONTENT}`,
    exception: {
      values: [
        { type: "SyntaxError", value: `Unexpected token, "${"y".repeat(130)}${CONTENT}" is not valid JSON` },
      ],
    },
    request: {
      url: "https://example.test/api/assess",
      method: "POST",
      data: { answers: CONTENT },
      cookies: { session: CONTENT },
      query_string: `q=${CONTENT}`,
      headers: { "X-Access-Code": "code", Authorization: "Bearer t", Cookie: "c", "x-session-id": "s", "user-agent": "UA" },
    },
    breadcrumbs: [
      { category: "console", message: `log ${CONTENT}`, data: { arguments: [CONTENT] } },
      { category: "fetch", data: { url: "/api/judge", request_body: CONTENT, response_body: CONTENT, status_code: 200 } },
      { category: "navigation", data: { from: "/assess", to: "/assess/report" } },
    ],
    extra: { note: CONTENT },
    user: { id: CONTENT },
  } as unknown as ErrorEvent;
}

describe("scrubEvent", () => {
  it("sends no content: bodies, cookies, secret headers, long messages and console lines go", () => {
    const scrubbed = scrubEvent(event());
    expect(JSON.stringify(scrubbed)).not.toContain(CONTENT);
    expect(Object.keys(scrubbed.request?.headers ?? {})).toEqual(["user-agent"]);
  });

  it("keeps what is needed to find the error", () => {
    const scrubbed = scrubEvent(event());
    expect(scrubbed.request).toMatchObject({ url: "https://example.test/api/assess", method: "POST" });
    expect(scrubbed.exception?.values?.[0].type).toBe("SyntaxError");
    expect(scrubbed.exception?.values?.[0].value?.length).toBeLessThanOrEqual(MAX_MESSAGE_CHARS + 1);
    expect(scrubbed.breadcrumbs?.map((b) => b.category)).toEqual(["console", "fetch", "navigation"]);
    expect(scrubbed.breadcrumbs?.[1].data).toEqual({ url: "/api/judge", status_code: 200 });
  });

  it("leaves a short message as it is", () => {
    const short = scrubEvent({ type: undefined, message: "Rate limit store unreachable" } as ErrorEvent);
    expect(short.message).toBe("Rate limit store unreachable");
  });
});

describe("scrubBreadcrumb", () => {
  it("drops a console line's text but keeps that it happened", () => {
    expect(scrubBreadcrumb({ category: "console", level: "warning", message: CONTENT })).toEqual({
      category: "console",
      level: "warning",
      message: undefined,
      data: undefined,
    });
  });
});

describe("what Sentry may collect", () => {
  // Sentry 11 collects all of these unless told not to.
  it("collects nothing that could carry content", () => {
    expect(DATA_COLLECTION).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ["user-agent"] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
    });
    expect(PRIVATE_SENTRY_OPTIONS).toMatchObject({
      dataCollection: DATA_COLLECTION,
      beforeSend: scrubEvent,
      beforeBreadcrumb: scrubBreadcrumb,
      beforeSendSpan: scrubSpan,
    });
  });

  it("is used by every Sentry.init in the app", () => {
    const root = path.resolve(__dirname, "../..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (["node_modules", ".next", "generated"].includes(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(ts|tsx|mjs)$/.test(entry.name) && !entry.name.includes(".test.")) files.push(full);
      }
    };
    walk(path.join(root, "src"));
    for (const name of readdirSync(root)) if (/^sentry\..*\.ts$/.test(name)) files.push(path.join(root, name));

    const inits = files.filter((f) => readFileSync(f, "utf8").includes("Sentry.init("));
    expect(inits.map((f) => path.relative(root, f).replaceAll("\\", "/")).sort()).toEqual([
      "sentry.edge.config.ts",
      "sentry.server.config.ts",
      "src/instrumentation-client.ts",
    ]);
    for (const file of inits) {
      const source = readFileSync(file, "utf8");
      expect(source.split("Sentry.init(").length - 1, file).toBe(1);
      expect(source, file).toContain("...PRIVATE_SENTRY_OPTIONS");
    }
  });
});

describe("scrubSpan", () => {
  const span = () =>
    ({
      trace_id: "t",
      span_id: "s",
      name: `chat ${"n".repeat(200)}${CONTENT}`,
      start_timestamp: 1,
      end_timestamp: 2,
      status: "ok",
      is_segment: false,
      attributes: {
        "gen_ai.request.model": "claude-sonnet-4-6",
        "gen_ai.operation.name": "chat",
        "gen_ai.usage.input_tokens": 1200,
        "gen_ai.input.messages": `[{"role":"user","content":"${CONTENT}"}]`,
        "gen_ai.output.messages": CONTENT,
        "gen_ai.response.text": CONTENT,
        "gen_ai.system_instructions": CONTENT,
        "http.request.body.content": CONTENT,
        "http.request.header.x-access-code": CONTENT,
        "http.response.status_code": 200,
        "db.query.parameter.0": CONTENT,
        "url.path": "/api/assess",
        "error.detail": `${"z".repeat(200)}${CONTENT}`,
      },
    }) as unknown as Parameters<typeof scrubSpan>[0];

  it("sends no content from AI calls, requests or queries", () => {
    expect(JSON.stringify(scrubSpan(span()))).not.toContain(CONTENT);
  });

  it("keeps the model, the counts and where it ran", () => {
    const scrubbed = scrubSpan(span());
    expect(scrubbed.attributes).toEqual({
      "gen_ai.request.model": "claude-sonnet-4-6",
      "gen_ai.operation.name": "chat",
      "gen_ai.usage.input_tokens": 1200,
      "http.response.status_code": 200,
      "url.path": "/api/assess",
      "error.detail": `${"z".repeat(MAX_MESSAGE_CHARS)}…`,
    });
    expect(scrubbed.name.length).toBeLessThanOrEqual(MAX_MESSAGE_CHARS + 1);
  });
});

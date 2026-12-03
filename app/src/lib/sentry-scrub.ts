// What may reach Sentry. Used by the server, edge and browser set-ups.
//
// Privacy: answers, uploaded files and reports must never reach Sentry. An
// error event keeps where and what kind of error it was; anything that could
// carry content is removed or cut:
// - request bodies, cookies, the access code and auth headers are removed;
// - error messages are cut to their first 120 characters, the same as the
//   error events the app saves itself (a JSON parse error, for example,
//   quotes the start of the text it failed on);
// - breadcrumbs keep their category and type but lose request and response
//   bodies, and console breadcrumbs lose their message.
//
// Sentry 11 collects request bodies, cookies, user details and the text sent
// to and returned by AI models unless told not to, and attaches them to
// performance spans as well as errors. PRIVATE_SENTRY_OPTIONS turns every one
// of those off at the source, and scrubSpan removes any that get through.
// Every Sentry.init in the app spreads PRIVATE_SENTRY_OPTIONS.

import type * as SentrySdk from "@sentry/nextjs";
import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";

type SentryInitOptions = NonNullable<Parameters<typeof SentrySdk.init>[0]>;
type DataCollection = NonNullable<SentryInitOptions["dataCollection"]>;
type StreamedSpan = Parameters<NonNullable<SentryInitOptions["beforeSendSpan"]>>[0];

export const MAX_MESSAGE_CHARS = 120;

const SECRET_HEADERS = ["x-access-code", "authorization", "cookie", "x-session-id"];

function cut(text: string | undefined): string | undefined {
  return text === undefined || text.length <= MAX_MESSAGE_CHARS ? text : `${text.slice(0, MAX_MESSAGE_CHARS)}…`;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === "console") {
    // Server logs hold counts only, but a browser log line is not checked.
    return { ...breadcrumb, message: undefined, data: undefined };
  }
  if (breadcrumb.data) {
    const data = { ...breadcrumb.data };
    delete data.request_body;
    delete data.response_body;
    delete data.body;
    return { ...breadcrumb, data, message: cut(breadcrumb.message) };
  }
  return { ...breadcrumb, message: cut(breadcrumb.message) };
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    delete event.request.data;
    delete (event.request as Record<string, unknown>).body;
    delete event.request.cookies;
    delete event.request.query_string;
    if (event.request.headers) {
      for (const name of Object.keys(event.request.headers)) {
        if (SECRET_HEADERS.includes(name.toLowerCase())) delete event.request.headers[name];
      }
    }
  }
  event.message = cut(event.message);
  for (const exception of event.exception?.values ?? []) {
    exception.value = cut(exception.value);
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map(scrubBreadcrumb)
      .filter((b): b is Breadcrumb => b !== null);
  }
  // Nothing the app adds by hand: it sets no extra context or user.
  delete event.extra;
  delete event.user;
  return event;
}

/** Nothing that could carry a founder's answers, files or report is collected. */
export const DATA_COLLECTION: DataCollection = {
  userInfo: false,
  cookies: false,
  // The browser type, which the privacy page names; no other header.
  httpHeaders: { request: { allow: ["user-agent"] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};

// AI span attributes that name the model or the call, never its text.
const SAFE_GEN_AI_TEXT = new Set([
  "gen_ai.system",
  "gen_ai.provider.name",
  "gen_ai.operation.name",
  "gen_ai.request.model",
  "gen_ai.response.model",
  "gen_ai.response.id",
  "gen_ai.response.finish_reasons",
]);
const CONTENT_KEY = /body|cookie|prompt|message|completion|query\.parameter|header/i;

/** Drops span attributes that can carry content and cuts every other text value. */
export function scrubSpan(span: StreamedSpan): StreamedSpan {
  const attributes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(span.attributes ?? {})) {
    const text = typeof value === "string";
    if (text && key.startsWith("gen_ai.") && !SAFE_GEN_AI_TEXT.has(key)) continue;
    if (CONTENT_KEY.test(key)) continue;
    attributes[key] = text ? cut(value) : value;
  }
  return { ...span, name: cut(span.name) ?? "", attributes } as StreamedSpan;
}

/** Spread into every Sentry.init: what is collected and how it is scrubbed. */
export const PRIVATE_SENTRY_OPTIONS = {
  dataCollection: DATA_COLLECTION,
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
  beforeSendSpan: scrubSpan,
} satisfies Partial<SentryInitOptions>;

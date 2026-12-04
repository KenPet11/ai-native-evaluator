// Starts Sentry on the server. @sentry/nextjs runs only from this file:
// without it the sentry.*.config files were never loaded and no error report
// was ever sent.
//
// With no SENTRY_DSN set, Sentry is not started at all. Starting it without
// one sends nothing, but still installs its request tracing, which printed
// three "SentryPropagator" warnings into the server log for every report.

import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (!process.env.SENTRY_DSN) return;
  if (process.env.NEXT_RUNTIME === "nodejs") await import("../sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("../sentry.edge.config");
}

/** Errors in server components, route handlers and the proxy. Does nothing while Sentry is off. */
export const onRequestError = Sentry.captureRequestError;

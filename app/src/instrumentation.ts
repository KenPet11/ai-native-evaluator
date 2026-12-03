// Starts Sentry on the server. @sentry/nextjs runs only from this file:
// without it the sentry.*.config files were never loaded and no error report
// was ever sent. With no SENTRY_DSN set, Sentry stays off.

import * as Sentry from "@sentry/nextjs";

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("../sentry.server.config");
  if (process.env.NEXT_RUNTIME === "edge") await import("../sentry.edge.config");
}

/** Errors in server components, route handlers and the proxy. */
export const onRequestError = Sentry.captureRequestError;

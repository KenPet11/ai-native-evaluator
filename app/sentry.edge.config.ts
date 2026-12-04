// Sentry in the edge runtime. Loaded by src/instrumentation.ts, and only when
// SENTRY_DSN is set.
// PRIVACY: the same scrubbing as the server; see src/lib/sentry-scrub.ts.

import * as Sentry from "@sentry/nextjs";
import { PRIVATE_SENTRY_OPTIONS } from "./src/lib/sentry-scrub";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 0.1,
  ...PRIVATE_SENTRY_OPTIONS,
});

// Sentry on the server (Node.js). Loaded by src/instrumentation.ts.
//
// PRIVACY: nothing that could carry content is collected; request bodies,
// cookies and the access code are removed, and error messages are cut to 120
// characters, before anything is sent. See src/lib/sentry-scrub.ts. With no
// SENTRY_DSN set, this file is never loaded.

import * as Sentry from "@sentry/nextjs";
import { PRIVATE_SENTRY_OPTIONS } from "./src/lib/sentry-scrub";

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 0.1,
  ...PRIVATE_SENTRY_OPTIONS,
});

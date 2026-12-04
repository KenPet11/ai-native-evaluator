// What runs in the browser before the app starts: zod's browser setting, then
// Sentry. With no NEXT_PUBLIC_SENTRY_DSN set, Sentry stays off.
//
// PRIVACY: answers and reports live in the browser's storage and must not
// reach Sentry. See src/lib/sentry-scrub.ts for what is removed.

// First, before anything that builds a zod schema: see the file.
import "@/lib/zod-browser";
import * as Sentry from "@sentry/nextjs";
import { PRIVATE_SENTRY_OPTIONS } from "@/lib/sentry-scrub";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,
  tracesSampleRate: 0.1,
  ...PRIVATE_SENTRY_OPTIONS,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

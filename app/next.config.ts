import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Sent with every response; e2e/main-flow.spec.ts checks them. The content
// policy holds only what needs no change to the pages: no framing by other
// sites, no <base> or plugin tricks, forms post only to this site. A policy
// for scripts needs a fresh nonce per request, set in src/proxy.ts, which
// also holds the maintenance switch, so it is not here. HTTPS-only (HSTS) is
// left to the host, which sends it.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
];

const nextConfig: NextConfig = {
  serverExternalPackages: ['officeparser', 'pdfjs-dist'],
  // pdfjs reads these at run time (src/lib/pdf-text.ts), so the build's file
  // tracing cannot see them. Without them a deployed upload loses the text of
  // Chinese, Japanese and Korean PDFs.
  outputFileTracingIncludes: {
    "/api/parse-document": [
      "./node_modules/pdfjs-dist/cmaps/**/*",
      "./node_modules/pdfjs-dist/standard_fonts/**/*",
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
};

export default withSentryConfig(nextConfig, {
  // No source map upload (it needs a Sentry auth token); errors still report.
  silent: true,
});

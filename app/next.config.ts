import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import { STATIC_POLICY } from "./src/lib/csp";

// Sent with every response; e2e/security.spec.ts checks them. HTTPS-only
// (HSTS) is left to the host, which sends it.
const SECURITY_HEADERS = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
];

// The content policy comes from two places. A page's needs a nonce made for
// that one response, so src/proxy.ts sends it. Everything that is not a page
// (API replies and the build's own files) gets the fixed one here: nothing in
// them is meant to run or be framed.
const STATIC_POLICY_HEADERS = [{ key: "Content-Security-Policy", value: STATIC_POLICY }];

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
    return [
      { source: "/:path*", headers: SECURITY_HEADERS },
      { source: "/api/:path*", headers: STATIC_POLICY_HEADERS },
      { source: "/_next/:path*", headers: STATIC_POLICY_HEADERS },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  // No source map upload (it needs a Sentry auth token); errors still report.
  silent: true,
});

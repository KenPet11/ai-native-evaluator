// The page policy (the Content-Security-Policy header) and the nonce that goes
// with it. src/proxy.ts sends one with every page; this file only builds it.
//
// What the policy does: the browser runs a script only if it carries this
// response's nonce, or was loaded by one that does. Text that reaches a page
// (a founder's answers, a report, a search result's title) can never run as
// code, whatever it contains, because it cannot know the nonce.
//
// Kept free of Node built-ins and of the app's server-only modules, so the
// proxy can import it and it works on either runtime.

/** A fresh random value for one response: 128 bits, as base64. */
export function makeNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/**
 * The origin of a configured address, for the policy's connect list. Null for
 * an empty or malformed value, or anything that is not a web address, so a bad
 * setting can never widen the policy.
 */
export function originOf(address: string | undefined): string | null {
  if (!address) return null;
  try {
    const url = new URL(address);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

export interface PagePolicyOptions {
  /** This response's nonce, from makeNonce(). */
  nonce: string;
  /**
   * `next dev` only: React rebuilds server error stacks with eval, and the
   * development tools add styles of their own. Never set on a build.
   */
  development: boolean;
  /** The request arrived over HTTPS, so the page's own requests are held to it too. */
  https: boolean;
  /**
   * Origins besides this site that the page's own code calls: Sentry's, when
   * error reports are on, and the database's, where an upload from the admin
   * dashboard goes straight to its storage.
   */
  connect: ReadonlyArray<string>;
}

/** The policy for one page response. */
export function buildPagePolicy({ nonce, development, https, connect }: PagePolicyOptions): string {
  const directives = [
    "default-src 'self'",
    // 'strict-dynamic': a script with the nonce may load the app's other
    // chunks. Browsers that know it ignore 'self' here; older ones fall back to it.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    // data: and blob: for the icons and the report's download; nothing from other sites.
    "img-src 'self' data: blob:",
    "font-src 'self'",
    ["connect-src 'self'", ...connect].join(" "),
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (https) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/**
 * The policy for everything that is not a page (API replies, build output):
 * nothing in them is meant to run or be framed. next.config.ts sends it.
 */
export const STATIC_POLICY = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

/** The nonce in a policy, as Next.js reads it back when it renders the page. */
export function nonceIn(policy: string): string | null {
  return /'nonce-([^']+)'/.exec(policy)?.[1] ?? null;
}

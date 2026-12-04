// What every browser test shares: the test fails if the page policy
// (src/lib/csp.ts) refuses anything a page tries to do. A script without the
// nonce, an inline style, a request to another site: each is either a bug in
// the page or a gap in the policy, and neither should ship.

import { test as base, expect } from "@playwright/test";

export interface PolicyViolation {
  /** The directive that refused it, for example "script-src-elem". */
  directive: string;
  /** What was refused: an address, or "inline" or "eval". */
  blocked: string;
  page: string;
}

/** Records every refusal the browser reports, on any page of the test. */
export const test = base.extend<{ policyViolations: PolicyViolation[]; allowPolicyViolations: boolean }>({
  /** Set to true in a test that provokes a refusal on purpose. */
  allowPolicyViolations: [false, { option: true }],
  policyViolations: [
    async ({ context, allowPolicyViolations }, use) => {
      const violations: PolicyViolation[] = [];
      await context.exposeBinding("__recordPolicyViolation", (_source, violation: PolicyViolation) => {
        violations.push(violation);
      });
      await context.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          const record = (window as unknown as { __recordPolicyViolation: (v: unknown) => void }).__recordPolicyViolation;
          record({ directive: event.effectiveDirective, blocked: event.blockedURI, page: location.pathname });
        });
      });
      await use(violations);
      if (!allowPolicyViolations) expect(violations, "the page policy refused something").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

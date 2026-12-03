import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "./sanitize";

describe("sanitizeHtml", () => {
  it("keeps report formatting", () => {
    expect(sanitizeHtml("<h2>Findings</h2><p><strong>Stage 2</strong></p>")).toBe(
      "<h2>Findings</h2><p><strong>Stage 2</strong></p>",
    );
  });

  it("removes scripts, event handlers and inline styles", () => {
    const out = sanitizeHtml('<p onclick="x()" style="color:red">hi</p><script>alert(1)</script><img src=x onerror=alert(1)>');
    expect(out).toBe("<p>hi</p>");
  });

  it("removes javascript: links", () => {
    expect(sanitizeHtml('<a href="javascript:alert(1)">x</a>')).not.toContain("javascript:");
  });
});

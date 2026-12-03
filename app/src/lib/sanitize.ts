// HTML sanitization wrapper for report rendering.
//
// The report comes from Claude (LLM output), which itself includes user-provided
// free text via assessment inputs. A malicious user could attempt prompt injection
// to make Claude output scripts or event handlers. DOMPurify strips anything
// that could execute JavaScript while preserving safe formatting.

import DOMPurify from "isomorphic-dompurify";

// Allow markdown-generated HTML elements but strip anything executable.
// We explicitly whitelist the tags and attributes we expect from `marked`.
const SAFE_CONFIG = {
  ALLOWED_TAGS: [
    "h1", "h2", "h3", "h4", "h5", "h6",
    "p", "br", "hr",
    "strong", "em", "u", "s", "del", "ins", "mark",
    "ul", "ol", "li",
    "blockquote", "pre", "code",
    "table", "thead", "tbody", "tr", "th", "td",
    "a",
    "span", "div",
  ],
  ALLOWED_ATTR: [
    "href", "title", "target", "rel",
    "class", // needed for our dimension badge styling
  ],
  // Force safe link attributes
  ADD_ATTR: ["target", "rel"],
  // Never allow these URI schemes
  FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur", "style"],
  FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "input", "button", "svg", "math"],
  ALLOW_DATA_ATTR: false,
};

/**
 * Sanitize HTML for safe rendering with dangerouslySetInnerHTML.
 * Strips scripts, event handlers, and dangerous tags while preserving
 * markdown-generated formatting.
 */
export function sanitizeHtml(html: string): string {
  return DOMPurify.sanitize(html, SAFE_CONFIG);
}

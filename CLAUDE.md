# Project rules: AI native evaluator

## No deferred fixes

If a fix is known to be needed, make it now, in the current piece of work: not later, and not as a TODO. If it is genuinely out of scope, stop and say so before continuing.

## Production-grade is the bar

When a choice has a shortcut and a production-correct option, take the production-correct one. If it is expensive enough to need discussion, raise it; never take the shortcut silently.

## Privacy first

No founder's answers, uploaded text or report is ever saved on the server: not inputs, not reports, not the quality check's reasoning. If a feature seems to need that, stop and raise it. The privacy page (`app/src/app/privacy/page.tsx`) says exactly what is kept, and its test keeps it in step with the code.

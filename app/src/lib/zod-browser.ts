// Browser only: tells zod not to compile its parsers.
//
// By default zod builds each object schema's parser with `new Function`, after
// testing once whether that is allowed. The page policy (src/lib/csp.ts)
// allows no eval, so the test is refused and the browser reports it, even
// though zod catches the refusal and carries on. With `jitless` zod skips the
// test and parses the ordinary way, which is what it would fall back to
// anyway.
//
// src/instrumentation-client.ts imports this first, before any page's code
// builds a schema. The server keeps the compiled parsers.

import { z } from "zod";

z.config({ jitless: true });

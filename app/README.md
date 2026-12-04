# AI native evaluator: web application

The Next.js 16 application.

## Run it

You need Node.js 26 or 24 (at least 26.12.1 or 24.22.1) and your own keys.

1. `npm ci`
2. Copy `.env.example` to `.env.local` and fill in at least `ACCESS_CODE`. Each setting in `.env.example` says what it does and what happens without it.
3. For the database: create a Supabase project, put its `SUPABASE_URL` and secret key in `.env.local`, and run each file in `supabase/migrations/` in order in its SQL editor.
4. For the knowledge base: clone the course repo, then `npm run kb:load -- <your clone>/companion`. It loads the Companion's 20 chapters (the embeddings cost well under a cent) and can be run again after the Companion changes.
5. `npm run dev`, then open http://localhost:3000 and type your access code. http://localhost:3000/api/health lists which settings are present and whether the services answer.

## Commands

From this folder:

- `npm test`, `npm run lint`, `npm run typecheck`: free checks
- `npm run build && npm run test:e2e`: the browser test (free; run `npx playwright install chromium` once first)
- `npm run dev:test`: the app against a test Supabase project named in `.env.test.local`
- `npm run kb:load -- <companion folder>`: load or refresh the Companion's chapters (add `--test` for the test project)
- `node scripts/backup-supabase.mjs`: back up the database's tables to `backups/` (ignored by git)

## Layout

- `src/app/`: pages and API routes
- `src/lib/`: the standard and its verdict rules, the evaluation (`evaluate.ts`: the model calls, searches and knowledge retrieval), the report, security, request limits, settings and schemas
- `src/components/`: the form's and the report's building blocks
- `supabase/migrations/`: database schema (run in order on your own Supabase project). The results tables accept only short codes, never words.
- `scripts/`: loading the knowledge base, backups, and running against a test project
- `e2e/`: the browser tests

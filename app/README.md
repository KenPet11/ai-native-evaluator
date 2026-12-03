# AI native evaluator: web application

The Next.js 16 application.

## Run it

You need Node.js 26 or 24 (at least 26.12.1 or 24.22.1) and your own keys.

1. `npm ci`
2. Copy `.env.example` to `.env.local` and fill in at least `ACCESS_CODE`. Each setting in `.env.example` says what it does and what happens without it.
3. `npm run dev`, then open http://localhost:3000 and type your access code. http://localhost:3000/api/health lists which settings are present and whether the services answer.

## Commands

From this folder:

- `npm test`, `npm run lint`, `npm run typecheck`: free checks
- `npm run build && npm run test:e2e`: the browser test (free; run `npx playwright install chromium` once first)
- `npm run dev:test`: the app against a test Supabase project named in `.env.test.local`

## Layout

- `src/app/`: pages and API routes
- `src/lib/`: security, request limits, settings, knowledge retrieval, schemas
- `src/components/`: the form's building blocks
- `supabase/migrations/`: database schema (run in order on your own Supabase project)
- `e2e/`: the browser test

# Tremolo

A public library of sheet music written in [ABC notation](https://abcnotation.com/):
browse, search, read, transpose, play and edit tunes. Sheets are public by
design; signed-in users can create/edit their own sheets and organize them
into lists.

## Stack

- [Next.js 16](https://nextjs.org/) (App Router) · React 19 · TypeScript
- Tailwind CSS 4 · [abcjs](https://paulrosen.github.io/abcjs/) for rendering & playback
- Auth: [Supabase](https://supabase.com/) (email/password)
- PostgreSQL via Prisma (schema/migrations) + Kysely (queries)

## Run locally

1. Start Postgres: `npm run docker:up` (exposes it on port 5434)
2. Create a `.env` (names only — ask the maintainer for values):
   - `DATABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. `npm run dev` → http://localhost:3000

## Checks

```bash
npm run lint             # ESLint
npm run type-check       # tsc --noEmit
npm run test             # Vitest
npm run build            # production build (needs no DB/Redis)
npm run check:colors     # design-token guardrail
npm run check:anon-html  # private-data tripwire against a running server
                         # (BASE_URL, optional SLUG/SLUGS)
```

Database tooling: `npm run db:generate` (Prisma + Kysely types),
`npm run db:migrate`, `npm run db:format`.

# ISR / Static Rendering — Decisions & Final State

Date: 2026-12-11

## Decisions

- **All sheets are public by design** — a public library; anyone can list and
  read every sheet. No `isPublic` flag. Mutations stay owner-guarded.
- **ISR, not build-time prerendering of sheets** — `next build` needs no DB.
  Sheet pages use `generateStaticParams` → `[]`: rendered on the first
  request, then cached incrementally.
- **Long revalidate window + immediate mutation invalidation** — 24 h
  (`revalidate = 86400`) for `/` and `/sheet/[slug]`; every sheet mutation
  `revalidatePath`s the affected concrete paths immediately. List mutations
  affect only private pages (client-side invalidation, no public paths).
- **Notation stays client-side** — abcjs in the browser, lazy-loaded on the
  sheet page; no server-side SVG.
- **Classic ISR, not Cache Components/PPR** — chrome is client components;
  user data is fetched client-side via Server Actions + React Query. PPR
  remains a possible later opt-in.

## Final state

| Route | Rendering |
|---|---|
| `/` | ISR (`revalidate = 86400`), server-rendered sheet list seeds the client grid |
| `/sheet/[slug]` | On-demand ISR (`generateStaticParams` → `[]`, `revalidate = 86400`) |
| `/trainer`, `/sight-reading`, `/note-hit` | Static |
| `/list/[listId]`, `/list/[listId]/all`, `/trash` | Dynamic (private, guarded) |

- **Public vs private split:** public pages' server trees contain only
  public data; the `(app)` layout is static. User chrome (avatar, sidebar
  lists, editor, add-to-list) is fetched client-side (`useUser`/`useLists`/
  `useIsSheetOwner` over per-user Server Actions — never in cached HTML).
  Public sheet payloads carry no `userId`.
- **Home grid search** is pure client state (`useGridFilters` +
  `app/utils/grid-url.ts`): no `useSearchParams` (no CSR bailout — the grid
  is in the prerendered `/` HTML), URL mirrored via direct
  `history.replaceState`, Fuse filtering per keystroke. Dates render via a
  fixed-`Europe/Bratislava` `Intl.DateTimeFormat` (`app/utils/date.ts`) so
  ISR HTML and hydration agree.
- **Invalidation map** (mutations → `revalidatePath`): create → `/`,
  `/sheet/<slug>`; update → `/`, `/sheet/<oldSlug>`, `/sheet/<newSlug>`;
  delete → `/`, `/sheet/<oldSlug>`; restore → `/`, `/trash`,
  `/sheet/<previousSlug>`, `/sheet/<newSlug>` (restore regenerates a clean
  slug); hard-delete → `/`, `/trash`, `/sheet/<slug>` (also removes
  `ListItem` rows + prunes `List.sheetIdsOrder` in one transaction — the FK
  is ON DELETE RESTRICT).
- **Redis is gone** — the Full Route Cache covers all public reads
  (`be/db/cache.ts`, ioredis/superjson, and per-mutation cache evictions
  were deleted; mutations keep only `revalidatePath`).
- **Tripwire:** `npm run check:anon-html` fetches `/` and optional
  `SLUG`/`SLUGS` sheet pages from a running server (anonymous) and fails on
  user-identifying JSON keys.

## Deferred

- PPR / `cacheComponents` opt-in and a `requireListOwnership` guard helper
  — both assessed as not worth it now. (Lazy abcjs on `/trainer` — the
  last deferred perf item — was implemented: abcjs loads on first use via
  `app/utils/load-abcjs.ts`, cutting `/trainer`'s initial JS by ~37%.)

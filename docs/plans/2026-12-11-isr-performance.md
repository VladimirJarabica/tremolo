# ISR / Static-Rendering Performance Plan

Date: 2026-12-11

## Overview

Goal: make every public surface of Tremolo — home page, sheet (song) pages,
list-shared sheet views — as fast as possible by serving **prerendered /
incrementally-static HTML** from the framework cache (ISR), with anything
user-specific (login state, avatar, edit button, "add to list", private list
data) rendered **after** the static shell: client-side via React Query, never
blocking it. Login stays exactly as it is (Supabase + `proxy.ts`).

Today the opposite is true: **every route in the app is dynamic (ƒ)** because
the shared `(app)` layout awaits `getUser()`/`getLists()` (→ `cookies()`) for
every request, and the home page's sheet list only appears after a client-side
Server Action POST → Redis → Postgres round trip. Nothing is cacheable at the
HTML layer; Redis only caches two read payloads.

The plan: split routes into *shared-static* (public sheet content) vs
*per-user* (lists, trash, ownership UI), convert the shared-static routes to
classic ISR with route-level `revalidate`, move the user chrome to client
hooks, delete the app-level Redis cache (same play as the Helinotes ISR plan —
the framework cache replaces it), and lazy-load `abcjs` so the static shell
paints instantly. Classic ISR (not Cache Components / PPR) is recommended for
this round; PPR is a later opt-in — see **§Decision**.

### Evidence (measured 2026-12-11, `next build`, no DB/Redis connected)

| Route | Build output | Root cause |
|---|---|---|
| `/` | ƒ Dynamic | `(app)/layout.tsx` → `getLists()` + `getUser()` → `cookies()` |
| `/sheet/[slug]` | ƒ Dynamic | layout **and** page call `getUser()`/`getLists()` |
| `/list/[listId]`, `/list/[listId]/all` | ƒ Dynamic | guarded per-user reads (`getList`, `getListWithSheets`) |
| `/trainer`, `/sight-reading`, `/note-hit` | ƒ Dynamic | **only** the `(app)` layout's `cookies()` — pages have no server data |
| `/trash` | ƒ Dynamic | `getDeletedSheets()` → `getUserContext()` → `cookies()` |
| `/_not-found` | ○ Static | no dynamic access |

- `npm run lint`: 1 warning (`sheet-detail.tsx` effect dep). `npx tsc --noEmit`: clean. `npm test`: 126 passed. Build succeeds with **no DB/Redis** (all prerender attempts bail at `cookies()` first).
- Home content path: `SheetGrid` (client) → `getAllSheets` Server Action POST → `cached()` Redis (global key `getAllSheets`, 1 h TTL) → Postgres. The dynamic HTML itself contains **zero sheet data**.
- `abcjs` ships as one **488 KB** (pre-gzip) chunk (`static/chunks/e769…js`), imported statically by `AbcViewer` and `MultiAbcViewer` → on the critical path of every sheet page.
- `proxy.ts` runs on every non-asset request; `updateSession` → `supabase.auth.getClaims()` — locally verified via cached JWKS for asymmetric-key projects, but falls back to a network `getUser()` for legacy HS256 projects, and runs even for anonymous visitors (`@supabase/auth-js/dist/module/GoTrueClient.js:2792–2860`).

### Decisions (2026-12-11)

- **All sheets are public by design** — Tremolo is a public library: anyone
  can list and read every sheet. No `isPublic`/visibility flag will be added;
  every sheet read is shared-static content and ISR-eligible as-is.
  (Mutations stay owner-guarded; ownership is still per-user — see Phase 2.)
- **ISR only, never build-time prerendering of sheets** — `next build` must
  not need a DB. Sheet pages use `generateStaticParams` returning `[]` with
  `dynamicParams: true`: rendered on the first request, then cached
  incrementally. (For the non-dynamic home route there is no on-demand
  mechanism — it prerenders at build; a DB-less build renders its empty
  state gracefully, see Phase 4.)
- **Long revalidate window + immediate mutation invalidation** — 24 h
  (`revalidate = 86400`) for `/` and `/sheet/[slug]`. Every mutation that
  affects a public page (create/update/delete/restore/hard-delete sheet,
  slug change) must `revalidatePath` the affected concrete paths
  immediately. List changes affect only private pages (no public-path
  revalidation needed).
- **Notation stays client-side** — abcjs renders in the browser,
  lazy-loaded; no server-side SVG rendering (jsdom) experiment.

### Implementation status (2026-12-11, second pass)

Phases **0–4 implemented** plus the cheap parts of Phase 6 (lazy `abcjs` +
lazy owner-only editor on the sheet page). Phase 5 (Redis removal) is

deliberately deferred — until then every sheet mutation evicts **both** the
Redis keys and the ISR paths. Deferred: lazy abcjs on `/trainer` (it eagerly
imports abcjs for its note player — pre-existing), Phase 7 (PPR).
Baseline: before this pass `next build` marked **every route ƒ Dynamic**;
after: `/` and the trainer pages are static/ISR, `/sheet/[slug]` is on-demand
ISR (`revalidate = 86400`, `generateStaticParams` → `[]`), `/list/*` and
`/trash` stay dynamic (private). `npm run check:anon-html` (new, runs
against a live server — see the fourth pass) guards page HTML against
private-data leaks.

Third pass (independent review fixes): hard-delete now removes `ListItem`
rows and prunes `List.sheetIdsOrder` in the same transaction (FK is ON DELETE
RESTRICT — the delete previously failed silently); restore regenerates a
clean slug and revalidates old + new paths; `getUser` projects to
`{ id, email }`; the tripwire covers more keys with explicit escape-pattern
matching plus a live post-deploy variant (`check:anon-html:live`).

Fourth pass (home search, then simplicity review): the home grid's filters
are pure client state (`useGridFilters` + `app/utils/grid-url.ts`) — no
`useSearchParams` (no CSR bailout; the grid is in the prerendered `/` HTML),
URL mirrored via direct `history.replaceState`. Simplified after the
simplicity review: no debounce/popstate/restore machinery (one seeded state;
search filters on every keystroke with Fuse; Next's router handles
back/forward via remount), the mock-based BE tests were deleted
(user-approved), the tripwire was consolidated into a single
live-server script (`check:anon-html`, BASE_URL + SLUG/SLUGS),
`dynamicParams` dropped from the sheet page (default), and the
`handleGuardedApi` digest re-throw stays — removing it re-logs `/trash`'s
normal bailout as an internal error (verified). Dates render via a fixed
`Europe/Bratislava` `Intl.DateTimeFormat` (`app/utils/date.ts`) so ISR HTML
and client hydration agree; date-fns@4.1.0 ignores its `timeZone` option.

Deferred (from the independent review):

- **M3 — Redis/ISR ordering:** both layers are evicted/revalidated by every
  mutation, but sequentially — there is a brief window mid-mutation where
  one layer is fresher than the other. Goes away with Phase 5 (Redis
  removal).
- **M4 — `requireListOwnership` helper:** list BE functions inline
  `getUserContext` + `userId` filters; a shared guard helper (mirroring
  `requireSheetOwnership`) would keep them uniform.

### Non-goals (explicitly out of scope)

- Changing the auth stack (Supabase stays; `proxy.ts` session refresh stays).
- Adding a visibility model (`isPublic`) — decided against (see Decisions
  above). Sheets are public by design, so no `isPublic` migration gates this
  plan.
- Making `/list/*` or `/trash` static — they are per-user by design and stay dynamic.
- abcjs render *algorithm* performance, DB indexing, or the remaining `docs/CODE_REVIEW.md` items not on the critical path of this plan.

### A note on sources

`node_modules/next/dist/docs/` **does not exist** in this install (16.1.6 ships only `README.md` + source). All Next.js 16 claims below were verified against the shipped code and are cited inline:

- `node_modules/next/dist/server/config-shared.d.ts` — top-level `cacheComponents` ("automatically cache page-level components and functions … includes Partial Prerendering support", lines ~1040–1046); `experimental.ppr` deprecated and merged into `cacheComponents` (lines ~509–510, ~597–599).
- `node_modules/next/cache.js` — exports `unstable_cache`, `updateTag`, `revalidateTag`, `revalidatePath`, `refresh`, `cacheLife`, `cacheTag` (the `unstable_cacheLife`/`unstable_cacheTag` spellings are deprecated shims).
- `node_modules/next/dist/server/web/spec-extension/revalidate.js` + `.d.ts` — `updateTag` is **Server-Action-only** (read-your-own-writes); `revalidateTag(tag, profile)` requires a profile (`"max"` or `CacheLifeConfig`) — single-arg is deprecated; `revalidatePath(path, type?)` warns and is a no-op for dynamic paths without `type`; `revalidatePath("/")` also invalidates `/index`.
- `node_modules/next/dist/build/segment-config/app/app-segment-config.d.ts` — segment config still supports `revalidate?: number | false`, `dynamicParams?: boolean`, `dynamic?: 'auto' | 'error' | 'force-static' | 'force-dynamic'` (classic ISR lives).
- `node_modules/next/dist/server/lib/cache-control.js` — ISR responses emit `Cache-Control: s-maxage=<revalidate>, stale-while-revalidate=<expire-revalidate>`.
- `node_modules/next/dist/server/app-render/app-render.js` + `app-render/dynamic-rendering.d.ts` — PPR runtime exists (`postponedState`, `renderResumeDataCache`; "with PPR we can now deopt parts of a React tree as dynamic while still keeping other parts static").
- `node_modules/next/dist/server/next-server.js:979`, `route-modules/pages/pages-handler.js`, `image-optimizer.js` — `x-nextjs-cache` is set for the **Pages Router / images / on-demand revalidation**, not generically for App Router pages; App Router ISR is observable via `Cache-Control`/`ETag`/`Age` (and `x-vercel-cache` on Vercel).
- `node_modules/next/dist/server/revalidation-utils.js` — tag revalidation flows through cache handlers with `cacheLife` profiles.

---

## Current state analysis

### Rendering: why everything is ƒ

`app/(app)/layout.tsx` is an async server layout that does
`Promise.all([getLists(), getUser()])`. Both go through
`getUserContext()` → `getCurrentUser()` → `lib/supabase/server.ts` →
`await cookies()` — a dynamic API. In classic rendering (no PPR) one
`cookies()` anywhere in a route's tree marks the **whole route** dynamic
(`app-render/dynamic-rendering.js`; the build log confirms
`DYNAMIC_SERVER_USAGE` bailouts for `/`, `/trainer`, `/trash`, …).

`app/trash/page.tsx` is dynamic for the same reason (guarded read).
`/sheet/[slug]` additionally awaits `getSheetBySlug` (public, Redis-cached)
**plus** `getLists()` + `getUser()` per-user data in the same page — the
exact anti-pattern for static rendering: shared content and per-user content
fetched together, so nothing can be cached.

Also worth noting: `handleGuardedApi` catches the build-time
`DYNAMIC_SERVER_USAGE` error and logs it as "internal error" — harmless, but
it hides the real reason routes are dynamic. The `catch` should re-throw
errors carrying a `digest` (Next's contract for control-flow errors).

### Data model: what is shared-static vs per-user

| Data | Visibility today | ISR-eligible? |
|---|---|---|
| Sheet read by slug/id (content, title, author, source, meter, tempo, scale) | **Public by design** (decided 2026-12-11 — no `isPublic` field; the comments in `be/sheet/get-sheet-by-slug.ts`, `get-all-sheets.ts` already document this, mutations stay owner-guarded) | ✅ identical for every visitor |
| Sheet **owner id** (`userId`) | Shipped in the public payload; used by `SheetDetail` for `isOwner` | ⚠️ not private content, but an internal identifier in every static HTML — remove (see Phase 2) |
| Sheet listing (`getAllSheets`) | Public | ✅ |
| Lists (`getLists`, `getList`, `getListWithSheets`) | Per-user, guarded | ❌ never in public cache |
| Trash (`getDeletedSheets`) | Per-user, guarded | ❌ |
| Current user (`getUser`) | Per-user | ❌ client-side only |

**Rule for the refactor:** a route's server tree may only contain data that
is byte-identical for anonymous and logged-in visitors. Everything else moves
behind client-side Server Action calls (which are per-request POSTs, never
cached, never in HTML) — or, later, a PPR dynamic hole.

### Invalidation today

Every mutation action calls `revalidatePath("/")` — currently a no-op
(nothing is cached at the route layer; only the two Redis keys exist, evicted
by hand in `be/sheet/{create,update,delete,hard-delete,restore}-sheet.ts`).
`updateSheet` regenerates the slug on title change; `deleteSheet` renames the
slug to `deleted-<ts>` — both matter for path-based invalidation later.
`revalidate.js` warns that `revalidatePath` with a **dynamic** path and no
`type` is a no-op — all new calls must use concrete paths like
`/sheet/my-tune`.

### The Redis cache (`be/db/cache.ts`)

Global keys (`getAllSheets`, `getSheetBySlug:<slug>`), 1 h TTL, superjson,
eager client construction (M7 risk), errors excluded via `shouldCache`. It
exists purely because every read was a per-request DB hit. Once public reads
happen inside ISR page renders, the **Full Route Cache** caches strictly more
(HTML + RSC payload + metadata) with framework-grade invalidation
(`revalidatePath`/tags). Per-user reads must not be globally cached anyway.
**Redis can go away entirely** — Phase 5.

---

## Decision: classic ISR vs Cache Components / PPR

| | **A. Classic ISR** (`revalidate` + `revalidatePath`) | **B. `cacheComponents: true`** (`'use cache'` + PPR) |
|---|---|---|
| Mechanism | Route segment config; pages without dynamic access are prerendered/on-demand ISR-cached; invalidation via `revalidatePath` (works in Server Actions and Route Handlers) | Whole-app opt-in; cached scopes via `'use cache'` + `cacheTag`/`cacheLife`; per-user parts become **dynamic holes** streamed inside a static shell (Suspense) |
| Migration blast radius | Per-route, incremental; ship one route at a time | App-wide flip: build immediately errors on any unsuspended dynamic access (incl. `/list/*`, `/trash`) until every route is fixed; stricter dev-mode errors |
| Invalidations | `revalidatePath(concretePath)` — already the app's vocabulary | `updateTag` (Server Actions, read-your-own-writes) / `revalidateTag(tag, profile)` — nicer, tag-based |
| Auth shell | Client React Query round trip after hydration (skeleton in static HTML) | Server-streamed hole — no client round trip, but per-request render of the hole |
| Vercel | First-class (CDN `s-maxage`, `x-vercel-cache: HIT`) | First-class (incl. fluid compute) |
| Maturity in 16.1.6 | Long-stable semantics (`app-segment-config.d.ts` confirms `revalidate`/`dynamicParams`) | New top-level flag (`config-shared.d.ts`); semantics still evolving |
| Fits Tremolo because… | Chrome is already client components (`AppShell`, `Header`, `SheetList`, `SheetDetail`, `SheetGrid` are all `"use client"`); only 2 server-side data calls (`getLists`, `getUser`) need moving | …it duplicates what client hooks give us, while forcing a big-bang migration of private routes that gain nothing from it |

**Recommendation: Option A (classic ISR) now.** The public/private split it
requires is needed under either option, it is shippable route-by-route, and
the anonymous-visitor experience (the "fast as possible" audience for shared
sheet links) is identical. Keep **Option B as a later opt-in (Phase 7)** once
Phases 1–5 have landed: at that point enabling `cacheComponents` mainly buys
server-streamed user shells and `'use cache'`/`cacheTag` for BE reads, and
the codebase will already be shaped for it. Do **not** use
`dynamic = 'force-static'` anywhere — correctness comes from removing the
dynamic access, not suppressing the error.

---

## Target architecture

| Route | Target rendering | How |
|---|---|---|
| `/` | ISR `revalidate = 86400` | Server component calls BE `getAllSheets()` directly; passes `initialSheets` to `SheetGrid` (seeds React Query) |
| `/sheet/[slug]` | ISR `revalidate = 86400`, on-demand params (`generateStaticParams` → `[]`, `dynamicParams: true`) | Page + `generateMetadata` call BE `getSheetBySlug()` directly; no per-user data in tree; owner UI client-side |
| `/trainer`, `/sight-reading`, `/note-hit` | ○ Static | Fall out for free once the `(app)` layout stops reading cookies |
| `/list/[listId]`, `/list/[listId]/all` | ƒ Dynamic (kept) | Private by design; already have `loading.tsx` skeletons |
| `/trash` | ƒ Dynamic (kept) | Private by design |
| User chrome (avatar, New Sheet, sidebar lists, editor, add-to-list) | Client React Query (`useUser`, `useLists`, `useIsSheetOwner`) via existing Server Actions | Never in server tree → never in static HTML |

Public page render flow after the plan (anonymous visitor):

```
GET /sheet/my-tune
  → proxy.ts (session refresh; skipped fast when no sb-* cookie)
  → Full Route Cache HIT → static HTML (title, meta, sheet body, notation container)
  → hydration: small JS; abcjs chunk lazy; useUser/useLists/useIsSheetOwner POSTs
     → render login button (anon) or editor+add-to-list (owner)
```

---

## Phases

### Phase 0 — Baseline & guardrails

**Goal:** capture "before" numbers and add a leak tripwire before touching
rendering.

**Changes**

- Record (this doc's Evidence table is the start): build route table, per-route TTFB via
  `curl -s -o /dev/null -w "TTFB %{time_starttransfer}s\n" http://localhost:3000/…`
  against `next start` with DB+Redis up, Lighthouse (mobile) for `/`,
  `/sheet/<slug>`.
- Add a small script/CI check: `curl` a rendered sheet page while logged out
  and grep the HTML for `"email"`, `"userId"`, `"items"` (list data) — must be
  absent. This is the regression tripwire for every later phase.
- Fix `handleGuardedApi` to re-throw errors with a `digest` property (Next
  control-flow errors like `DYNAMIC_SERVER_USAGE` must propagate), so the
  build log stops mislabeling bailouts as internal errors.

**Acceptance:** before-numbers recorded in this doc's follow-up; tripwire
green on current dynamic output (already true — anon HTML has no email).

---

### Phase 1 — De-dynamize the `(app)` shell

**Goal:** remove every per-user read from the shared layout so child routes
become static-eligible; logged-in UI moves fully client-side.

**Changes**

- `app/(app)/layout.tsx`: drop `getLists()`/`getUser()`; render
  `<SidebarProvider><AppShell>{children}</AppShell></SidebarProvider>` —
  a synchronous, static layout.
- New hooks (React Query, QueryProvider already wraps the app):
  `useUser()` → existing `getUser` action (key `["me"]`), `useLists()` →
  existing `getLists` action (key `["lists"]`). Set `staleTime` (e.g. 5 min)
  so the sidebar doesn't refetch on every navigation.
- `AppShell`/`Header`/`SheetList` consume the hooks instead of props
  (`user`, `lists`, `isLoggedIn`). Reserve layout space (skeleton avatar /
  collapsed sidebar) to avoid layout shift while queries resolve.
- `AuthDialogs`/`UserMenu`: after `signIn`/`signOut`, invalidate
  `["me"]`/`["lists"]` (replaces today's `router.refresh()` reliance — a
  static page's RSC refresh no longer carries user data).
- `AddToListDialog`: take lists from `useLists()` instead of props.

**Acceptance**

- Build route table: `/trainer`, `/sight-reading`, `/note-hit` → ○ Static
  (no server data + static layout). `/` and `/sheet/[slug]` still ƒ (they
  read sheet data — next phases).
- Logged-out `view-source:` of any page contains no email/list data
  (tripwire). Logged-in: avatar + sidebar lists appear after hydration.

---

### Phase 2 — Sheet page: shared-static render, ownership client-side

**Goal:** `/sheet/[slug]` renders only public sheet data server-side.

**Changes**

- Page + `generateMetadata` call `getSheetBySlugBE` **directly** (import the
  BE function, not the `"use server"` action — actions stay for client
  callers). `notFound()` stays (ISR caches 404s with the page's revalidate).
- Remove `getLists()`/`getUser()` from the page; `SheetDetail` takes only
  `sheet` and reads `listId` (URL), lists, transpose context, and ownership
  from `useLists()`/`useUser()`.
- **Ownership:** new guarded BE `isSheetOwner(sheetId)` +
  action returning `ApiResponse<boolean>`; `SheetDetail` gates
  `SheetEditor`/Add-to-list on `useIsSheetOwner(sheetId)`. Remove `userId`
  from the public `getSheetBySlug`/`getSheet` payloads (finally actioning
  CODE_REVIEW C1's note — static HTML must not carry owner identifiers).
- Transpose badges ("lists containing this sheet") become client-derived
  from `useLists()`.

**Acceptance**

- `view-source` of a sheet page (logged out): title, meta description, ABC
  body present; **no** `userId`, no list data. Owner sees the editor only
  after hydration (brief skeleton acceptable).
- `GET /sheet/<slug>` still correct for private-behaving flows: mutations
  remain owner-guarded (unchanged BE guards).

---

### Phase 3 — Turn on ISR + path invalidation

**Goal:** public routes served from the Full Route Cache; mutations evict
exactly what they change.

**Changes**

- `app/(app)/sheet/[slug]/page.tsx`: `export const revalidate = 86400` and
  `generateStaticParams` returning `[]` with `dynamicParams: true` (explicit)
  → **on-demand ISR only**: sheet pages are rendered on the first request and
  then cached incrementally; **nothing is prerendered at build** (build needs
  no DB — decided).
- Mutations — extend the existing `revalidatePath` calls (all must use
  **concrete** paths; `/sheet/[slug]`-style paths are warned-as-no-op):

  | Action | revalidatePath calls (in addition to `/`) |
  |---|---|
  | `createSheet` | `/sheet/<slug>` (evicts a possibly-cached 404 for a slug requested before the sheet existed) |
  | `updateSheet` | `/sheet/<oldSlug>`, `/sheet/<newSlug>` (slug regenerates on title change) |
  | `deleteSheet` | `/sheet/<oldSlug>` (slug is renamed → next render 404s and is cached as such) |
  | `restoreSheet` | `/sheet/<previousSlug>` (mangled, may hold a cached 404), `/sheet/<newSlug>` (restore regenerates a clean slug from the title), `/trash` |
  | `hardDeleteSheet` | `/sheet/<slug>`, `/trash` |
  | list mutations (create/update/delete list, add/remove sheet, reorder, transpose) | no public-path revalidation needed (list data lives only in private/dynamic pages + client state after Phase 1–2); rely on client `queryClient.invalidateQueries(["lists"])` + `refresh()` from `next/cache` where a Server Action must refresh client-cached dynamic data |

  (`revalidatePath("/")` already also invalidates `/index` —
  `revalidate.js:82–87`.)

**Acceptance**

- `npm run build`: `/sheet/[slug]` listed with its revalidate value (not ƒ).
- With `next start`: second `GET /sheet/<slug>` → `Cache-Control:
  s-maxage=86400, stale-while-revalidate=…`, same `ETag`, `304` on conditional
  request; TTFB < 50 ms warm (self-hosted; on Vercel expect `x-vercel-cache:
  HIT` and edge TTFB < ~50 ms). **Note:** `x-nextjs-cache` is not emitted for
  App Router pages in 16.1.6 (Pages Router/images only) — measure via the
  headers above.
- After `updateSheet` (rename + content edit), a fresh `GET /sheet/<newSlug>`
  shows new content on the **next** request (not after TTL); old slug 404s.
- After `deleteSheet`, `GET /sheet/<oldSlug>` → 404 within one request.

---

### Phase 4 — Home page server-rendered

**Goal:** anonymous home HTML contains the sheet list; no action POST before
first paint.

**Changes**

- `app/(app)/page.tsx`: async server component calling BE `getAllSheets()`
  directly, `export const revalidate = 86400`, pass `initialSheets` to
  `SheetGrid`.
- **DB-less builds** (decided: build must not need a DB): a non-dynamic
  route has no on-demand-ISR mechanism — it prerenders at build. When the
  DB/Redis are unreachable at build, `getAllSheets` fails gracefully and the
  **empty state** is prerendered instead (build still passes). Production
  builds (Vercel, DB reachable) prerender real data; a DB-less prerendered
  empty page self-heals on the first mutation (immediate revalidation) or
  after the 24 h window. Trade-off accepted with the decision.
- `SheetGrid`: seed React Query with `initialData` (key `["sheets"]`); keep
  all client filtering/search/sort/pagination logic untouched (URL state via
  `useSearchParamsState` stays client-side — the layout's `Suspense` already
  covers `useSearchParams`). After mutations, invalidate `["sheets"]` +
  `router.refresh()` (route revalidates server-side).
- `getAllSheets` action remains for authenticated refetches; both page and
  action call the same BE function.

**Acceptance**

- Logged-out `view-source:/` contains sheet titles (server-rendered grid);
  tripwire green (no user data).
- Build: `/` shows revalidate value; second request serves from cache
  (`s-maxage=86400`), TTFB < 50 ms warm.
- Filters/search still work client-side with zero behavior change.

---

### Phase 5 — Delete the Redis layer (separate later PR)

**Goal:** one cache (the framework's), one source of truth for invalidation.

**Status:** deliberately deferred — Redis stays for now. Until it is
removed, every mutation must evict **both** layers: the Redis keys
(existing `deleteCacheKey` calls) and the ISR paths (Phase 3
`revalidatePath` calls), so neither layer can serve stale data after a
mutation.

**Changes**

- `be/sheet/get-sheet-by-slug.ts` / `get-all-sheets.ts`: drop the
  `cached()` wrapper (direct DB read; the route cache now absorbs the read
  frequency — DB is hit once per revalidation window per route, not per
  visitor).
- Delete `be/db/cache.ts`, all `deleteCacheKey` calls in
  `be/sheet/{create,update,delete,hard-delete,restore}-sheet.ts` (replaced by
  Phase 3 `revalidatePath` calls), the `REDIS_URL` env var, and the
  `ioredis` + `superjson` deps (superjson is only used by the cache).
- Bonus: removes the M7 eager-init/outage-hang risk and the whole "global
  cache key must be visibility-scoped" class of bugs from CODE_REVIEW H2.

**Acceptance**

- `npm run lint`, `npx tsc --noEmit`, `npm test`, `npm run build` pass.
- `grep -r "REDIS_URL\|ioredis\|superjson" be/ app/ lib/` → no hits; `.env`
  name list no longer needs `REDIS_URL`.
- Sheet/list/user flows behave identically (mutations invalidate via routes,
  per-user reads hit DB per call — volume is low and per-user).

---

### Phase 6 — Client bundle diet on public pages

**Goal:** the static shell paints instantly; heavy code loads on demand.

**Changes**

- `abcjs` (488 KB chunk) → load lazily: in `sheet-detail.tsx` and
  `multi-abc-viewer.tsx` consumers, `const AbcViewer = dynamic(() =>
  import("./abc-viewer"), { ssr: false, loading: () =>
  <NotationSkeleton /> })`. abcjs needs the DOM anyway (`renderAbc` writes
  into a ref) so `ssr: false` is required, not a compromise. HTML still
  contains title/meta/source + skeleton immediately; notation renders on
  chunk arrival (it *is* the LCP — but HTML + hydration start earlier, and
  the chunk fetch parallels hydration).
- Owner-only code (`SheetEditor` ~381 lines + `AddToListDialog`) →
  `dynamic()` gated on `useIsSheetOwner` so anonymous/reader pages never
  download it.
- Keep `abcjs/abcjs-audio.css` with the lazy chunk (already imported inside
  the viewer modules).
- ~~Server-rendered notation SVG~~ — **decided against (2026-12-11):**
  notation stays client-side only; abcjs in the browser, lazy-loaded. No
  jsdom/server-SVG experiment.

**Acceptance**

- `/` initial JS does not include the abcjs chunk (check build chunk map /
  network tab); sheet page initial JS measurably smaller.
- Lighthouse on `/sheet/<slug>`: LCP improves (record before/after; target
  LCP < 2 s on fast 3G/mobile-emulated, was ~2× that with eager abcjs +
  dynamic SSR).
- Print view (`/list/[id]/all`, private/dynamic) still works with lazy
  viewer.

---

### Phase 7 (optional, later) — Cache Components / PPR opt-in

**Goal:** replace the client-side auth shell with server-streamed dynamic
holes; adopt `'use cache'` + `cacheTag` for BE reads.

**Changes (only after Phases 1–5 are stable)**

- `next.config.ts`: `cacheComponents: true` (the top-level flag;
  `experimental.ppr` is merged into it in 16).
- Move `useUser`/`useLists` back into server components inside
  `<Suspense>` → PPR static shell + streamed holes (anonymous visitors get
  the pure static shell; logged-in users get holes without a client round
  trip).
- Wrap public BE reads (`getSheetBySlug`, `getAllSheets`) in `'use cache'` +
  `cacheTag("sheet", "sheet:<slug>")` + `cacheLife("hours")`; switch mutation
  actions from `revalidatePath` to `updateTag("sheet:<slug>")` (Server
  Actions only, read-your-own-writes) and `revalidateTag(tag, "max")`
  elsewhere.

**Acceptance:** build passes under cacheComponents strictness (every dynamic
access suspended); behavior parity with Phase 5; `updateTag`-based mutations
show read-your-writes on the mutating client immediately.

---

## Proxy / auth notes (applies from Phase 1)

- `proxy.ts` itself does **not** force dynamic rendering (middleware runs
  before render; it reads request cookies, not `next/headers`). It does add
  per-request latency: keep it, but short-circuit when there is nothing to
  refresh — if no cookie starts with `sb-`, return `NextResponse.next()`
  before constructing the Supabase client. Anonymous visitors of static
  pages then pay ~0.
- `getClaims()` verifies locally via cached JWKS on asymmetric-key projects;
  if the Supabase project still uses HS256 it falls back to a network call
  **per request** — worth checking the project's JWT signing keys, since
  that would sit in front of every cache hit.
- Do not add route-protection redirects to `proxy.ts` for public pages;
  private routes keep BE-guard enforcement (redirect UX for anonymous
  `/list/*`, `/trash` visitors is handled client-side on `UNAUTHENTICATED`).

## Risk register

| Risk | Mitigation |
|---|---|
| **Private data baked into static HTML** (the headline risk) | Server trees contain only public data (Phases 1–2); `userId` removed from public payloads; CI tripwire greps anon HTML for email/userId/list data; per-user data only via Server Action POSTs (never cached) |
| Stale public content | revalidate window is long (24 h) **by decision**, compensated by immediate mutation-triggered `revalidatePath` on every affected concrete path (owner sees fresh immediately; other regions converge on next request / CDN purge via revalidation); Redis keys are evicted in the same mutations so neither layer serves stale data |
| Slug churn (rename/delete) leaving cached pages | deleteSheet/updateSheet evict old **and** new slug paths; renamed-away slugs 404 on next render (404s are cached with the page's revalidate — acceptable) |
| `/` prerendered empty on a DB-less build (Phase 4) | Decided trade-off: sheet pages are never prerendered (on-demand ISR); `/` prerenders its empty state gracefully when DB/Redis are unreachable at build. Production builds (DB reachable) prerender real data; a DB-less prerender self-heals on first mutation (immediate revalidation) or the 24 h window |
| Hydration flash of auth chrome (skeleton → avatar) | Reserved layout space; skeletons match final sizes |
| React Query stale sidebar after mutations | `["lists"]`/`["me"]` invalidation wired into every mutation's success path (Phase 1) |
| `revalidatePath` misuse (dynamic path without `type` = no-op warning) | Lint/grep rule: only concrete paths; covered in Phase 3 table |
| Redis removal changes action latency (DB per call) | Per-user, low-volume reads; React Query client cache + `staleTime` absorb repeats; no shared payload needs a cache anymore |
| 404 caching of never-existing slugs enables enumeration | Slugs are already public-by-design; no regression vs today (Redis cached the same reads) |

## Measurement plan (before/after)

- **Route table:** `npm run build` — before: all ƒ (this doc); after:
  `/`, `/sheet/[slug]` with revalidate; `/trainer` `/sight-reading`
  `/note-hit` ○; `/list/*`, `/trash` ƒ.
- **TTFB/cache:** `curl -sI` + `curl -w "%{time_starttransfer}"` per route,
  cold and warm (self-hosted `next start`); on Vercel additionally
  `x-vercel-cache: HIT|MISS` and Vercel Analytics. Acceptance: warm public
  routes < 50 ms edge / < 100 ms self-hosted.
- **Content correctness:** after each mutation, curl the affected paths and
  assert freshness/404 within one request.
- **Bundle:** network tab / `.next/static/chunks` sizes; abcjs absent from
  `/` initial load.
- **UX:** Lighthouse (mobile) on `/` and `/sheet/<slug>` — record FCP/LCP/TBT
  before Phase 1 and after Phases 4/6.
- Note: live "before" TTFB numbers must be captured with DB+Redis running in
  the user's environment (read-only investigation here couldn't start
  servers); the commands above are the protocol.

## Open questions

1. **Hosting:** Vercel confirmed? (Drives `x-vercel-cache` metrics and how
   attractive Phase 7/PPR is.)
2. **Private-route redirect UX:** should anonymous visits to `/list/*`,
   `/trash` redirect to login (client-side, via `UNAUTHENTICATED`) instead of
   rendering an empty shell?

Resolved on 2026-12-11:

- ~~Visibility model~~ — all sheets public by design; no `isPublic` flag.
- ~~`userId` removal from public payload~~ — decided yes; implemented in
  Phase 2 (guarded `isSheetOwner` action replaces it).
- ~~Revalidate windows~~ — 24 h (86400) for `/` and sheet pages, with
  immediate mutation-triggered `revalidatePath` on every affected path.
- ~~Build-time DB~~ — no DB at build: on-demand ISR only
  (`generateStaticParams` → `[]`); `/` prerenders its empty state gracefully
  when built DB-less.
- ~~Server-rendered notation SVG~~ — no; notation stays client-side
  (lazy-loaded abcjs).


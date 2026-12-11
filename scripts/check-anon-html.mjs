// Phase 0 guardrail (ISR plan, docs/plans/2026-12-11-isr-performance.md):
// prerendered HTML must never contain private/user data. Public pages are
// cached and shared by every visitor — anything user-specific (login state,
// email, owner ids, list data) must live only in client-side queries.
//
// Run: `npm run check:anon-html` AFTER `next build`. Intended for CI.
//
// What it checks: every `.html`/`.rsc` file under `.next/server/app` — the
// build's prerendered output (static pages, the `/` ISR shell, not-found
// pages) — for user-identifying JSON keys (see ./lib/anon-html-keys.mjs).
//
// NOT covered at build time: `/sheet/[slug]` — it is on-demand ISR
// (generateStaticParams returns [], nothing prerendered) and only exists
// once a running server renders it. For those pages use
// `npm run check:anon-html:live` (BASE_URL + optional SLUG) against a
// running server, post-deploy or in a smoke environment. The sheet page is
// additionally enforced structurally: the public BE payloads no longer
// select `userId` (be/sheet/get-sheet*.ts) and its server tree contains no
// per-user reads.
import { glob, readFile } from "node:fs/promises";

import { checkBody } from "./lib/anon-html-keys.mjs";

const files = [];
for await (const f of glob(".next/server/app/**/*.{html,rsc}")) files.push(f);

if (files.length === 0) {
  console.error(
    "check-anon-html: no prerendered output found — run `next build` first.",
  );
  process.exit(1);
}

const violations = [];
for (const file of files) {
  const raw = await readFile(file, "utf8");
  violations.push(...checkBody(raw, file));
}

if (violations.length > 0) {
  console.error("check-anon-html: FAILED — private data in prerendered HTML:");
  for (const v of violations) console.error(`  ${v}`);
  process.exit(1);
}

console.log(`check-anon-html: OK — ${files.length} prerendered file(s) clean.`);

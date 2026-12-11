// Live companion to check-anon-html: fetches pages from a RUNNING server and
// runs the same forbidden-key check on the response bodies. This is the only
// way to cover the on-demand ISR pages (`/sheet/[slug]`), which have no
// build-time output, so run it post-deploy or in a smoke environment.
//
// Run: BASE_URL=https://your-app SLUG=my-tune npm run check:anon-html:live
//   BASE_URL — server to test (default http://localhost:3000)
//   SLUG     — optional sheet slug; when set, `/sheet/<slug>` is checked too
//
// Requests are anonymous (no auth cookie) — exactly what the CDN caches.
import { checkBody } from "./lib/anon-html-keys.mjs";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const slug = process.env.SLUG;

const targets = ["/"];
if (slug) {
  targets.push(`/sheet/${slug}`);
} else {
  console.log("check-anon-html-live: SLUG not set — only '/' checked.");
}

let failed = false;
for (const path of targets) {
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      headers: { "cache-control": "no-cache" },
    });
  } catch (error) {
    console.error(`GET ${path}: fetch failed — is the server running at ${base}?`,
      error instanceof Error ? error.message : error);
    process.exit(1);
  }
  const body = await res.text();
  const label = `GET ${path} [${res.status}, cache-control: ${res.headers.get("cache-control") ?? "none"}]`;
  const violations = checkBody(body, label);
  if (violations.length > 0) {
    failed = true;
    for (const v of violations) console.error(v);
  } else {
    console.log(`${label}: clean`);
  }
}

if (failed) {
  console.error("check-anon-html-live: FAILED — private data in page HTML.");
  process.exit(1);
}
console.log("check-anon-html-live: OK.");

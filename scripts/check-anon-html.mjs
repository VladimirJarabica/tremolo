// Anon-HTML tripwire (ISR plan, docs/plans/2026-12-11-isr-performance.md):
// public pages are ISR/static and shared by every visitor — their HTML must
// never contain private/user data. Anything user-specific (login state,
// email, owner ids, list data) must live only in client-side queries.
//
// Fetches pages ANONYMOUSLY (no auth cookie — exactly what the CDN caches)
// from a running server and checks the bodies for user-identifying JSON
// keys. Covers `/` (prerendered at build) and, with SLUG/SLUGS given, the
// on-demand ISR sheet pages, which only exist on a running server — so run
// it post-deploy or against a smoke environment.
//
// Run: BASE_URL=https://your-app SLUGS=tune-1,tune-2 npm run check:anon-html
//   BASE_URL — server to test (default http://localhost:3000)
//   SLUG / SLUGS — optional sheet slug(s); SLUGS is comma-separated
//
// Key matching (as written — escaping cannot hide a hit): raw `"key":` (JSON
// / RSC flight), `\"key\":` (flight embedded in HTML), `\u0022key\u0022:`
// (flight unicode escapes). Keys cannot be triggered by sheet *content*
// (public by design); only an exact-value collision could, which fails
// loudly — never silently.

const FORBIDDEN_KEYS = [
  "userId",
  "authId",
  "email",
  "deletedAt",
  "password",
  "token",
  "accessToken",
  "refreshToken",
  "supabase",
];

const PATTERNS = FORBIDDEN_KEYS.map((key) => [
  key,
  [
    new RegExp(String.raw`"${key}"\s*:`),
    new RegExp(String.raw`\\"${key}\\"\s*:`),
    new RegExp(String.raw`\\u0022${key}\\u0022\s*:`),
  ],
]);

function checkBody(raw, label) {
  const violations = [];
  for (const [key, patterns] of PATTERNS) {
    if (patterns.some((pattern) => pattern.test(raw))) {
      violations.push(`${label}: contains forbidden key "${key}"`);
    }
  }
  return violations;
}

const base = process.env.BASE_URL ?? "http://localhost:3000";
const slugs = [
  ...(process.env.SLUG ? [process.env.SLUG] : []),
  ...(process.env.SLUGS ? process.env.SLUGS.split(",") : []),
].filter((slug) => slug !== "");

const targets = ["/", ...slugs.map((slug) => `/sheet/${slug}`)];
if (slugs.length === 0) {
  console.log("check-anon-html: SLUG/SLUGS not set — only '/' checked.");
}

let failed = false;
for (const path of targets) {
  let res;
  try {
    res = await fetch(`${base}${path}`, {
      headers: { "cache-control": "no-cache" },
    });
  } catch (error) {
    console.error(
      `GET ${path}: fetch failed — is the server running at ${base}?`,
      error instanceof Error ? error.message : error,
    );
    process.exit(1);
  }
  const body = await res.text();
  const label = `GET ${path} [${res.status}, cache-control: ${
    res.headers.get("cache-control") ?? "none"
  }]`;
  const violations = checkBody(body, label);
  if (violations.length > 0) {
    failed = true;
    for (const v of violations) console.error(v);
  } else {
    console.log(`${label}: clean`);
  }
}

if (failed) {
  console.error("check-anon-html: FAILED — private data in page HTML.");
  process.exit(1);
}
console.log("check-anon-html: OK.");

// Shared forbidden-key logic for scripts/check-anon-html.mjs (build output)
// and scripts/check-anon-html-live.mjs (running server).
//
// Public pages are ISR/static and shared by every visitor: their bodies must
// never contain private/user data. We check for user-identifying JSON KEYS
// (a key pattern cannot be triggered by sheet *content*, which is public by
// design — only an exact-value collision could, and that fails loudly).
//
// Encodings covered (matched as written, nothing is stripped or normalized,
// so a match can never be hidden by escaping):
//   1. `"key":`            — raw JSON / RSC flight data (.rsc files)
//   2. `\"key\":`           — flight data embedded in HTML as a JS string
//                            literal (self.__next_f.push)
//   3. `\u0022key\u0022:`  — unicode-escaped quotes used by the RSC flight
//                            serializer inside string values
// A literal `\u0022` inside sheet content could cause a false positive —
// acceptable: the tripwire must be loud, never silent.

export const FORBIDDEN_KEYS = [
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

/** Returns a violation message per (label, key) hit. */
export function checkBody(raw, label) {
  const violations = [];
  for (const [key, patterns] of PATTERNS) {
    if (patterns.some((pattern) => pattern.test(raw))) {
      violations.push(`${label}: contains forbidden key "${key}"`);
    }
  }
  return violations;
}

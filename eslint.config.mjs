import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // eslint-config-next 16.5.1 resolves eslint-plugin-react-hooks ^7.1,
      // whose set-state-in-effect rule flags our intentional "re-seed state on
      // prop change / restore localStorage after mount" effects — patterns
      // chosen deliberately for SSR/hydration consistency (see comments at
      // each call site). Warn instead of error until those call sites are
      // refactored.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;

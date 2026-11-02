import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // `next lint` only ever covered the app's own source tree; plain
    // `eslint .` lints the whole repo unless told otherwise, which would
    // otherwise pull in unrelated tooling scripts and ECC skill scaffolding.
    ".claude/**",
    "scripts/**",
    // Untracked /brag launch-video output (excluded via .git/info/exclude).
    "brag-output*/**",
  ]),
]);

export default eslintConfig;

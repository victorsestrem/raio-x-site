// @ts-check
import { builtinModules } from "node:module";

import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";
import prettier from "eslint-config-prettier";
import globals from "globals";
import tseslint from "typescript-eslint";

/** Every Node.js built-in, with and without the `node:` prefix. */
const nodeBuiltins = builtinModules.flatMap((name) =>
  name.startsWith("node:") ? [name] : [name, `node:${name}`],
);

export default defineConfig(
  {
    ignores: ["**/dist/**", "**/coverage/**", "**/.wrangler/**", "docs/layouts/**"],
  },
  eslint.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      eqeqeq: ["error", "always"],
      "no-console": "error",
    },
  },
  {
    files: ["*.js", "*.ts"],
    languageOptions: { globals: globals.node },
  },
  {
    // The core must run unchanged on Cloudflare Workers and on Node.js: no Node APIs at all.
    // See docs/adr/0001-ports-and-adapters-monorepo.md.
    files: ["packages/core/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: nodeBuiltins.map((name) => ({
            name,
            message:
              "packages/core is runtime-agnostic: declare a port in src/ports.ts and implement it in an adapter.",
          })),
        },
      ],
      "no-restricted-globals": [
        "error",
        { name: "process", message: "packages/core must not read the environment." },
        { name: "Buffer", message: "Use Uint8Array / TextEncoder in packages/core." },
        { name: "fetch", message: "Network access goes through the HttpClient port." },
      ],
    },
  },
  {
    files: ["**/*.test.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
  prettier,
);

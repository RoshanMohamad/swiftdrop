import js from "@eslint/js";
import ts from "typescript-eslint";
import globals from "globals";
import tableOwnership from "./eslint-rules/table-ownership.mjs";
export default ts.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "**/generated/**",
      "**/public/**",
      "docs/**",
      "output/**",
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
    },
  },
  // Module boundaries inside core-api (modular monolith).
  {
    files: ["apps/core-api/src/modules/**/*.ts"],
    plugins: { swiftdrop: { rules: { "table-ownership": tableOwnership } } },
    rules: {
      // 1. A module reaches into another module only through its index or service. The auth
      //    module's shared helpers (password, jwt, mail, transactions) are the one open surface.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^\\.\\./(?!auth/)[a-z-]+/(?!(index|service)\\.js$)[^/]+$",
              message:
                "Import another module only through its index.js or service.js, not its internals.",
            },
          ],
        },
      ],
      // 2. A module queries only the tables it owns; otherwise it calls the owner's service.
      "swiftdrop/table-ownership": "error",
    },
  },
);

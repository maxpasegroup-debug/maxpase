import js from "@eslint/js";
import { dirname } from "node:path";
import nextPlugin from "@next/eslint-plugin-next";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/.next/**", "**/.next-dev/**", "**/.local/**", "**/.private/**", "**/node_modules/**", "coverage/**", "dist/**"]
  },
  js.configs.recommended,
  {
    settings: { next: { rootDir: "client/" } },
    plugins: {
      "@next/next": nextPlugin
    },
    rules: {
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules
    }
  },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: dirname(import.meta.dirname)
      }
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { "argsIgnorePattern": "^_", "varsIgnorePattern": "^_" }
      ]
    }
  },
  {
    files: ["client/src/app/**/*.{ts,tsx}", "server/views/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{
          name: "next/image",
          message: "Use Image or PrivateImage from @client/components/ui/media."
        }],
        patterns: [
          { group: ["@heroui/*"], message: "Import the shared control from @client/components/ui." },
          {
            regex: "^@server/view-actions/(?!ssr-function$)",
            message: "Import named Server Functions from @server/view-actions/ssr-function."
          }
        ]
      }],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXOpeningElement[name.type='JSXIdentifier'][name.name=/^(a|button|form|img|input|select|textarea)$/]",
          message: "Use the matching shared component in @client/components/ui."
        },
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Render user-provided text as React children so React escapes it."
        }
      ]
    }
  },
  {
    files: ["**/*.d.ts"],
    rules: {
      "@typescript-eslint/triple-slash-reference": "off"
    }
  }
);

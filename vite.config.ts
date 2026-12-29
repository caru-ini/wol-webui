import { DtsCreator } from "typed-css-modules/lib/dts-creator.js";
import { type Plugin, defineConfig, lazyPlugins } from "vite-plus";

const GENERATED = ["**/routeTree.gen.ts", "**/.css-types/**", "dist/**", "migrations/**"];

const SERVER = "http://127.0.0.1:3030";

// Generates .css-types/ while the dev server runs; tsconfig rootDirs overlays it on src.
const cssModuleTypes = (): Plugin => {
  const creator = new DtsCreator({
    rootDir: import.meta.dirname,
    searchDir: "src",
    outDir: ".css-types",
    allowArbitraryExtensions: true,
  });
  return {
    name: "css-module-types",
    async transform(_code, id) {
      const file = id.split("?")[0];
      if (!file?.endsWith(".module.css")) {
        return;
      }
      const types = await creator.create(file, undefined, true);
      await types.writeFile();
    },
  };
};

export default defineConfig({
  build: {
    outDir: "dist/web",
    // The content security policy blocks data: fonts.
    assetsInlineLimit: 0,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: { "/api": SERVER, "/auth": SERVER },
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: lazyPlugins(async () => {
    const [{ tanstackRouter }, { default: react }] = await Promise.all([
      import("@tanstack/router-plugin/vite"),
      import("@vitejs/plugin-react"),
    ]);
    return [cssModuleTypes(), tanstackRouter(), react()];
  }),
  fmt: {
    sortImports: true,
    ignorePatterns: [...GENERATED, "pnpm-lock.yaml"],
  },
  lint: {
    plugins: ["typescript", "unicorn", "oxc", "react", "promise", "import"],
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    categories: {
      correctness: "error",
      suspicious: "warn",
    },
    options: {
      typeAware: true,
    },
    env: {
      builtin: true,
    },
    rules: {
      "typescript/no-unnecessary-type-assertion": "error",
      "typescript/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "typescript/no-unnecessary-boolean-literal-compare": "error",
      "typescript/no-unnecessary-template-expression": "error",
      "typescript/no-unnecessary-type-arguments": "error",
      "typescript/no-unsafe-enum-comparison": "error",
      "typescript/no-confusing-non-null-assertion": "error",
      "typescript/no-non-null-asserted-nullish-coalescing": "error",
      "typescript/no-import-type-side-effects": "error",
      "typescript/use-unknown-in-catch-callback-variable": "error",
      "typescript/no-floating-promises": "error",
      "typescript/await-thenable": "error",
      "eslint/no-shadow": "error",
      "eslint/no-unneeded-ternary": "error",
      "eslint/prefer-const": "error",
      "eslint/preserve-caught-error": "error",
      "eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "promise/no-multiple-resolved": "error",
      "react/button-has-type": "error",
      "react/jsx-no-script-url": "error",
      "react/react-in-jsx-scope": "off",
      "unicorn/prefer-node-protocol": "error",
      "oxc/no-barrel-file": ["error", { threshold: 1 }],
      "import/no-cycle": "error",
      "import/no-unassigned-import": "off",
      "vite-plus/prefer-vite-plus-imports": "error",
    },
    ignorePatterns: GENERATED,
    overrides: [
      {
        files: ["src/web/features/**"],
        rules: {
          "eslint/no-restricted-imports": [
            "error",
            {
              patterns: [
                {
                  group: ["@/web/features/*", "@/web/features/**"],
                  message:
                    "Features must not import each other. Move shared code to src/web/components or lib.",
                },
              ],
            },
          ],
        },
      },
      {
        files: ["**/*.test.ts", "**/*.test.tsx"],
        rules: {
          "typescript/consistent-type-assertions": "off",
          "typescript/no-unsafe-type-assertion": "off",
        },
      },
    ],
  },
  test: {
    include: ["src/**/*.test.ts"],
    // These need Bun: `pnpm test` and `pnpm test:binary` run them with `bun test`.
    exclude: ["**/*.bun.test.ts", "**/*.binary.test.ts"],
  },
});

import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

/**
 * The rules of docs/architecture.md that a program can check. ESLint takes only the last
 * configuration of a rule that fits a file, so each block below repeats what still holds.
 */
const noWorlds = {
  regex: "(^|/)cases/",
  message: "Only main.ts knows the worlds. Move what they share into a folder outside src/cases.",
};
const noOtherWorld = {
  regex: "^\\.\\./(?!\\.\\.)[^/]+/",
  message: "A world must not import another one. Move what they share out of src/cases.",
};
const noDrawing = {
  regex: "(/render/|/(view|diagram|drawer)$|/shell/(gpu|compositor|app|hud)$)",
  allowTypeImports: true,
  message: "A simulation knows nothing about drawing; only types may come from there.",
};
const imports = (...patterns) => ({
  "@typescript-eslint/no-restricted-imports": ["error", { patterns }],
});

/** Worlds that still import others, until each is split; take them off the list then. */
const NOT_YET_SEALED = [
  "src/cases/closed/closed-case.ts",
  "src/cases/curvature/curvature-case.ts",
  "src/cases/ground-walk/*.ts",
  "src/cases/s3-world/world-case.ts",
  // Not worlds, but they take from one.
  "src/character/appearance.ts",
  "src/ground/{frame-ground,terrain}.test.ts",
];

export default tseslint.config(
  { ignores: ["dist/", "node_modules/"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["bench/**/*.mjs", "scripts/**/*.mjs"],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    languageOptions: { globals: { ...globals.browser } },
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["src/main.ts", "src/cases/**", ...NOT_YET_SEALED],
    rules: imports(noWorlds),
  },
  {
    files: ["src/cases/*/**/*.ts"],
    ignores: NOT_YET_SEALED,
    rules: imports(noOtherWorld),
  },
  {
    // What happens in a world, and what is in its picture, depends on nothing but the input.
    files: ["src/cases/*/{sim,scene}.ts"],
    rules: {
      ...imports(noOtherWorld, noDrawing),
      "no-restricted-globals": [
        "error",
        ...["window", "document", "navigator", "performance", "localStorage", "fetch"],
        ...["setTimeout", "requestAnimationFrame", "Date"],
      ],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use `seeded`, so that runs repeat." },
      ],
    },
  },
);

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
  // What only makes data for the graphics card (meshes, instances, colours) is no drawing yet.
  regex:
    "(/render/(?!(curved/(mesh-data|instances|textured-mesh)|colour)$)|/(view|diagram|drawer)$|/people/people$|/scenery/(scenery|materials)$|/ground/meadow$|/shell/(gpu|compositor|panes|app|hud)$)",
  allowTypeImports: true,
  message: "A simulation knows nothing about drawing; only types may come from there.",
};
const noRenderer = {
  regex: "/render/",
  message: "Mathematics and physics come before drawing: src/render may use them, not the reverse.",
};
const imports = (...patterns) => ({
  "@typescript-eslint/no-restricted-imports": ["error", { patterns }],
});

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
    ignores: ["src/main.ts", "src/cases/**"],
    rules: imports(noWorlds),
  },
  {
    files: [
      "src/{math,quotient,relativity,bh,pair,neutron,wormhole,warp,waves,godel,noise,thurston}/**/*.ts",
    ],
    // Shader sources are put together from the snippets of several folders.
    ignores: ["**/*.test.ts", "**/shaders.ts"],
    rules: imports(noWorlds, noRenderer),
  },
  {
    // The tours are no world. Like the starting views they know the worlds that they show.
    files: ["src/cases/*/**/*.ts"],
    ignores: ["src/cases/tours/**"],
    rules: imports(noOtherWorld),
  },
  {
    // Everything in a world but its view and its map: what happens there, and what is in the
    // picture, depends on nothing but the input. The test pattern has no parts.
    files: ["src/cases/*/**/*.ts"],
    ignores: [
      "**/*.test.ts",
      "src/cases/*/{view,diagram,*-case}.ts",
      "src/cases/s3-flight/export.ts",
      "src/cases/tours/**",
    ],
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

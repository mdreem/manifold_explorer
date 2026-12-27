// The black-hole shader in one piece, from its files: `#include "bh/x"` is src/bh/wgsl/x.wgsl.
import fs from "node:fs";

const SRC = new URL("../src/", import.meta.url);

/** The text of `file` (default: the shipped shader), with every include spliced in once. */
export function wholeShader(file = new URL("bh/wgsl/kerr.wgsl", SRC)) {
  const seen = new Set();
  const expand = (from) =>
    fs.readFileSync(from, "utf8").replace(/^#include "(\w+)\/([\w-]+)"$/gm, (_, folder, name) => {
      const path = `${folder}/wgsl/${name}.wgsl`;
      if (seen.has(path)) return "";
      seen.add(path);
      return expand(new URL(path, SRC));
    });
  return expand(file);
}

/**
 * The shipped shader without its short cuts: the general tracer for every ray, followed out to
 * r = 3000 M. Each swap must apply: if one no longer matches (the shader was reworded), the reference
 * would silently compare the fast paths with themselves. shader.test.mjs watches over that.
 */
export function referenceShader() {
  return [
    ["let esc = P.steps.z;", "let esc = 3000.0;"],
    // Not the plane of the ray (Binet) ...
    ["if (!bound && SCHWARZSCHILD && (P.body.y", "if (false && (P.body.y"],
    // ... nor the constants of motion (Mino time).
    ["if (!SCHWARZSCHILD && surface == 0.0", "if (false && surface == 0.0"],
  ].reduce((src, [from, to]) => {
    if (src.split(from).length !== 2) throw new Error(`"${from}" is not once in the shader`);
    return src.replace(from, to);
  }, wholeShader());
}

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

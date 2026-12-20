// Scores a shader variant: GPU time over a set of views, and image error against a
// high-accuracy reference of the shipped shader. Usage as a module (see hill.mjs) or
//   node bench/score.mjs <shader.wgsl|base> [knobs-json]
import { withBench, diff, savePng } from "./run.mjs";
import fs from "node:fs";
import { createHash } from "node:crypto";

export const W = 320,
  H = 172;
export const VIEWS = [
  { name: "default", knobs: {} },
  { name: "grid", knobs: { sky: "grid" } },
  { name: "spin", knobs: { spin: 0.9, sky: "grid" } },
  { name: "star", knobs: { body: "star" } },
  { name: "close", knobs: { spin: 0.9 }, forward: 18 },
  { name: "near", knobs: { sky: "grid" }, forward: 23 },
  { name: "far", knobs: { sky: "grid", discOut: 60 }, forward: -70 },
];
export const HELDOUT = [
  { name: "extreme", knobs: { spin: 0.998, sky: "grid" } },
  { name: "near-spin", knobs: { spin: 0.9 }, forward: 24 },
  { name: "small-star", knobs: { body: "star", starRadius: 2.3, sky: "grid" } },
  { name: "far2", knobs: { discOut: 40 }, forward: -40 },
  { name: "wide", knobs: { fov: 120, spin: 0.5 } },
  { name: "nodisc", knobs: { disc: false, sky: "grid", spin: 0.6 }, forward: 10 },
];
if (process.env.HELDOUT === "1") VIEWS.splice(0, VIEWS.length, ...HELDOUT);
// The reference: the shipped shader with tiny steps (knobs below), followed out to r = 3000 M
// instead of the usual escape radius. Cached per shader text.
// Each swap must apply: if one no longer matches (the shader was reworded), the reference
// would silently compare the fast paths with themselves.
const swap = (src, from, to) => {
  if (!src.includes(from)) throw new Error(`reference: "${from}" not in kerr.wgsl`);
  return src.replace(from, to);
};
let REF_SHADER = fs.readFileSync(new URL("../src/bh/wgsl/kerr.wgsl", import.meta.url), "utf8");
REF_SHADER = swap(REF_SHADER, "let esc = P.steps.z;", "let esc = 3000.0;");
// The reference traces a = 0 with the general 3D integrator too, not the Binet fast path,
REF_SHADER = swap(REF_SHADER, "if (SCHWARZSCHILD && (P.body.y", "if (false && (P.body.y");
// ... and Kerr too, not the Carter-constant (Mino time) path.
REF_SHADER = swap(
  REF_SHADER,
  "if (!SCHWARZSCHILD && surface == 0.0",
  "if (false && surface == 0.0",
);
const REF_DIR = `/tmp/bh-ref-${createHash("sha1").update(REF_SHADER).digest("hex").slice(0, 8)}${process.env.HELDOUT === "1" ? "-heldout" : ""}`;

export async function reference(run) {
  fs.mkdirSync(REF_DIR, { recursive: true });
  const out = {};
  for (const v of VIEWS) {
    const f = `${REF_DIR}/${v.name}.bin`;
    if (!fs.existsSync(f)) {
      const r = await run({
        width: W,
        height: H,
        frames: 1,
        forward: v.forward,
        shader: REF_SHADER,
        knobs: { ...v.knobs, steps: 8000, stepScale: 0.004 },
      });
      fs.writeFileSync(f, r.pixels);
      savePng(`${REF_DIR}/${v.name}.png`, W, H, r.pixels);
    }
    out[v.name] = fs.readFileSync(f);
  }
  return out;
}

const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

export async function score(run, refs, { shader, knobs = {}, frames = 4, save } = {}) {
  const res = { views: {}, ms: 0 };
  for (const v of VIEWS) {
    const k = { ...v.knobs, ...knobs };
    const r = await run({ width: W, height: H, frames, forward: v.forward, shader, knobs: k });
    const t = median((r.gpu.length ? r.gpu : r.wall).slice(1));
    const d = diff(r.pixels, refs[v.name]);
    res.views[v.name] = { ms: +t.toFixed(1), mae: +d.mae.toFixed(3), bad: +d.bad.toFixed(4) };
    res.ms += t;
    if (save) savePng(`${save}-${v.name}.png`, W, H, r.pixels);
  }
  res.ms = +res.ms.toFixed(1);
  return res;
}

if (process.argv[1].endsWith("score.mjs")) {
  const arg = process.argv[2] ?? "base";
  await withBench(async (run) => {
    const refs = await reference(run);
    const shader = arg === "base" ? undefined : fs.readFileSync(arg, "utf8");
    const r = await score(run, refs, {
      shader,
      knobs: JSON.parse(process.argv[3] ?? "{}"),
      save: process.argv[4],
    });
    console.log(JSON.stringify(r));
  });
}

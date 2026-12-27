// Scores a shader variant: GPU time over a set of views, and image error against a
// high-accuracy reference of the shipped shader. Usage as a module (see hill.mjs) or
//   node bench/score.mjs <shader.wgsl|base> [knobs-json]
import { withBench, diff, savePng } from "./run.mjs";
import { referenceShader, wholeShader } from "./shader.mjs";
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
  { name: "jets", knobs: { spin: 0.9, disc: true, discKind: "thick", jets: true } },
  // Inside the horizon, in free fall: only the general tracer reaches there.
  {
    name: "inside",
    knobs: { spin: 0.9, motion: "fall", sky: "grid" },
    pose: "192.325_-1.53036_-0.334424_0.174087_-0.966077_0.54613_0.159157_-0.10041_0_-1_0_0.139173_0_0.990268_-0.990268_0_0.139173_0",
  },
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
const REF_SHADER = referenceShader();
// Inside the horizon some rays need more than 8000 such steps.
const REF_KNOBS = { steps: 30000, stepScale: 0.004 };
const REF_DIR = `/tmp/bh-ref-${createHash("sha1")
  .update(REF_SHADER + JSON.stringify([REF_KNOBS, VIEWS]))
  .digest("hex")
  .slice(0, 8)}${process.env.HELDOUT === "1" ? "-heldout" : ""}`;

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
        pose: v.pose,
        shader: REF_SHADER,
        knobs: { ...v.knobs, ...REF_KNOBS },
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
    const { forward, pose } = v;
    const r = await run({ width: W, height: H, frames, forward, pose, shader, knobs: k });
    const all = r.gpu.length ? r.gpu : r.wall;
    // The first frame warms up; with only one there is nothing else to go by.
    const t = median(all.length > 1 ? all.slice(1) : all);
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
    const shader = arg === "base" ? undefined : wholeShader(arg);
    const r = await score(run, refs, {
      shader,
      knobs: JSON.parse(process.argv[3] ?? "{}"),
      save: process.argv[4],
    });
    console.log(JSON.stringify(r));
  });
}

// Hill climbing over the shader's tunable `const NAME: f32` values (SPACE) and the step-size knob.
// node bench/hill.mjs src/bh/wgsl/kerr.wgsl <out.json> [iterations]
import { withBench } from "./run.mjs";
import { reference, score } from "./score.mjs";
import { wholeShader } from "./shader.mjs";
import fs from "node:fs";

const [file, outFile, itersArg] = process.argv.slice(2);
if (!file || !outFile) {
  console.error("usage: node bench/hill.mjs <shader.wgsl> <log.json> [iterations]");
  process.exit(1);
}
const src = wholeShader(file);
const iters = +(itersArg ?? 30);

// Parameter space: name -> sorted list of allowed values (moves go to neighbours).
const SPACE = process.env.SPACE
  ? JSON.parse(process.env.SPACE)
  : {
      stepScale: [0.04, 0.05, 0.06, 0.07, 0.08, 0.09, 0.1, 0.12, 0.14, 0.17, 0.2, 0.24],
      NEAR_LO: [0.1, 0.15, 0.2, 0.3, 0.4, 0.6],
      NEAR_K: [0.3, 0.5, 0.7, 1.0, 1.5],
      GROW: [0, 0.25, 0.5, 0.75, 1.0, 1.25],
      GROW_CAP: [1, 1.5, 2, 3, 5, 1000],
      // The two fast tracers: one plane per ray without spin, constants of motion with it. The
      // constants above only matter to the general tracer, close to the horizon and inside it.
      BINET_H: [0.15, 0.2, 0.25, 0.3, 0.35, 0.4],
      BINET_U: [0.25, 0.35, 0.5, 0.7],
      MINO_HA: [0.15, 0.2, 0.25, 0.3, 0.35, 0.4],
      MINO_HR: [0.25, 0.35, 0.5, 0.7],
    };
// The shipped settings: the quality budget is measured from them.
const SHIPPED = process.env.BASE
  ? JSON.parse(process.env.BASE)
  : {
      stepScale: 0.14,
      NEAR_LO: 0.2,
      NEAR_K: 0.7,
      GROW: 1.25,
      GROW_CAP: 3,
      BINET_H: 0.3,
      BINET_U: 0.5,
      MINO_HA: 0.3,
      MINO_HR: 0.5,
    };
const START = JSON.parse(process.env.START ?? "null") ?? SHIPPED;

function shaderFor(cfg) {
  let s = src;
  for (const [k, v] of Object.entries(cfg)) {
    if (k === "stepScale") continue;
    const re = new RegExp(`const ${k}: f32 = [^;]+;`);
    if (!re.test(s)) throw new Error(`no ${k}`);
    s = s.replace(re, `const ${k}: f32 = ${Number(v).toFixed(4)};`);
  }
  return s;
}

const log = [];
await withBench(async (run) => {
  const refs = await reference(run);
  const evalCfg = async (cfg) => {
    const r = await score(run, refs, {
      shader: shaderFor(cfg),
      knobs: { stepScale: cfg.stepScale },
      frames: 4,
    });
    log.push({ cfg, ...r });
    fs.writeFileSync(outFile, JSON.stringify(log, null, 1));
    return r;
  };
  // The quality budget comes from the shipped settings, wherever the climb starts.
  const base = await evalCfg(SHIPPED);
  // Quality budget per view, against the reference: the shipped error plus a margin well under
  // what the eye sees (mean error up 0.4 of 255, at most 0.3% more pixels off by > 24).
  const budget = Object.fromEntries(
    Object.entries(base.views).map(([k, v]) => [
      k,
      { mae: Math.max(1.5 * v.mae, v.mae + 0.4), bad: v.bad + 0.003 },
    ]),
  );
  const ok = (r) =>
    Object.entries(r.views).every(([k, v]) => v.mae <= budget[k].mae && v.bad <= budget[k].bad);
  let cur = { ...START },
    curR = START === SHIPPED ? base : await evalCfg(START);
  console.log("start", curR.ms, JSON.stringify(curR.views));
  const tried = new Set([JSON.stringify(cur)]);
  for (let it = 0; it < iters; it++) {
    // Neighbours of the current point, in random order; take the first that improves.
    const moves = [];
    for (const [k, vals] of Object.entries(SPACE)) {
      const i = vals.indexOf(cur[k]);
      for (const j of [i - 1, i + 1])
        if (j >= 0 && j < vals.length) moves.push({ ...cur, [k]: vals[j] });
    }
    moves.sort(() => Math.random() - 0.5);
    let moved = false;
    for (const m of moves) {
      const key = JSON.stringify(m);
      if (tried.has(key)) continue;
      tried.add(key);
      const r = await evalCfg(m);
      const good = ok(r);
      console.log(
        it,
        good ? "ok " : "BAD",
        r.ms,
        (100 * (1 - r.ms / curR.ms)).toFixed(1) + "%",
        key,
        good ? "" : JSON.stringify(r.views),
      );
      if (good && r.ms < curR.ms * 0.97) {
        cur = m;
        curR = r;
        moved = true;
        console.log("  -> accept", curR.ms);
        break;
      }
    }
    if (!moved) {
      console.log("local optimum");
      break;
    }
  }
  console.log("best", curR.ms, JSON.stringify(cur), JSON.stringify(curR.views));
});

import { withBench, savePng } from "./run.mjs";
await withBench(async (run) => {
  const t0 = Date.now();
  const r = await run({ width: 256, height: 138, frames: 3 });
  console.log("ms", r.wall, r.gpu, Date.now() - t0);
  savePng("/tmp/bh_smoke.png", 256, 138, r.pixels);
});

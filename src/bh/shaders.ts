import { lightSnippets } from "../render/light";
import { resolveIncludes } from "../shell/wgsl/include";
import disc from "./wgsl/disc.wgsl?raw";
import ends from "./wgsl/ends.wgsl?raw";
import flow from "./wgsl/flow.wgsl?raw";
import jets from "./wgsl/jets.wgsl?raw";
import kerr from "./wgsl/kerr.wgsl?raw";
import knots from "./wgsl/knots.wgsl?raw";
import minoGlow from "./wgsl/mino-glow.wgsl?raw";
import mino from "./wgsl/mino.wgsl?raw";
import schwarzschild from "./wgsl/schwarzschild.wgsl?raw";
import space from "./wgsl/space.wgsl?raw";
import straight from "./wgsl/straight.wgsl?raw";
import streaks from "./wgsl/streaks.wgsl?raw";
import time from "./wgsl/time.wgsl?raw";

/** The full-screen Kerr–Schild ray tracer, in one piece. */
export const kerrShader = resolveIncludes(kerr, {
  ...lightSnippets,
  "bh/disc": disc,
  "bh/ends": ends,
  "bh/flow": flow,
  "bh/jets": jets,
  "bh/knots": knots,
  "bh/mino": mino,
  "bh/mino-glow": minoGlow,
  "bh/schwarzschild": schwarzschild,
  "bh/space": space,
  "bh/straight": straight,
  "bh/streaks": streaks,
  "bh/time": time,
});

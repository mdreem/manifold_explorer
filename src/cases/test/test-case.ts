import { type About, type ControlSet, FLY } from "../../shell/controls";
import type { Case, KnobDef, KnobValues, RenderTarget, CaseContext } from "../../shell/case";
import type { InputFrame } from "../../shell/input";

/** The M0 smoke test: clears the screen to a colour driven by knobs and input. */
export class TestCase implements Case {
  readonly knobs: readonly KnobDef[] = [
    { kind: "color", key: "colour", label: "Colour", default: "#203050" },
    { kind: "boolean", key: "pulse", label: "Pulse", default: true },
    { kind: "number", key: "speed", label: "Pulse speed", min: 0, max: 5, step: 0.1, default: 1 },
  ];
  readonly about: About = {
    title: "Test pattern",
    summary:
      "A developer check: the knobs change the background colour, and W/S shift its brightness.",
    tryThis: ["Change the colour."],
  };

  controls(): ControlSet {
    return FLY;
  }
  private t = 0;
  private bias = 0;
  private rgb: [number, number, number] = [0, 0, 0];

  private settings?: CaseContext["settings"];

  init(ctx: CaseContext): void {
    this.settings = ctx.settings;
  }

  update(dt: number, input: InputFrame, knobs: KnobValues): void {
    this.t += dt * (knobs.speed as number);
    this.bias = Math.max(-0.5, Math.min(0.5, this.bias + input.move[2] * dt * 0.5));
    const hex = knobs.colour as string;
    const pulse =
      knobs.pulse && !this.settings?.reduceMotion
        ? 0.75 + 0.25 * Math.sin(this.t * 2 * Math.PI)
        : 1;
    this.rgb = [1, 3, 5].map((i) =>
      Math.max(0, Math.min(1, (parseInt(hex.slice(i, i + 2), 16) / 255) * pulse + this.bias)),
    ) as [number, number, number];
  }

  render(encoder: GPUCommandEncoder, target: RenderTarget): void {
    const [r, g, b] = this.rgb;
    encoder
      .beginRenderPass({
        colorAttachments: [
          {
            view: target.colorView,
            resolveTarget: target.resolveView,
            clearValue: { r, g, b, a: 1 },
            loadOp: "clear",
            storeOp: "discard",
          },
        ],
        timestampWrites: target.timestampWrites,
      })
      .end();
  }

  dispose(): void {}
}

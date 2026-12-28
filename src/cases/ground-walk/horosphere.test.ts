import { describe, expect, it } from "vitest";
import { mdot } from "../../math/h3";
import { column } from "../../math/mat4";
import { seeded } from "../../math/random";
import { HOROSPHERE } from "./horosphere";

describe.each(["inside", "outside"] as const)("the horosphere from %s", (side) => {
  it("has the sun straight overhead everywhere, equally bright", () => {
    const { surface, lamp } = HOROSPHERE.setup({ ...HOROSPHERE.defaults, side });
    const rnd = seeded(5);
    for (let i = 0; i < 20; i++) {
      const frame = surface.place(rnd);
      const [up, p, sun] = [column(frame, 1), column(frame, 3), lamp!.position];
      // As in lamp_light(): ⟨n, l⟩ / |⟨p, l⟩| is the cosine, and 1/⟨p, l⟩² the brightness.
      const reach = mdot(p, sun);
      expect(mdot(up, sun) / Math.abs(reach)).toBeCloseTo(1, 8);
      expect(1 / reach ** 2).toBeCloseTo(1, 8);
    }
  });
});

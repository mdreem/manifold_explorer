import type { Case } from "../../shell/case";
import type { About } from "../../shell/controls";
import { HIPPARCOS } from "../../shell/credits";
import { splitWorld } from "../../shell/split-world";
import { BH_KNOBS } from "./knobs";
import { BhSim } from "./sim";
import { BhView } from "./view";

const about: About = {
  title: "Black hole / compact star",
  summary:
    "A ship near a Schwarzschild or spinning Kerr black hole, or a compact star, with a thin disc or a thick, see-through one. Every pixel follows a light ray bent by gravity, so you see the far side of the disc lifted over the hole, gas that falls in and dims until it is black, and the side of the disc moving towards you brighter and bluer.",
  credits: [HIPPARCOS],
  tryThis: [
    "The stars are real ones. You start looking towards Orion: switch the disc off to see him bent round the hole, twice.",
    "Set Ship to free fall and press Circular orbit here.",
    "Turn up Spin a and watch the shadow flatten on one side.",
    "With some spin, switch on Jets. Then turn the spin down: the jets fade, because the spin drives them.",
    "Watch the bright knots in the jets. In the jet that comes at you they seem faster than light, in the other one slow: that is the travel time of their light.",
    "Set Kind of disc to thick: hot gas that you can see through, which is what strong jets come with. Without a disc you see the hole's shadow against the stars.",
    "With the thick disc, turn up Feeding: the gas turns opaque from the inside out and hides the hole. The line at the bottom says how bright it really is.",
    "Switch the centre to a compact star: light still bends, but there is no horizon.",
    "Under Effects, switch Light bending off and on: this is how much of the picture gravity makes.",
    "Switch Limb darkening off and on: light bending makes you see the disc's near parts at another angle than its far parts, so it dims them differently.",
    "Watch the streaks in the disc: turbulence makes hot clumps, and the disc turns faster further in, so it pulls them long. Speed of time makes them go round faster. Under Effects you can switch them off.",
    "Open the map (M) to see your orbit from above.",
    "Fly at the hole until hovering gives out, then fall through the horizon and look down: a black disc ringed with blue light; above you the sky dims to red.",
    "Under Observer boost, dive towards the centre at 0.9 c: the shadow shrinks to a quarter of its size and the sky ahead turns blue. At −0.9 c it swells and everything reddens and fades.",
  ],
};

/**
 * A ship near a Schwarzschild or Kerr black hole, or a compact star. Every pixel traces its null
 * geodesic back through Kerr–Schild coordinates on the GPU (src/bh/wgsl/kerr.wgsl); the ship's
 * worldline is integrated on the CPU in f64 with the same equations.
 */
export const blackHoleCase = (): Case =>
  splitWorld({
    knobs: BH_KNOBS,
    about,
    sim: new BhSim(),
    view: new BhView(),
    mapOnStart: true,
  });

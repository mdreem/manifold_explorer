import type { About } from "../../shell/controls";
import { EZ_TREE, ROCKETBOX } from "../../shell/credits";
import type { Case } from "../../shell/case";
import { splitWorld } from "../../shell/split-world";
import { CITY_KNOBS } from "./knobs";
import { CitySim } from "./sim";
import { CityView } from "./view";

const about: About = {
  title: "Relativistic city",
  summary:
    "An ordinary city in which light is slow enough to race. Turn up β to see the street as someone flashing past you would: everything crowds towards where they are heading, colours shift and the light ahead becomes a glare. Every point is drawn where it was when its light set out, so fast cars look turned, not just shorter.",
  tryThis: [
    "Drag β slowly from 0 to 0.9: the houses beside you, then those behind you, move into the picture.",
    "Look at a red traffic light and raise β to about 0.2: it turns green.",
    "At β = 0.3 the trees ahead glow: you see them by their infrared, which leaves reflect strongly.",
    "At β = 0.9 look ahead: the coloured rings are gaps in sunlight's infrared, where water vapour in the air has swallowed it, shifted into view.",
    "At β = 0.97 you see the city's own heat: at 22 °C everything glows in far infrared, and ahead that is now visible light.",
    "Set β to 0 and the cars to 0.8 c, and watch one pass: you see its back while it is still beside you, and its two ends in different colours.",
    "Set light to 10 m/s and look at the people: the foot that swings forward moves at up to 0.7 c, so those who come towards you have bluer legs than heads, and those who leave have darker ones.",
    "Watch the shadow of a fast car: for the car the sun stands further ahead, and its shadow is that of a shorter car in older light.",
    "Set “Twins' trip” to “You travel” and open the map (M): you leave your twin, come back, and are younger. Then watch the same trip as the one who stays.",
    "Press W and look at the end of the street: when you speed up, it first seems to move away.",
    "Under Effects, switch the parts of relativity off one by one. With fast cars and no light delay you see their contraction alone; at β = 0.9 without aberration, the street keeps its shape and only its colours change.",
    "Turn off the brightness change to see the colours behind you, which would be too faint.",
  ],
  credits: [ROCKETBOX, EZ_TREE],
};

/**
 * A city in flat spacetime, seen by a fast observer. The picture is what a camera would take:
 * every point is seen where it was when its light set out, in the direction in which that light
 * arrives at a moving camera (aberration), with its colour and brightness shifted.
 */
export const cityCase = (): Case =>
  splitWorld({ knobs: CITY_KNOBS, about, sim: new CitySim(), view: new CityView() });

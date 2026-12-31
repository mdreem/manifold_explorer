import { lorentzFactor, speedText } from "../math/boost";
import { dopplerSeen, gammaOf } from "../relativity/observer";
import type { V3 } from "../relativity/worldline";
import type { KnobValues, SpeedReadout } from "../shell/case";
import { boostVelocity } from "./observer-boost";

/**
 * What the speed box says, in the two kinds of world there are:
 *
 * - `travelReadout`: moving only changes where you are and has no light-speed effects. Your
 *   speed is the headline; a view boost stands beside it and is never added to it.
 * - `lightSpeedReadout`: your motion is real motion through spacetime. It adds to the view
 *   boost by the relativistic sum, and that sum, which the picture shows, is the headline.
 */

type Row = SpeedReadout["rows"][number];

const AHEAD: V3 = [0, 0, -1];
const back = ([x, y, z]: V3): V3 => [-x, -y, -z];

const boostRow = (beta: number): Row => ["View boost", `${beta.toFixed(2).replace("-", "−")} c`];
const gammaRow = (gamma: number): Row => ["Time dilation γ", gamma.toFixed(gamma < 100 ? 2 : 0)];

/** Frequency of light from the middle of the picture, compared with what someone at rest sees. */
export function lightRow(view: V3, aberration = true): Row {
  // Without aberration, what is straight ahead in the picture is so for someone at rest too.
  const doppler = aberration ? dopplerSeen(view, AHEAD) : 1 / dopplerSeen(back(view), AHEAD);
  const times = doppler.toFixed(2);
  const change = times === "1.00" ? "" : doppler > 1 ? " (bluer)" : " (redder)";
  return ["Light where you look", `×${times}${change}`];
}

/** `view`: velocity of the boosted observer in camera axes (units of c), if not the usual one. */
export function travelReadout(
  speed: number,
  k: KnobValues,
  { unit = "m/s", view = boostVelocity(k) }: { unit?: string; view?: V3 } = {},
): SpeedReadout {
  const beta = (k.beta as number) ?? 0;
  const rows = beta ? [boostRow(beta), gammaRow(lorentzFactor(beta))] : [];
  if (beta && k.doppler !== false) rows.push(lightRow(view));
  return { title: "You move at", value: `${speed.toFixed(1)} ${unit}`, rows };
}

export function lightSpeedReadout(s: {
  /** γ of the observer whose view is drawn: your own motion and the boost together. */
  gamma: number;
  /** Your own motion alone, in words or numbers. */
  own: string;
  /** The view boost β. */
  boost: number;
  /** Rows of this world only. */
  more?: readonly Row[];
}): SpeedReadout {
  return {
    title: s.boost ? "The view moves at" : "You move at",
    value: speedText(s.gamma),
    rows: [
      ...(s.boost ? ([["You", s.own], boostRow(s.boost)] as const) : []),
      gammaRow(s.gamma),
      ...(s.more ?? []),
    ],
  };
}

/** Speed in a city where light goes at `c` metres per second. */
export function cityReadout(
  own: V3,
  view: V3,
  boost: number,
  c: number,
  { doppler, aberration }: { readonly doppler: boolean; readonly aberration: boolean },
) {
  const metres = Math.hypot(...own) * c;
  const still = metres < 0.05;
  const inMetres = `${metres.toFixed(1)} m/s`;
  return lightSpeedReadout({
    gamma: gammaOf(view),
    own: still ? "standing still" : `${speedText(gammaOf(own))} · ${inMetres}`,
    boost,
    more: [
      ...(boost ? [] : [["In metres", inMetres] as const]),
      ...(doppler ? [lightRow(view, aberration)] : []),
    ],
  });
}

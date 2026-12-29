import { type Case, isPosable } from "./case";
import type { Running } from "./case-host";
import { encodePose, hashFor } from "./url-state";

/** What is on screen, as far as a link describes it. */
export interface OnScreen {
  readonly first: Running;
  /** The second world of a comparison. */
  readonly second?: Running;
  readonly mapOn: boolean;
  /** Whether the first world opens with its map by itself; a link only names the other case. */
  readonly mapOnStart: boolean;
}

/** Where the viewer is in a world, as a link writes it; undefined if the world can not tell. */
export const poseOf = (c: Case): string | undefined =>
  isPosable(c) ? encodePose(c.poseVersion, c.getPose()) : undefined;

/**
 * The link to what is on screen, from the `#` on. With `poses` it also says where the viewer is in
 * each world; a string is written as the first world's pose as it stands.
 */
export function linkTo(s: OnScreen, poses: boolean | string = false): string {
  const { first, second } = s;
  const vs =
    second &&
    hashFor({
      caseId: second.entry.id,
      defs: second.instance.knobs,
      values: second.values,
      mapOn: false,
      mapOnStart: false,
      pose: poses !== false ? poseOf(second.instance) : undefined,
    }).slice(1);
  return hashFor({
    caseId: first.entry.id,
    defs: first.instance.knobs,
    values: first.values,
    mapOn: s.mapOn,
    mapOnStart: s.mapOnStart,
    pose: typeof poses === "string" ? poses : poses ? poseOf(first.instance) : undefined,
    vs,
  });
}

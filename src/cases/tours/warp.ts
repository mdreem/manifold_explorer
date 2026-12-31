import type { Tour } from "../../shell/case";
import * as places from "../places";

export const pastLightSpeed: Tour = {
  id: "past-light-speed",
  thumb: "tour-past-light-speed",
  title: "Past light speed",
  blurb: "Ride a warp bubble through light speed, look back, then watch one pass and one arrive.",
  caseId: "warp",
  params: { warp: "0", map: "1" },
  steps: [
    {
      caption:
        "A ship in a warp bubble, still at rest. The grid and the beacons mark the space outside.",
      more: {
        concept: "Alcubierre metric",
        text: "The physicist Miguel Alcubierre wrote down a spacetime in which a patch of space is carried along. Usually one asks which space a given matter makes. He asked the other way round: which matter would this space need? The answer is negative energy.",
        doc: "warp-drive.md#how-it-works",
      },
    },
    {
      caption:
        "Now the bubble carries its patch of space along, faster and faster. The ship stands still in it. Light from ahead turns bluer.",
      more: {
        concept: "River model",
        text: "Think of space as a river and of light as a swimmer who always swims equally fast. The river carries the swimmer along. Nobody in the bubble overtakes the light next to them. But the river itself may flow as fast as it likes.",
        doc: "concepts.md#gravity",
      },
      knobs: { warp: 0.9 },
      tween: 6,
      seconds: 7,
    },
    {
      caption: "We turn round. Light from behind can hardly catch up with us: it is red and faint.",
      seconds: 4,
      look: [Math.PI / 4, 0, 0],
    },
    {
      caption:
        "Past light speed the middle goes black. Light from the stars straight behind never gets here any more, and what other stars send there is too red and faint to see. Nothing was felt on board.",
      more: {
        concept: "Horizon",
        text: "Light from behind swims after us, but the river is faster. It never gets here. That is a horizon, as with a black hole, though there is no mass. At 2 c, no star within 60° of straight behind can be seen.",
        doc: "warp-drive.md#how-it-works",
      },
      knobs: { warp: 2 },
      tween: 6,
      seconds: 8,
    },
    {
      caption:
        "From beside, keeping pace with it. The ship stands still while beacons and grid race by. No single person could see this: it is a film from a row of cameras.",
      knobs: { seat: "alongside" },
      tween: 0,
      seconds: 9,
      more: {
        concept: "Energy conditions",
        text: "All matter that we know has positive energy, whoever measures it. Any bubble faster than light breaks this rule. Nobody knows, either, how to start one or how to steer it from inside: past light speed the crew can no longer reach the front wall.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption:
        "The same bubble from beside the track. You can not see it coming: it is faster than its own light. It has passed before its picture gets here.",
      more: {
        concept: "Sonic boom",
        text: "You do not hear a supersonic plane coming either. First it passes, then you hear it, and at first from two directions at once: from where it is going and from where it came. With this bubble you see just that.",
        doc: "warp-drive.md#things-to-look-for",
      },
      knobs: { seat: "outside" },
      tween: 0,
      seconds: 10,
    },
    {
      caption:
        "To the right is the bubble as it flies on. To the left, light from before it passed is still coming in, the oldest last. So a second, dark image of it goes back.",
      seconds: 5,
    },
    {
      caption:
        "The same from above, slowed down and with the wall painted. The bubble comes into sight and splits: one image flies on with the ship, the other goes back.",
      at: places.WARP_TWICE,
      knobs: { wall: true, timeScale: 0.7, fov: 100 },
      seconds: 14,
      more: {
        concept: "Seeing the past backwards",
        text: "Its light is slower than the bubble. What it sent out last, close by, gets here first. What it sent out long ago, far away, gets here last. So you see its way here in reverse, while you also see it fly on.",
        doc: "warp-drive.md#things-to-look-for",
      },
    },
    {
      caption:
        "Last, a ship that arrives. Another one waits for it. Watch the map: it comes and stops there, while you see nothing.",
      knobs: {
        ...{ seat: "ahead", away: 5.5, fov: 55, wall: false },
        ...{ beaming: true, timeScale: 0.7 },
      },
      tween: 0,
      seconds: 11,
    },
    {
      caption: "A blue flash, and there it is. Behind it, the bubble goes back.",
      seconds: 10,
    },
    {
      caption:
        "Time stands still. The ship stopped long ago, but its light has only just got here. The dark bubble is the last part of its trip in reverse.",
      knobs: { timeScale: 0 },
      tween: 0,
      seconds: 5,
      more: {
        concept: "Trapped light",
        text: "While the bubble is faster than light, light that goes forward can not get out of its front wall. It piles up there and gets ever bluer. When the bubble falls below light speed, all of it comes out at once. That is the flash. For whoever waits there it would be deadly.",
        doc: "warp-drive.md#things-to-look-for",
      },
    },
    {
      caption:
        "Press “Arrive again” to see it once more, or choose a bubble slower than light: then there is no flash and nothing goes back.",
      knobs: { timeScale: 0.7 },
      tween: 0,
    },
  ],
};

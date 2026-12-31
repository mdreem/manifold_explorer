import type { Tour } from "../../shell/case";

export const flatButCurved: Tour = {
  id: "flat-but-curved",
  thumb: "tour-flat-but-curved",
  title: "Flat, and yet curved",
  blurb:
    "A ground that is flat like paper and still a bowl from one side, a planet from the other.",
  caseId: "horosphere",

  steps: [
    {
      caption:
        "A meadow in hyperbolic space. The ground rises all round you like a bowl. We walk on, but we never get up its wall.",
      seconds: 8,
      look: [0.2, 0, 0],
      more: {
        concept: "Hyperbolic space",
        text: "H³ is the opposite of S³. Straight lines that start side by side move apart, faster and faster, so there is far more room than in flat space. The volume around a point grows like e^(2d), with the distance d in curvature radii.",
        doc: "curved-spaces.md",
      },
    },
    {
      caption:
        "The bottom of the bowl is always where you are. Every place on this ground is like every other.",
      seconds: 7,
      move: [0, 0, 0.5],
      look: [0.2, 0, 0],
      more: {
        concept: "Horosphere",
        text: "Take a sphere through your feet and move its centre further and further away. In flat space it turns into a plane. In H³ it stays curved, even when the centre is infinitely far away. That limit is a horosphere. The centre is a point at infinity, straight above you.",
        doc: "curved-spaces.md#flat-ground-in-hyperbolic-space",
      },
    },
    {
      caption:
        "Measure on the ground, and it is as flat as a sheet of paper: a triangle drawn on it has 180°. Only the space around it is curved.",
      seconds: 7,
      look: [0.2, 0.03, 0],
      more: {
        concept: "Intrinsic and extrinsic curvature",
        text: "Two different questions. Intrinsic: what do rulers find within the surface? Extrinsic: how does it bend in the space around it? A rolled-up sheet of paper is flat in the first sense and bent in the second. So is this ground.",
        doc: "curved-spaces.md#flat-ground-in-hyperbolic-space",
      },
    },
    {
      caption:
        "From 16 m up. The straight way between two places on the ground is through the air: the longer the trip, the more you save.",
      at: "p1_2_0_15.5924_-0.001199_1_0_0_0_0.921105_-0.389313_0_0.389313_0.921105_0.35",
      seconds: 9,
      look: [0.12, 0, 0],
      more: {
        concept: "Exponential shortcut",
        text: "If two places are the distance L apart on the ground, the way through the air is only 2R arsinh(L/2R). For L = 1 km and R = 10 m that is 92 m. Hyperbolic space is so roomy that a network with many branches fits into it without crowding. Some maps of the internet are drawn in it for that reason.",
      },
    },
    {
      caption:
        "Now stand on the other side of the same surface. It falls away like a tiny planet. But it is still flat, and it never closes.",
      knobs: { side: "outside", R: 6 },
      tween: 0,
      seconds: 9,
      look: [0.3, 0, 0],
      more: {
        concept: "Parabolic isometry",
        text: "In flat space a motion is a turn, a shift, or both. H³ has one more kind: a turn about a point at infinity. It slides this ground along itself. Each step you take here is one.",
        doc: "concepts.md#space",
      },
    },
    {
      caption:
        "Walk on, or take off with F. The slider R sets how strongly space is curved: at 60 m the ground looks almost ordinary.",
    },
  ],
};

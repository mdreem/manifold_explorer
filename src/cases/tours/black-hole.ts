import type { Tour } from "../../shell/case";
import * as places from "../places";

export const roundABlackHole: Tour = {
  id: "black-hole",
  thumb: "tour-black-hole",
  title: "Round a black hole",
  blurb: "Take the picture of a black hole apart: the shadow, the lifted disc, colours and spin.",
  caseId: "black-hole",
  params: { spin: "0" },
  steps: [
    {
      caption:
        "Every pixel here follows a light ray bent by the hole. The black middle belongs to rays that fall in before they meet any gas.",
      more: {
        concept: "Shadow",
        text: "Seen against the sky alone, the dark disc has a radius of √27 M ≈ 5.2 M, though the horizon is at 2 M. Light aimed any closer falls in. Here glowing gas reaches down to the horizon and shines in front of part of the shadow, so what stays dark is smaller.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption:
        "How would it look if light went straight? A flat ring round a black ball, like Saturn. The ball hides the ring's far side.",
      knobs: { bending: false },
      seconds: 7,
    },
    {
      caption:
        "Now light bends again. The far side of the disc is lifted over the top and folded under the bottom: its light goes round the hole to reach you.",
      knobs: { bending: true },
      seconds: 9,
      more: {
        concept: "Gravitational lensing",
        text: "Light that passes the hole at the distance b is turned by about 4M/b, twice what Newton's gravity would do. Close to the hole it is far more. So you see the top of the disc's far side above the hole, and its underside below.",
        doc: "black-hole.md#the-light",
      },
    },
    {
      caption:
        "Level with the disc it is clearest. Without gravity you would see a thin line. The bright arch is the disc behind the hole.",
      at: places.DISC_EDGE_ON,
      knobs: { discOut: 16 },
      seconds: 9,
      more: {
        concept: "Light ring",
        text: "At 3 M light can go round the hole in a circle. Rays that come near this circle turn once or more before they leave, and each turn makes another image of the whole disc, thinner than the one before. All of them lie in the fine line right at the edge of the shadow.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption:
        "One side of the disc is brighter and bluer: it moves towards you, so its light is beamed and blue-shifted.",
      seconds: 7,
      more: {
        concept: "Doppler shift and beaming",
        text: "Gas on the inner orbits goes at about half the speed of light. Coming at you, its light gains energy and is gathered forward. Going away it loses both. Gravity takes some more from all of it on the way up. The famous picture of M87's hole has a brighter side for the same reason.",
        doc: "black-hole.md#the-disc",
      },
    },
    {
      caption: "To check, we take the shift away. Both sides are alike.",
      knobs: { shift: false },
      seconds: 6,
    },
    {
      caption:
        "Back to where we began, with the shift. Now the hole spins faster and faster. The inner edge of the disc moves in, and the shadow flattens on the side turning towards you.",
      at: "p1_0_-29.708_0_4.17519_-0.966092_-0.068335_0_0.00960386_0_-1_0_0.139173_0_0.990268_-0.990268_0_0.139173_0",
      knobs: { shift: true, discOut: 20 },
      seconds: 4,
    },
    {
      caption:
        "A spin of 0.94, close to the most that is possible. Space is dragged round with the hole. The gas close in is now so hot that it outshines the rest.",
      knobs: { spin: 0.94 },
      tween: 6,
      seconds: 10,
      more: {
        concept: "Frame dragging",
        text: "Near a spinning hole nothing can stand still, not even light that is sent backwards. That zone is called the ergosphere. The stable orbits reach further in as well: down to 2.0 M at this spin, instead of 6 M. So gas gets hotter and gives off far more of its energy before it falls in.",
        doc: "black-hole.md#the-spacetime",
      },
    },
    {
      caption:
        "Your turn. The folder “Effects” has a switch for each part of the physics, and “Circular orbit here” takes you round the hole.",
    },
  ],
};

export const intoABlackHole: Tour = {
  id: "into-a-black-hole",
  thumb: "tour-into-a-black-hole",
  title: "Into a black hole",
  blurb: "Hover just above the horizon, then switch the engine off and fall through.",
  caseId: "black-hole",
  params: { spin: "0" },
  steps: [
    {
      caption:
        "We hover 30 M from a black hole that does not spin. M is its mass as a length: 1.5 km for each sun. The horizon is at 2 M.",
      more: {
        concept: "Geometric units",
        text: "Gravity has no scale of its own. Double the mass and everything is twice as large and takes twice as long, but looks the same. So one length, GM/c², is enough. For a hole of ten suns 30 M are 440 km. For the one in the middle of our galaxy, with four million suns, they are a little more than the distance from the Earth to the Sun.",
        doc: "black-hole.md",
      },
    },
    {
      caption:
        "Closer: 8 M. To stay here takes an engine, and time already runs slower for us than for people far away, by 13 %.",
      at: "p1_0_-7.82518_0_1.66329_-0.866025_-0.282367_0_0.0600189_0_-1_0_0.207912_0_0.978148_-0.978148_0_0.207912_0",
      seconds: 8,
      more: {
        concept: "Gravitational time dilation",
        text: "A clock that hovers at r runs at √(1 − 2M/r) of the rate far away. At 8 M that is 0.87, at the horizon 0. On the Earth it is only a billionth less than 1, but satellite navigation would be wrong by kilometres per day without it.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption:
        "2.3 M, just above the horizon, looking straight away from the hole. The whole sky has shrunk to a round window, and the disc's light is squeezed round it.",
      at: places.PORTHOLE,
      knobs: { fov: 120, discOut: 25 },
      seconds: 10,
      more: {
        concept: "Escape cone",
        text: "From here only light that is sent within 55° of straight up gets away, a fifth of all directions. All the rest is bent back and falls in. Turned round, light from the sky can only reach us through the same cone. At the horizon the cone closes. That is what a horizon is.",
        doc: "black-hole.md#the-light",
      },
    },
    {
      caption:
        "Back at 8 M we switch the engine off. From now on we feel nothing at all: this is free fall.",
      at: "p1_0_-7.82518_0_1.66329_-0.866025_-0.282367_0_0.0600189_0_-1_0_0.207912_0_0.978148_-0.978148_0_0.207912_0",
      knobs: { motion: "fall", fov: 90, discOut: 20, timeScale: 2 },
      until: "horizon",
      seconds: 30,
      more: {
        concept: "Equivalence principle",
        text: "Whoever falls freely is weightless, and in a small cabin no experiment tells it from floating in empty space. Einstein called it the happiest thought of his life. Gravity only shows in the tides, the difference between head and feet. At the horizon of a very heavy hole they are too weak to notice.",
      },
    },
    {
      caption:
        "That was the horizon. There was nothing there. We turn round: light from outside still falls in after us.",
      seconds: 6,
      look: [Math.PI / 6, 0, 0],
      more: {
        concept: "Horizon",
        text: "It is no surface and no wall. It is the last place from which light could still get out. In here “further in” is no longer a direction but the future. You can no more avoid the middle than you can avoid tomorrow. We have slowed the clock down, as the rest takes only a moment.",
        doc: "black-hole.md#the-ship",
      },
    },
    {
      caption:
        "The way down ends at the singularity, whatever you do. So we are back at a safe distance, with the engine on.",
      at: "p1_0_-29.708_0_4.17519_-0.966092_-0.068335_0_0.00960386_0_-1_0_0.139173_0_0.990268_-0.990268_0_0.139173_0",
      knobs: { motion: "hover", fov: 70, timeScale: 6 },
      more: {
        concept: "Singularity",
        text: "Here curvature grows without limit and general relativity stops making sense. Most physicists take it as a sign that a better theory is needed there, one that joins gravity with quantum mechanics. What really happens nobody knows.",
        doc: "black-hole.md",
      },
    },
  ],
};

export const discsAndJets: Tour = {
  id: "discs-and-jets",
  thumb: "tour-discs-and-jets",
  title: "What feeds a black hole",
  blurb: "From a thin glowing disc to hot, thin gas and jets that shoot out along the axis.",
  caseId: "black-hole",
  params: { spin: "0", timeScale: "12" },
  steps: [
    {
      caption:
        "Gas can not fall straight in, because it goes round. It rubs against itself, gets hot, and works its way inwards. So the disc is hottest near its inner edge.",
      more: {
        concept: "Accretion disc",
        text: "Falling into a hole is the best way to turn mass into light. Without spin the disc gives off 6 % of the gas's mass as energy, with the fastest spin up to 42 %. The fusion in the Sun manages less than 1 %. That is why the brightest lasting things in the sky are black holes that are being fed.",
        doc: "black-hole.md#the-disc",
      },
    },
    {
      caption:
        "The streaks are hotter and cooler gas. Inner gas goes round faster than outer gas, and so each clump is drawn out.",
      seconds: 8,
      more: {
        concept: "Differential rotation",
        text: "Also the reason why the disc is turbulent at all. Magnetic field lines tie inner gas to outer gas like springs. The inner gas pulls ahead, the spring holds it back, and so it sinks further. That is the magnetorotational instability.",
        doc: "black-hole.md#the-disc",
      },
    },
    {
      caption:
        "A cooler disc glows red like embers, and dimly. The slider sets the temperature of the hottest part.",
      knobs: { discT: 3000 },
      tween: 4,
      seconds: 8,
      more: {
        concept: "Black body",
        text: "Something dense and hot glows in colours that depend on its temperature alone. Real discs are far hotter than the picture. Around a hole of ten suns they have millions of degrees and shine in X-rays. The larger the hole, the cooler its disc.",
        doc: "black-hole.md#the-disc",
      },
    },
    {
      caption:
        "Hot again, and the hole starts to spin. The inner edge follows the last stable orbit, from 6 M down to 2 M.",
      knobs: { discT: 9000, spin: 0.94 },
      tween: 6,
      seconds: 10,
      more: {
        concept: "ISCO",
        text: "The innermost stable circular orbit. Newton's gravity has none: there you can go round as close as you like. Here gravity wins below a certain distance, and the gas falls in without giving off much more. By measuring where discs end, astronomers find out how fast holes spin.",
        doc: "concepts.md#gravity",
      },
    },
    {
      caption:
        "A hole that gets little gas looks different: a thick, hot cloud that you can see through, and two jets along the axis of the spin.",
      at: places.JETS,
      knobs: { jets: true, discKind: "thick", flowGain: 0.8, jetGain: 0.2 },
      seconds: 11,
      more: {
        concept: "Blandford–Znajek process",
        text: "The gas has dragged magnetic field lines to the hole. The spinning hole winds them up, and they fling gas out along the axis at nearly the speed of light. The energy comes from the spin of the hole itself. Without spin there are no jets.",
        doc: "black-hole.md#the-jets",
      },
    },
    {
      caption:
        "The same from 3,000 M away, time running faster. The jet that comes towards us is brighter, and the bright knots in it seem to move faster and are longer.",
      at: places.JET_FAR,
      knobs: {
        jetReach: "100000",
        jetExposure: 6.7,
        jetKnotEvery: 600,
        jetKnotLength: 150,
        timeScale: 100,
        fov: 60,
      },
      seconds: 14,
      more: {
        concept: "Superluminal motion",
        text: "A knot that comes almost straight at us nearly keeps up with its own light. Pictures of it that set out years apart reach us months apart. So it seems to cross the sky faster than light. Astronomers do see this, up to tens of times the speed of light. Nothing really goes that fast.",
        doc: "black-hole.md#the-jets",
      },
    },
    {
      caption:
        "Your turn: “Feeding” in the panel sets how much gas the hole gets, and “Spin” how strong the jets are.",
    },
  ],
};

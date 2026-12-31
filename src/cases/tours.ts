import type { Tour } from "../shell/case";
import { twinParadox } from "./tours/twins";
import * as flights from "./wormhole/flights";

/**
 * Guided tours: each opens a world, then an autopilot flies or walks while captions explain
 * what is on screen. Any key, mouse move or touch hands the controls back.
 */
export const tours: readonly Tour[] = [
  {
    id: "round-s3",
    thumb: "tour-round-s3",
    title: "Round the 3-sphere",
    blurb: "Fly straight ahead and come back to where you started.",
    caseId: "s3-flight",
    params: { scene: "dust", R: "10", speed: "6", trail: "1" },
    steps: [
      {
        caption:
          "This is S³: a finite space with no edge. Every straight line in it is a circle of length 2πR, here 63 m.",
      },
      {
        caption:
          "We fly straight ahead, never turning, leaving a trail. The readout below counts the distance from the start.",
        until: "antipode",
        move: [0, 0, 1],
      },
      {
        caption:
          "Half way round: this is the antipode, as far from the start as S³ allows. Every direction now leads back.",
        until: "home",
        move: [0, 0, 1],
      },
      {
        caption:
          "Back where we started, without ever turning round. The trail ahead of you is the one we left behind.",
      },
    ],
  },
  {
    id: "antipodal-lamp",
    thumb: "tour-antipodal-lamp",
    title: "The antipodal lamp",
    blurb: "Light spreads out, then refocuses on the far side of S³.",
    caseId: "s3-flight",
    params: { scene: "lamp" },
    steps: [
      {
        caption:
          "A lamp sits at your antipode, πR away. Every direction you look in leads to it, so its light reaches you from all round the sky.",
        seconds: 6,
        look: [0.35, 0, 0],
      },
      {
        caption:
          "A lamp's light spreads over spheres of area 4πR² sin²d: they grow, then shrink again, so the light refocuses at the far point.",
        seconds: 6,
        move: [0, 0, 1],
        boost: true,
      },
      {
        caption:
          "Closer to the lamp the rocks get brighter, on both sides: its light also comes the long way round and hits them from behind. Fly on: the lamp passes, and you head home.",
        seconds: 6,
        move: [0, 0, 1],
        boost: true,
      },
    ],
  },
  {
    id: "bowl-flat-planet",
    thumb: "tour-bowl-flat-planet",
    title: "Bowl, flat, planet",
    blurb: "One ground in S³ that morphs from a bowl to a plane to a planet.",
    caseId: "s3-world",
    params: { rho: "0.3" },
    steps: [
      {
        caption:
          "People walk on the inside of a sphere of radius ρ in S³. With ρ small, the ground curves up all round you like a bowl.",
        seconds: 6,
        look: [0.25, 0, 0],
      },
      {
        caption:
          "At ρ = πR/2 the sphere is a great sphere: geodesics on it are geodesics of S³, so the ground looks flat to the horizon.",
        seconds: 6,
        knobs: { rho: 0.5 },
        look: [0.25, 0, 0],
      },
      {
        caption:
          "Past πR/2 the same wall is the outside of a planet around the antipode: now it curves away from you.",
        seconds: 6,
        knobs: { rho: 0.7 },
        look: [0.25, 0, 0],
      },
      {
        caption: "Drag the ρ slider yourself, or press F to take off and see the whole world.",
      },
    ],
  },
  {
    id: "every-figure-is-you",
    thumb: "tour-every-figure-is-you",
    title: "Every figure is you",
    blurb: "In a closed universe, light comes back to you through the glued walls.",
    caseId: "closed",
    params: { space: "three-torus" },
    steps: [
      {
        caption:
          "This universe is one cube whose opposite faces are glued. Light that leaves through a face comes back in through the other.",
      },
      {
        caption:
          "So the space looks like an endless lattice of cubes, and the figure in each one is you, seen from further and further away.",
        seconds: 6,
        look: [0.3, 0, 0],
      },
      {
        caption:
          "We fly into a wall: we will come back in through the opposite one. The readout counts the walls you cross.",
        until: "wall",
        move: [0, 0, 1],
      },
      {
        caption: "Now the half-turn space: every other copy is rotated, because the gluing twists.",
        knobs: { space: "half-turn" },
      },
    ],
  },
  {
    id: "through-the-wormhole",
    thumb: "tour-through-the-wormhole",
    title: "Through the wormhole",
    blurb: "Fly through a throat into another universe and look back.",
    caseId: "wormhole",
    params: { speed: "1.5" },
    steps: [
      {
        caption:
          "Ahead is a wormhole's throat. The disc you see through it is the other universe, with its warmer sky, lensed by the throat.",
      },
      {
        caption:
          "We fly straight in. On the map at the bottom left, the dot slides down the throat's funnel.",
        until: "through",
        move: [0, 0, 1],
      },
      {
        caption:
          "We are through. Turning round, the universe we came from now shows as the disc in the throat.",
        seconds: 4,
        look: [Math.PI / 4, 0, 0],
      },
      {
        caption:
          "On the map the dot is now on the lower sheet: the other universe. The throat is the narrowest circle between the two.",
      },
    ],
  },
  {
    id: "wormhole-flights",
    thumb: "tour-wormhole-flights",
    title: "Five flights through a wormhole",
    blurb:
      "Engine off: straight through, flung back, only just through, a corkscrew and looking back.",
    caseId: "wormhole",
    params: { flight: "real" },
    steps: [
      {
        caption:
          "Five flights with the engine off: only the aim differs. First straight at the middle, at 0.9 c, in slow motion.",
        at: flights.PAST_THE_PLANET,
        knobs: { timeScale: 0.5 },
        until: "through",
      },
      {
        caption:
          "The bright dot is a planet. Your speed squeezes the view forward, so when it looks large and still ahead, you are already passing it.",
        seconds: 15,
      },
      {
        caption:
          "Now at 0.6 c, aimed 1 % outside the throat's radius. Watch the map: the ship goes nearly once round the throat, and is flung back.",
        at: flights.FLUNG_BACK,
        knobs: { timeScale: 1 },
        until: "swung",
      },
      {
        caption:
          "The same start, aimed 0.6° further in. Round the throat again, but this time it lets us through.",
        at: flights.JUST_THROUGH,
        until: "through",
      },
      {
        caption:
          "Between the two lies an aim that would circle for ever, like a pencil on its tip. The way is the same at any speed, because nothing pulls on the ship.",
        seconds: 9,
      },
      {
        caption:
          "A throat ten times as long as its radius, entered at a slant. We wind through it like a corkscrew. Each ring is the whole other universe once more.",
        at: flights.CORKSCREW,
        knobs: { length: 5 },
        until: "through",
      },
      {
        caption:
          "Half way. The light of each ring went half a turn further round the tunnel than that of the ring before, so the planet shows up again and again.",
        seconds: 13,
      },
      {
        caption:
          "Last, slowly and backwards, with a longer exposure. The sky ahead of you is home.",
        at: flights.LOOKING_BACK,
        knobs: { length: 0.5, timeScale: 3, exposure: 3 },
        until: "through",
      },
      {
        caption:
          "Home closes to a ball behind us: the whole universe we came from, seen through the throat. In a moment the planet slides past.",
      },
    ],
  },
  {
    id: "long-throat",
    thumb: "tour-long-throat",
    title: "Down a long wormhole",
    blurb: "Five flights through a tunnel where light goes round and round before it reaches you.",
    caseId: "wormhole",
    params: { flight: "real", length: "5" },
    steps: [
      {
        caption:
          "This throat is ten times as long as its radius. We coast down the middle at 0.5 c, and the small ball straight ahead is a planet beyond the far end.",
        at: flights.PLANET_AS_RINGS,
        knobs: { timeScale: 1.3, objectSize: 2 },
        until: "through",
      },
      {
        caption:
          "The bright rings are the same planet, Einstein rings. Their light went once round the tunnel, twice, and so on, and comes from all sides because we are in line with it.",
        seconds: 9,
      },
      {
        caption:
          "Outside the tunnel nothing leads light round any more. The rings are gone, and what is left is the planet itself.",
        seconds: 12,
      },
      {
        caption:
          "Now at a slant. Inside, the tunnel is the same everywhere: equal spheres in a row, a space called S²×R. We wind through it about one and a half times.",
        at: flights.CORKSCREW,
        knobs: { timeScale: 1, objectSize: 1.5 },
        until: "through",
      },
      {
        caption:
          "Aimed closer to the rim, we wind round more than four times. In the short throat of before, the same aim gives about one turn.",
        at: flights.FOUR_TIMES_ROUND,
        until: "through",
      },
      {
        caption:
          "The blue arcs on the right are home, the brown ones on the left the other universe. Light of both skies winds round the tunnel as we do.",
        seconds: 9,
      },
      {
        caption:
          "Winding again, but now we look down the tunnel instead of along our way. The planet's images wander from ring to ring.",
        at: flights.EYES_ON_THE_EXIT,
        until: "through",
      },
      {
        caption:
          "Every half turn we have the planet right in front of us or right opposite, and some of its images stretch into arcs.",
        seconds: 11,
      },
      {
        caption:
          "Last, straight through at 0.97 c, in slow motion. Speed squeezes the view forward, and the blue rings of home, which is behind us, move to the front.",
        at: flights.BOTH_AHEAD,
        knobs: { timeScale: 0.3 },
        until: "through",
      },
      {
        caption:
          "Both skies are ahead now, one round the other, but we only fly to the one in the middle. Keep looking: the planet comes up soon.",
      },
    ],
  },
  {
    id: "black-hole",
    thumb: "tour-black-hole",
    title: "Round a black hole",
    blurb: "See the shadow, the lifted disc, and what spin does to both.",
    caseId: "black-hole",
    params: { spin: "0" },
    steps: [
      {
        caption:
          "Every pixel here follows a light ray bent by the hole. The black middle belongs to rays that fall in before they meet any gas.",
      },
      {
        caption:
          "The far side of the disc is lifted over the top and folded under the bottom: its light bends round the hole to reach you.",
        seconds: 6,
        look: [0, 0.06, 0],
      },
      {
        caption:
          "One side of the disc is brighter and bluer: it moves towards you, so its light is beamed and blue-shifted.",
      },
      {
        caption:
          "Now the hole spins faster and faster. Space is dragged round with it, and the shadow flattens on the side turning towards you.",
        knobs: { spin: 0.9 },
        tween: 4,
      },
    ],
  },
  {
    id: "two-black-holes",
    thumb: "tour-two-black-holes",
    title: "Two black holes",
    blurb: "Bring two holes together and find shadows beside their shadows, without end.",
    caseId: "two-black-holes",
    params: { apart: "10" },
    steps: [
      {
        caption:
          "Two black holes, far apart. Each has a round shadow: light aimed there falls in and never gets to us.",
      },
      {
        caption:
          "They come closer. Thin dark eyebrows grow beside the shadows: there, light would have to go round one hole and into the other.",
        knobs: { apart: 2 },
        tween: 7,
        seconds: 8,
      },
      {
        caption:
          "Coloured by hole: blue is what falls into the left one, orange into the right one. The eyebrow on the left belongs to the right hole.",
        knobs: { paint: true },
      },
      {
        caption: "We turn to the left edge.",
        seconds: 3,
        look: [-0.1493, 0, 0],
      },
      {
        caption:
          "And zoom in. Outside the orange eyebrow is a thin blue one, whose light would go round both holes first.",
        knobs: { zoom: 12 },
        tween: 6,
        seconds: 7,
      },
      {
        caption:
          "Outside that is an orange one again, and so on for ever. Such an edge is a fractal, and the light near it is chaotic.",
        knobs: { zoom: 80 },
        tween: 6,
        seconds: 7,
      },
      {
        caption:
          "Real holes this close would circle and merge. These hold still because both are charged, as strongly as a black hole can be. What they do to light is exact.",
        knobs: { zoom: 1, paint: false },
        tween: 4,
        seconds: 6,
      },
    ],
  },
  {
    id: "round-a-neutron-star",
    thumb: "tour-round-a-neutron-star",
    title: "Round a neutron star",
    blurb: "See its far side from the front, ride an orbit, then stand on the ground.",
    caseId: "neutron-star",
    params: { bending: "0", slowMotion: "0" },
    steps: [
      {
        caption:
          "A ball 25 km across with the mass of two suns. The net on it is painted on. This is how it would look if light went straight: you see less than half of it.",
      },
      {
        caption:
          "Now light bends as it really does. The star looks larger, and ground from round the back comes into view all along its edge.",
        knobs: { bending: true },
        seconds: 6,
      },
      {
        caption:
          "It turns 347 times per second, here slowed down 10,000 times. The bright spots are hot ground at a million degrees. They hardly ever leave your sight.",
        knobs: { slowMotion: 100 },
        tween: 1,
        seconds: 14,
      },
      {
        caption: "Closer, and into a free orbit, which here takes about a third of light speed.",
        knobs: { ride: "orbit" },
        tween: 0,
        seconds: 12,
        until: "orbit",
        move: [0, 0, 0.7],
      },
      {
        caption: "The stars ahead bunch up and turn bluer, because now you really are that fast.",
        seconds: 7,
        look: [-0.08, 0, 0],
      },
      {
        caption: "Out of the orbit again, and down.",
        knobs: { ride: "hover", slowMotion: 0 },
        tween: 0,
        seconds: 15,
        until: "land",
        move: [0, 0, 1],
      },
      {
        caption:
          "The ground. Light bends down over the horizon, so you see almost twice as far as on a ball of this size without gravity.",
        seconds: 5,
        look: [0, 0.3, 0],
      },
    ],
  },
  {
    id: "two-holes-merge",
    thumb: "tour-two-holes-merge",
    title: "Two holes merge",
    blurb: "Watch a gravitational wave sway the stars, peak, and leave a mark.",
    caseId: "waves",
    params: { turns: "1", timeScale: "0", telescope: "0" },
    steps: [
      {
        caption:
          "Two black holes, each as heavy as half a million suns. You are half as far away as the Earth is from the Sun. Time stands still. They have one more turn round each other to go.",
      },
      {
        caption:
          "The round window is a telescope that looks at stars beside the holes. Now time runs, five times as fast as it would. The wave makes every star go round a small loop. The yellow bar is a third of the full Moon.",
        knobs: { telescope: true, timeScale: 5 },
        tween: 0,
        seconds: 12,
      },
      {
        caption:
          "The holes lose energy to the wave, so they get closer and faster. The loops grow.",
        knobs: { timeScale: 15 },
        tween: 1,
        seconds: 30,
        until: "merged",
      },
      {
        caption:
          "One hole now. It rings like a struck bell, and within a few waves it is quiet. A twentieth of the mass has left with the wave.",
        knobs: { timeScale: 3 },
        tween: 0,
        seconds: 12,
      },
      {
        caption: "Wait until all of the wave has gone by.",
        knobs: { timeScale: 30 },
        tween: 1,
        seconds: 25,
        until: "quiet",
      },
      {
        caption:
          "The stars are still, but a little off from where they began. That lasting shift is the wave's memory. Your turn: change the tilt and the distance, and start again.",
      },
    ],
  },
  twinParadox,
  {
    id: "past-light-speed",
    thumb: "tour-past-light-speed",
    title: "Past light speed",
    blurb: "Ride a warp bubble through light speed, look back, then watch one from outside.",
    caseId: "warp",
    params: { warp: "0" },
    steps: [
      {
        caption:
          "A ship in a warp bubble, still at rest. The grid and the beacons mark the space outside.",
      },
      {
        caption:
          "Now the bubble carries its patch of space along, faster and faster. The ship stands still in it. Light from ahead turns bluer.",
        knobs: { warp: 0.9 },
        tween: 6,
        seconds: 7,
      },
      {
        caption:
          "We turn round. Light from behind can hardly catch up with us: it is red and faint.",
        seconds: 4,
        look: [Math.PI / 4, 0, 0],
      },
      {
        caption:
          "Past light speed the middle goes black. Light from the stars straight behind never gets here any more. Nothing was felt on board.",
        knobs: { warp: 2 },
        tween: 6,
        seconds: 8,
      },
      {
        caption:
          "The same bubble from beside the track. You can not see it coming: it is faster than its own light. It has passed before its picture gets here.",
        knobs: { seat: "outside" },
        tween: 0,
        seconds: 10,
      },
      {
        caption:
          "To the right is the bubble as it flies on. To the left, light from before it passed is still coming in, the oldest last. So a second, dark image of it goes back.",
        seconds: 5,
      },
    ],
  },
  {
    id: "lumpy-space",
    thumb: "tour-lumpy-space",
    title: "Lumpy space",
    blurb: "Fill space with random gravity: arcs, an Earth in pieces, then bright lines on a wall.",
    caseId: "noise",
    params: { strength: "-6" },
    steps: [
      {
        caption: "Flat space, with the Earth in front of far galaxies. Light goes straight.",
      },
      {
        caption:
          "Now space gets dips and bumps, more and more. At first you see nothing: up to here it is as lumpy as real space is around clusters of galaxies.",
        knobs: { strength: -4 },
        tween: 6,
        seconds: 7,
      },
      {
        caption:
          "A thousand times deeper than that, galaxies are drawn out into arcs and the Earth loses its shape. Dips act as magnifying glasses, bumps make things smaller.",
        knobs: { strength: -2 },
        tween: 8,
        seconds: 9,
      },
      {
        caption:
          "Deeper still, light from one place gets here by several ways. Each way shows another image of the Earth.",
        knobs: { strength: -1.5 },
        tween: 5,
        seconds: 8,
      },
      {
        caption:
          "The same with small lumps on top: glass turns into frosted glass. No known matter could do this. It is a what-if.",
        knobs: { strength: -2, fine: 0.4 },
        tween: 4,
        seconds: 7,
      },
      {
        caption:
          "Your turn: put a wall in the sun behind the noise, and fly round to see the light on it. The map shows the sunlight on its way.",
        knobs: { fine: 0, behind: "wall", distance: 22 },
        tween: 2,
        seconds: 6,
      },
    ],
  },
  {
    id: "own-past",
    thumb: "tour-own-past",
    title: "A walk into the past",
    blurb: "Set a universe turning, then meet someone who is back before they left.",
    caseId: "godel",
    params: { rotation: "0", traveller: "0", earth: "still", earthAt: "0.45" },
    steps: [
      {
        caption:
          "A garden in ordinary flat space. All tiles are equally large, and light goes straight.",
      },
      {
        caption:
          "Now all matter begins to turn, as in the universe that Kurt Gödel found in 1949. Light bends into circles, and the floor winds up around you.",
        knobs: { rotation: 4 },
        tween: 9,
        seconds: 11,
      },
      {
        caption:
          "You see only 10 m far now. What looks like more floor behind that is the same floor again. The red and dark band at the horizon is you, seen from behind.",
        seconds: 6,
      },
      {
        caption:
          "Someone waits here to go on a trip. The clock over their head shows their own seconds.",
        knobs: { traveller: true },
        until: "twice",
        seconds: 16,
      },
      {
        caption:
          "They are back already, from the left, and have not left yet! The older one's clock is over a minute ahead: that is how long the loop took them.",
        seconds: 7,
      },
      {
        caption:
          "Now the younger one sets off to the right, on the loop that ends where you just saw. Past the edge of sight it leads into the past, though they never go faster than light.",
        seconds: 7,
      },
    ],
  },
  {
    id: "nil-sol",
    thumb: "tour-nil-sol",
    title: "Twisted spaces",
    blurb: "Fly through Nil and Sol, where straight lines twist and stretch.",
    caseId: "thurston",
    params: { geom: "nil" },
    steps: [
      {
        caption:
          "This is Nil. Each cell holds one ball with three arms, red, green and blue, and the cells repeat in every direction.",
      },
      {
        caption:
          "We fly straight ahead. In Nil a straight line sideways also climbs, like a screw, so the copies around you seem to twist.",
        seconds: 8,
        move: [0, 0, 1],
      },
      {
        caption:
          "Now Sol: one direction stretches while another squeezes, so the copies smear into long streaks one way and crowd the other.",
        // Sol's own preset sizes; a cell change rebuilds the lattice, so no glide.
        knobs: { geom: "sol", cell: 1.5, ball: 0.16, arm: 0.35, fog: 0.3 },
        tween: 0,
        seconds: 8,
        move: [0, 0, 1],
      },
      {
        caption:
          "Your turn: fly along each arm's colour and watch how differently each direction behaves.",
      },
    ],
  },
];

import type { Tour } from "../../shell/case";
import * as places from "../places";

export const streetNearLightSpeed: Tour = {
  id: "street-near-light-speed",
  thumb: "tour-street-near-light-speed",
  title: "A street near light speed",
  blurb: "Colours shift, houses crowd ahead, cars look turned: one effect at a time.",
  caseId: "city",
  params: { beta: "0" },
  steps: [
    {
      caption:
        "A city like any other, except that light travels at only 40 m per second. So a fast car is already close to the speed of light.",
      more: {
        concept: "Slow light",
        text: "Only the ratio of a speed to that of light matters, never the speed itself. So a city with slow light shows exactly what a real one would show at 300,000 km per second, only slowly enough to watch.",
        doc: "near-light-speed.md",
      },
    },
    {
      caption:
        "The light ahead is red. We now look with the eyes of somebody who flies through here at 0.2 c: it turns green.",
      at: places.RED_LIGHT,
      // The signals change with the traffic, and this one should stay red.
      knobs: { traffic: 0 },
      seconds: 2,
    },
    {
      caption:
        "There. You run into the waves of light, so more of them reach you each second. The leaves look pink, because their infrared light has become visible.",
      knobs: { beta: 0.2 },
      tween: 4,
      seconds: 9,
      more: {
        concept: "Doppler factor",
        text: "At 0.2 c, light from straight ahead arrives with 1.22 times its frequency. Red light of 632 nm then has 516 nm, which is green. Leaves send back far more infrared than visible light. You never see that at rest, but you do here.",
        doc: "near-light-speed.md#colour-and-brightness",
      },
    },
    {
      caption:
        "Down a street, without the colours for now. Look at the houses on both sides as we go faster.",
      at: places.CITY_STREET,
      knobs: { beta: 0, doppler: false, traffic: 0.25 },
      seconds: 3,
    },
    {
      caption:
        "At 0.9 c everything crowds together ahead. You even see houses that are beside and behind you. It looks as if you moved backwards, but you do not.",
      knobs: { beta: 0.9 },
      tween: 8,
      seconds: 11,
      more: {
        concept: "Aberration",
        text: "Run through falling rain and it comes at you from the front. Light does the same. At 0.9 c, what is exactly beside you appears just 26° from straight ahead. The shape of the picture on the whole sky stays true in one way: small circles stay circles.",
        doc: "articles/aberration.md",
      },
    },
    {
      caption:
        "The same with true colours: bright ahead, dark to the sides. The coloured rings are real. There, a part of the Sun's infrared light is missing, as water vapour in the air has swallowed it.",
      knobs: { doppler: true },
      seconds: 8,
      more: {
        concept: "Beaming",
        text: "Four things add up: each particle of light carries more energy, more of them arrive each second, they come from a smaller patch of sky (which counts twice), and their wavelengths are packed closer together. So brightness per wavelength goes with the fifth power of the Doppler factor. Without eyes that adapt, ahead would be white and the rest black.",
        doc: "near-light-speed.md#colour-and-brightness",
      },
    },
    {
      caption:
        "Now you stand still and the cars race past at 0.8 c. They are short and look turned. As they go they are dark. As they come they glare, because they reflect the warmth of the street, shifted twice into visible light.",
      at: places.CITY_CARS,
      knobs: { beta: 0, traffic: 0.8, density: 1 },
      seconds: 11,
      more: {
        concept: "Penrose–Terrell rotation",
        text: "Light from the far end of a car set out earlier, when the car was further back. That delay lets you see its rear side while it is still beside you. Together with the contraction it looks as if the car was turned, and not squashed. This was noticed only in 1959, 54 years after Einstein's paper.",
        doc: "articles/rest-frame.md",
      },
    },
    {
      caption:
        "Take the light's travel time away, and only the contraction is left: cars at 60 % of their length. Textbooks draw this, but nobody could ever see it.",
      knobs: { delay: false },
      seconds: 10,
      more: {
        concept: "Measuring is not seeing",
        text: "Length contraction is about where both ends of a car are at the same moment. To find out you need clocks along the road. A picture is something else: it collects light that arrives at the same moment, and that set out at different ones.",
        doc: "articles/rest-frame.md#measuring-is-not-seeing",
      },
    },
    {
      caption:
        "Everything is back on. Walk with the keys, Shift is faster: then you really move, and the box at the top left adds up the speeds as Einstein's law says.",
      knobs: { delay: true, traffic: 0.25, density: 0.6 },
      tween: 0,
    },
  ],
};

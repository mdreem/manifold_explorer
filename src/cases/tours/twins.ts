import type { Tour } from "../../shell/case";

/** The city's pose on the twins' trip: which way you look, and the time of home's clocks. */
const watching = (yaw: number, pitch: number, home: number): string =>
  `p1_32_1.65_53_${yaw}_${pitch}_0_0_${home}`;
/** Looking back at home, looking ahead up the street, and the view of the twin who waits. */
const BACK = 3.1416;
const AHEAD = 0.12;
const FROM_HOME = 0.12;

export const twinParadox: Tour = {
  id: "twin-paradox",
  thumb: "tour-twin-paradox",
  title: "The twin paradox",
  blurb: "Leave your twin, drive off near light speed, and come home younger. See where time went.",
  caseId: "city",
  params: { twins: "travel", timeScale: "0", crowd: "3", map: "1" },
  steps: [
    {
      caption:
        "A city where light goes only 10 metres a second. In red is your twin, who stays here under the clock. You are about to drive up the street at 0.6 c, and back.",
      at: watching(BACK, 0.12, 0),
    },
    {
      caption:
        "Off you go, looking back, in slow motion. Home's clock turns reddish and goes at half the pace of yours: its light has further and further to go to catch up with you. Grey is what would be too dark to see.",
      more: {
        concept: "Doppler factor",
        text: "At 0.6 c each second of home's clock takes two of yours to be seen: √((1 + 0.6) / (1 − 0.6)) = 2. Coming back it is the other way round, two of theirs in one of yours. This is what you see. How fast the clock really goes is another question, because light needs time to get here.",
        doc: "concepts.md#light-speed",
      },
      knobs: { timeScale: 0.3 },
      tween: 0,
      seconds: 25,
      until: "turned",
    },
    {
      caption:
        "Stop at the turn. You have lived through 4 seconds, and have seen less than 2 of home's. On the map, time goes up and distance to the right. The yellow line is the light that gets to you now.",
      knobs: { timeScale: 0 },
      tween: 0,
    },
    {
      caption:
        "Back home. Now you drive into the light that is on its way to you, so home's clock turns blue and goes at twice your pace.",
      knobs: { timeScale: 0.3 },
      tween: 0,
      seconds: 25,
      until: "reunited",
    },
    {
      caption:
        "Together again. Home's clock says 10 seconds, yours about 8. No light is on its way any more, so this is no trick of what you see: you are 2 seconds younger.",
      knobs: { timeScale: 0 },
      tween: 0,
    },
    {
      caption:
        "The same trip, looking ahead. All clocks in the street agree with home's. Compare each with yours as you pass it: every one is further ahead of you than the one before.",
      at: watching(AHEAD, 0.06, -0.6),
      knobs: { timeScale: 0.2 },
      seconds: 35,
      until: "turned",
    },
    {
      caption:
        "But for you it is the street that moves, so its clocks should go slow, not yours. They do! Just before the turn, what is “now” for you (violet) meets home at only about 3 seconds.",
      at: watching(BACK, 0.05, 4.65),
      knobs: { timeScale: 0 },
    },
    {
      caption:
        "Just after the turn, it meets home at about 7. Nothing happened to the clock there. You changed your motion, and with it which moments at home you call “now”. Your twin never does that.",
      more: {
        concept: "Relativity of simultaneity",
        text: "Whether two events far apart happen at the same moment depends on how you move. So “now, at home” is no fact that you could look up, but a line that you draw. Turning round tilts the line, and it sweeps over about 4 seconds of home's time.",
        doc: "near-light-speed.md#the-twins-trip",
      },
      at: watching(BACK, 0.05, 5.35),
      knobs: { timeScale: 0 },
    },
    {
      caption:
        "Now you are the twin who stays. The other one's clock is on the roof of the car. It also turns red and goes at half pace, so up to here you both see the same.",
      at: watching(FROM_HOME, 0.03, -0.3),
      knobs: { twins: "home", timeScale: 0.3 },
      seconds: 35,
      until: "turned",
    },
    {
      caption:
        "Only now do you see the car turn, after 8 of your 10 seconds. Its fast, blue way back takes just the last 2.",
      seconds: 25,
      until: "reunited",
    },
    {
      caption:
        "That is the difference. The traveller saw half pace for 4 seconds and double pace for 4: 2 + 8 = 10. You saw half pace for 8 and double pace for 2: 4 + 4 = 8.",
      knobs: { timeScale: 0 },
      tween: 0,
    },
    {
      caption:
        "In space, the straight way is the shortest. In space and time it is the other way round: the straight way takes the most time, and every detour less. Try 0.95 c, and start the trip again.",
      more: {
        concept: "Proper time",
        text: "What a clock shows along its own way. It is the length of that way in spacetime, with a minus sign in Pythagoras' law: τ² = t² − x²/c². The minus is why a detour makes it shorter. All of special relativity is in that one sign.",
        doc: "near-light-speed.md#the-twins-trip",
      },
      knobs: { twins: "travel", timeScale: 0.3 },
      tween: 0,
    },
  ],
};

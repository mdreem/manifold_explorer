import type { Tour } from "../../shell/case";

/** The city's pose on the twins' trip: which way you look, and the time of home's clocks. */
const watching = (yaw: number, pitch: number, home: number): string =>
  `p1_32_1.65_53_${yaw}_${pitch}_0_0_${home}`;
/** Looking back at home, looking ahead up the street, and the view of the twin who waits. */
const BACK = 3.1416;
const AHEAD = 0.12;
const FROM_HOME = 0.12;
/** The turn, by the clocks at home. */
const TURN = 5;

/**
 * The story is a question and its answer. What moves has few words, and what has many words stands still:
 * nobody can read and watch at the same time.
 */
export const twinParadox: Tour = {
  id: "twin-paradox",
  thumb: "tour-twin-paradox",
  title: "The twin paradox",
  blurb: "Leave your twin, drive off near light speed and come back. Who is younger, and why?",
  caseId: "city",
  params: { twins: "travel", timeScale: "0", crowd: "3", map: "1", tripMap: "clocks" },
  hideSpeed: true,
  yourTurn: "younger",
  steps: [
    {
      caption:
        "This is your twin, under a clock. In this city light goes only 10 metres a second. You will drive up the street at 0.6 of its speed, and come back.",
      at: watching(BACK, 0.12, 0),
    },
    {
      caption:
        "Moving clocks go slow. Your twin says that you move, so your clock is the slow one. But you can say that the street moves, and your twin's is. Who will be younger when you meet again?",
      ask: ["Me", "My twin", "Neither"],
    },
    {
      caption: "Off you go, in slow motion. Watch the clock at home, and yours below.",
      knobs: { timeScale: 0.3 },
      tween: 0,
      seconds: 25,
      until: "turned",
    },
    {
      caption:
        "Stop, half way. You have lived through 4 seconds, and have seen less than 2 of your twin's. But the clock at home is far away now, and its light is old when it gets to you.",
      knobs: { timeScale: 0 },
      tween: 0,
      more: {
        concept: "Doppler factor",
        text: "At 0.6 c each second of home's clock takes two of yours to be seen: √((1 + 0.6) / (1 − 0.6)) = 2. Coming back it is the other way round, two of theirs in one of yours. It also shifts the colours: red on the way out, blue on the way back. Where it is grey, you would see nothing at all.",
        doc: "concepts.md#light-speed",
      },
    },
    {
      caption:
        "So turn round and look at the clock right in front of you. It is set like the one at home, and its light has only a few steps to go. It is already ahead of yours.",
      at: watching(AHEAD, 0.24, TURN),
    },
    {
      caption: "Now back home. Watch your twin's clock.",
      at: watching(BACK, 0.12, TURN),
      knobs: { timeScale: 0.3 },
      seconds: 25,
      until: "reunited",
    },
    {
      caption:
        "Together again. The clock at home says 10 seconds, yours about 8. It is right beside you, so no light is late: you are 2 seconds younger.",
      recall: true,
      knobs: { timeScale: 0 },
      tween: 0,
    },
    {
      caption:
        "But why you? Your twin also saw someone drive away and come back. Take their place, and look for what is different.",
      at: watching(FROM_HOME, 0.03, 0),
      knobs: { twins: "home", timeScale: 0 },
    },
    {
      caption: "The traveller's clock is on the roof of the car.",
      knobs: { timeScale: 0.4 },
      tween: 0,
      seconds: 35,
      until: "turned",
    },
    {
      caption:
        "Only now do you see the car turn, after 8 of your 10 seconds. It turned at 5, but that light took 3 seconds to get to you.",
      knobs: { timeScale: 0 },
      tween: 0,
    },
    {
      caption: "And here it comes, fast.",
      knobs: { timeScale: 0.2 },
      tween: 0,
      seconds: 25,
      until: "reunited",
    },
    {
      caption:
        "That is the difference. The traveller turned, and saw your clock go fast from then on, for half of the trip. You had to wait until you saw the turn, so for you the fast part was short.",
      knobs: { timeScale: 0, tripMap: "seen" },
      tween: 0,
    },
    {
      caption:
        "The same as a map: time goes up, distance to the right. The one who stays goes straight, the traveller takes a detour. In space a detour is longer. In space and time it takes less time.",
      more: {
        concept: "Proper time",
        text: "What a clock shows along its own way. It is the length of that way in spacetime, with a minus sign in Pythagoras' law: τ² = t² − x²/c². The minus is why a detour makes it shorter. All of special relativity is in that one sign.",
        doc: "near-light-speed.md#the-twins-trip",
      },
      knobs: { twins: "travel", timeScale: 0.3, tripMap: "ways" },
      tween: 0,
    },
  ],
};

/** The second part, for those who ask what happened to "moving clocks go slow". */
export const twinsNow: Tour = {
  id: "twins-now",
  thumb: "tour-twins-now",
  title: "What is “now” at home?",
  blurb:
    "The twin paradox, part two: moving clocks do go slow, for both twins. Where is the catch?",
  caseId: "city",
  params: { twins: "travel", timeScale: "0", crowd: "3", map: "1", tripMap: "ways" },
  hideSpeed: true,
  yourTurn: "younger",
  steps: [
    {
      caption:
        "You are on the twins' trip again, just before the turn. On the map, time goes up and distance to the right. The white dot is you, the yellow line is the light that gets to you now.",
      at: watching(BACK, 0.05, 4.65),
    },
    {
      caption:
        "Your clock says 3.7. What does the one at home say right now? You can't see that: what you see left home long ago. You have to work it out.",
    },
    {
      caption:
        "The violet line joins all that happens “now” for you. It meets home at 3 seconds. For you the street moves, so the clock there goes slow, just as it should.",
      knobs: { tripMap: "now" },
    },
    {
      caption:
        "But were the clocks in the street not ahead of yours? They are. For you they are not set alike: the further up the street, the further ahead. So each goes slow, and yet you meet ever later ones.",
    },
    {
      caption:
        "Now just after the turn. The line tilts the other way, and meets home at 7. Nothing happened to the clock there. You changed how you move, and with it what you call “now”.",
      more: {
        concept: "Relativity of simultaneity",
        text: "Whether two events far apart happen at the same moment depends on how you move. So “now, at home” is no fact that you could look up, but a line that you draw. Turning round tilts the line, and it sweeps over about 4 seconds of home's time.",
        doc: "near-light-speed.md#the-twins-trip",
      },
      at: watching(BACK, 0.05, 5.35),
    },
    {
      caption: "On the way back it goes slow for you again. Watch the violet line.",
      knobs: { timeScale: 0.3 },
      tween: 0,
      seconds: 25,
      until: "reunited",
    },
    {
      caption:
        "So for you, 3 seconds went by at home before the turn, 3 after it, and 4 while you turned: 10 in all. Your twin never turned. For them your clock simply went slow all the time, and shows 8.",
      knobs: { timeScale: 0 },
      tween: 0,
    },
  ],
};

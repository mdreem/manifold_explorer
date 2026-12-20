import { hsv } from "../cases/s3-flight/scenes";
import type { CharacterPiece } from "./character";

/** Vertical acceleration of the step bounce, d²/dt² of bob(), in m/s². */
export function bobAcceleration(phase: number, stride: number, speed: number): number {
  const w = speed / 0.7;
  return 0.07 * stride * w * w * Math.cos(2 * phase);
}

/** Colours per walker (by its hue seed), so the crowd is not a crowd of clones. */
export function agentColour(piece: CharacterPiece, hue: number | undefined): readonly number[] {
  if (hue === undefined) return piece.colour;
  switch (piece.material) {
    case "shirt":
      return hsv(hue, 0.55, 0.85);
    case "trousers":
      return hsv((hue * 7.3) % 1, 0.35, 0.25 + 0.3 * ((hue * 13.1) % 1));
    case "hair":
      return hsv(0.05 + 0.08 * ((hue * 5.7) % 1), 0.6, 0.15 + 0.6 * ((hue * 3.3) % 1));
    case "skin": {
      const k = 0.55 + 0.45 * ((hue * 11.9) % 1);
      return [piece.colour[0] * k, piece.colour[1] * k, piece.colour[2] * k];
    }
    default:
      return piece.colour;
  }
}

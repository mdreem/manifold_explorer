import { SHIFT_MAX, SHIFT_STEPS } from "./spectrum";
import motion from "./wgsl/motion.wgsl?raw";
import spectral from "./wgsl/spectral.wgsl?raw";

const constants = `const SHIFT_LOG_MAX = ${Math.log(SHIFT_MAX)};
const SHIFT_STEPS = ${SHIFT_STEPS}u;
`;

/** WGSL for shifted light and for moving things. */
export const relativitySnippets = {
  "relativity/spectral": constants + spectral,
  "relativity/motion": motion,
} as const;

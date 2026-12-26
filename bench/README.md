# Black-hole renderer benchmark

Headless tooling used to tune the shader in `src/bh/wgsl/`. Not part of the app build.

- `bench/bh.html` + `bh.ts`: renders the black-hole case's benchmark view (optionally with a
  variant shader) into an offscreen texture, times it with timestamp queries and reads it back.
- `score.mjs`: GPU time and image error over a set of views, against a reference: the same
  shader with tiny steps, followed out to r = 3000 M. `HELDOUT=1` switches to views the tuning never saw.
- `shader.mjs`: puts the shader together from its files.
- `hill.mjs`: hill climbing over the shader's tunable constants and the step-size knob. A move is
  kept if it is at least 3% faster (SwiftShader timings are noisy: re-check close calls) and every view stays within the quality budget (mean error up
  at most 0.4 of 255, at most 0.3% more pixels off by more than 24).

```sh
PLAYWRIGHT=/path/to/playwright/index.mjs npm run bench:bh   # time + error of the shipped shader
node bench/hill.mjs src/bh/wgsl/kerr.wgsl /tmp/log.json 40
```

Chromium runs WebGPU on SwiftShader (CPU), so timings are relative: a change that removes work
shows up, but branch and memory costs differ from a real GPU. Check real numbers with the B
overlay in the app.

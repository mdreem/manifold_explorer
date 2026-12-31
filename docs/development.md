# Development

## Commands

```sh
npm install
npm run dev         # http://localhost:5173
npm test            # unit and property tests, and shader tests if there is a GPU driver
npm run test:shell  # records of what the shell does, in a browser; -- -u accepts a change
npm run typecheck
npm run lint        # ESLint, with the architecture rules, and Prettier
npm run format      # lets Prettier fix the formatting
npm run build       # static site in dist/
npm run smoke       # opens every world of the built site in a headless browser
npm run preview     # serves dist/
npm run bench:bh    # time and error of the black hole's shader
```

What each kind of test covers is under [How it is checked](architecture.md#how-it-is-checked). The
benchmark for the black hole has [its own page](../bench/README.md).

## Developer tools in the app

Add `?dev` to the address, before the `#`, for the frame-rate line, the test pattern and the export to
gr_raytracer. The benchmark view (B) and "Show frame rate" are also in the panel's Developer folder.
"Copy" beside the frame-rate line copies the last five seconds' numbers (frame rate, CPU and GPU time) with the
link, resolution, GPU and browser, ready to paste. The GPU time covers all passes of a picture, over the same seconds as the frame rate.
If rays were saved while moving, the report says how many.

The ray-traced worlds that keep their rays while a view holds still cost next to nothing then, so the benchmark view says little about
them. In [Noisy space](noisy-space.md), "Draw as if moving" (Developer) follows new rays in every picture. In a link it is `anew=1`, and `moving=full`
follows all rays. For the [two black holes](two-black-holes.md), use a slow free fall.

## Adding to it

[Architecture](architecture.md) explains the parts, the [folders](architecture.md#the-folders) and how a
world is built. A change to a world also changes [its page](README.md#keeping-this-true). A named
starting view is a link with a name, in `src/cases/views.ts`. A tour goes into the file of its world in
`src/cases/tours/` and into the list in `src/cases/tours.ts`. `tours.play.test.ts` plays every tour without a picture and fails if a step waits for
something that never comes. Nobody can read and watch at once, so a step in which something happens has a few words, and
the explanation comes in the next one, with time standing still. A step can ask a question (`ask`), and a later one
remind the viewer of their answer (`recall`). A new world names its class or subclass, one of those in
`src/cases/classes.ts`, and the gallery places it and its views from that.

## Deploy

`.github/workflows/deploy.yml` runs all checks, builds the site and publishes `dist/` to GitHub Pages on every
push to `master`. A new copy of the repository needs one setting first: Settings → Pages → Build and
deployment → Source: **GitHub Actions**.

A page that was open during a deploy reloads itself when it is asked for a world whose old file is gone
(`src/shell/new-version.ts`).

The original plan and its milestones are in
[issue #10](https://github.com/mdreem/manifold_explorer/issues/10).

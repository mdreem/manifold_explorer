// Draws the diagrams of docs/articles from the formulas that the articles explain.
//   node scripts/docs/figures.mjs
import { writeFileSync } from "node:fs";

const OUT = new URL("../../docs/articles/figures/", import.meta.url);
const INK = "#1f2933";
const GREY = "#9aa5b1";
const FAINT = "#d9dee4";
const BLUE = "#1f6feb";
const RED = "#d1434b";
const GREEN = "#2f8f5b";

const f = (x) => (Math.round(x * 100) / 100).toString();
const line = ([x1, y1], [x2, y2], color = INK, width = 1.5, extra = "") =>
  `<line x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}" stroke="${color}" stroke-width="${width}" ${extra}/>`;
const path = (points, color = INK, width = 1.5, extra = "") =>
  `<polyline points="${points.map(([x, y]) => `${f(x)},${f(y)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" ${extra}/>`;
const dot = ([x, y], color = INK, r = 4) =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${color}"/>`;
const ring = ([x, y], r, color = INK, width = 1.5, extra = "") =>
  `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`;
const text = ([x, y], words, { color = INK, size = 14, anchor = "middle", weight = 400 } = {}) =>
  `<text x="${f(x)}" y="${f(y)}" fill="${color}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}">${words}</text>`;
const DASH = 'stroke-dasharray="5 5"';

/** An arrow head at `tip`, pointing along the direction (dx, dy). */
function head([x, y], [dx, dy], color = INK, size = 8) {
  const l = Math.hypot(dx, dy);
  const [ux, uy] = [dx / l, dy / l];
  const side = (s) => `${f(x - size * ux - s * uy)},${f(y - size * uy + s * ux)}`;
  return `<polygon points="${f(x)},${f(y)} ${side(size / 2)} ${side(-size / 2)}" fill="${color}"/>`;
}
const arrow = (a, b, color = INK, width = 1.5) =>
  line(a, b, color, width) + head(b, [b[0] - a[0], b[1] - a[1]], color);

function save(name, width, height, title, parts) {
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" font-family="system-ui, sans-serif">`,
    `<title>${title}</title>`,
    `<rect width="${width}" height="${height}" rx="8" fill="#ffffff"/>`,
    ...parts,
    "</svg>",
    "",
  ].join("\n");
  writeFileSync(new URL(name, OUT), svg);
}

/** A circle and a hyperbola, each projected from its centre onto a straight line. */
function projection() {
  const parts = [];
  const R = 110;
  {
    const c = [220, 230];
    const sheet = c[1] - R;
    parts.push(text([220, 32], "Sphere: gnomonic picture", { weight: 600, size: 16 }));
    const arc = (from, to) =>
      Array.from({ length: 61 }, (_, i) => {
        const a = ((from + ((to - from) * i) / 60) * Math.PI) / 180;
        return [c[0] + R * Math.sin(a), c[1] - R * Math.cos(a)];
      });
    parts.push(line([20, sheet], [420, sheet], BLUE, 2.5));
    for (const deg of [-60, -45, -30, -15, 15, 30, 45, 60]) {
      const a = (deg * Math.PI) / 180;
      const on = [c[0] + R * Math.sin(a), c[1] - R * Math.cos(a)];
      const seen = [c[0] + R * Math.tan(a), sheet];
      parts.push(line(c, seen, FAINT, 1.5), dot(on), dot(seen, BLUE));
    }
    parts.push(path(arc(-90, 90), INK, 2.5), path(arc(90, 270), GREY, 2.5, DASH));
    parts.push(dot(c, INK, 3), dot([c[0], sheet], RED, 6));
    parts.push(text([c[0], sheet - 14], "you", { color: RED }));
    parts.push(text([392, sheet - 14], "picture", { color: BLUE }));
    parts.push(text([c[0], c[1] + 24], "centre"));
    parts.push(
      text([c[0], c[1] + R + 26], "the far half needs a second pass", { color: "#66727f" }),
    );
  }
  {
    const c = [660, 330];
    const s = 100;
    const sheet = c[1] - s;
    parts.push(text([660, 32], "Hyperbolic space: Klein picture", { weight: 600, size: 16 }));
    parts.push(line(c, [c[0] - 248, c[1] - 248], GREY, 1.5, DASH));
    parts.push(line(c, [c[0] + 248, c[1] - 248], GREY, 1.5, DASH));
    const at = (d) => [c[0] + s * Math.sinh(d), c[1] - s * Math.cosh(d)];
    parts.push(line([c[0] - s, sheet], [c[0] + s, sheet], BLUE, 2.5));
    for (const d of [-1.5, -1, -0.5, 0.5, 1, 1.5]) {
      const seen = [c[0] + s * Math.tanh(d), sheet];
      parts.push(line(c, at(d), FAINT, 1.5), dot(at(d)), dot(seen, BLUE));
    }
    const curve = Array.from({ length: 81 }, (_, i) => at(-1.55 + (3.1 * i) / 80));
    parts.push(path(curve, INK, 2.5), dot(c, INK, 3), dot([c[0], sheet], RED, 6));
    parts.push(text([c[0], sheet - 14], "you", { color: RED }));
    parts.push(
      text([c[0] + s + 8, sheet + 5], "picture ends here", { color: BLUE, anchor: "start" }),
    );
    parts.push(text([c[0], c[1] + 24], "centre"));
  }
  save("projection.svg", 900, 375, "Central projection of a sphere and of a hyperboloid", parts);
}

/** One straight path, in a glued square and in the plane of its copies. */
function quotient() {
  const parts = [];
  const start = [0.2, 0.3];
  const way = [2.55, 1.35];
  {
    const [x0, y0, s] = [50, 90, 200];
    const at = ([x, y]) => [x0 + s * x, y0 + s * (1 - y)];
    parts.push(text([x0 + s / 2, 36], "What there is: one room", { weight: 600, size: 16 }));
    parts.push(`<rect x="${x0}" y="${y0}" width="${s}" height="${s}" fill="#eef4ff"/>`);
    for (const y of [0, 1]) {
      parts.push(line(at([0, y]), at([1, y]), RED, 3), head(at([0.56, y]), [1, 0], RED, 14));
    }
    for (const x of [0, 1]) {
      parts.push(line(at([x, 0]), at([x, 1]), GREEN, 3), head(at([x, 0.56]), [0, -1], GREEN, 14));
    }
    const cuts = [0, 1];
    for (let k = 1; k < 4; k++) {
      cuts.push((k - start[0]) / way[0], (k - start[1]) / way[1]);
    }
    const ts = cuts.filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
    for (let i = 0; i + 1 < ts.length; i++) {
      const mid = (ts[i] + ts[i + 1]) / 2;
      const cell = [0, 1].map((j) => Math.floor(start[j] + mid * way[j]));
      const p = (t) => at([0, 1].map((j) => start[j] + t * way[j] - cell[j]));
      parts.push(line(p(ts[i]), p(ts[i + 1]), BLUE, 2.5));
    }
    const end = [0, 1].map((j) => (start[j] + way[j]) % 1);
    parts.push(dot(at(start), INK, 7), dot(at(end), BLUE, 6));
    parts.push(text([x0 + s / 2, y0 + s + 34], "edges of one colour are the same edge"));
  }
  {
    const [x0, y0, s] = [330, 65, 125];
    const at = ([x, y]) => [x0 + s * x, y0 + s * (2 - y)];
    parts.push(
      text([x0 + 2 * s, 36], "What you see: copies without end", { weight: 600, size: 16 }),
    );
    parts.push(
      `<rect x="${x0}" y="${y0 + s}" width="${s}" height="${s}" fill="#eef4ff" stroke="none"/>`,
    );
    for (let i = 0; i <= 4; i++) parts.push(line(at([i, 0]), at([i, 2]), FAINT, 2));
    for (let j = 0; j <= 2; j++) parts.push(line(at([0, j]), at([4, j]), FAINT, 2));
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 2; j++) {
        const own = i === 0 && j === 0;
        parts.push(dot(at([start[0] + i, start[1] + j]), own ? INK : GREY, own ? 7 : 5));
      }
    const end = [start[0] + way[0], start[1] + way[1]];
    parts.push(line(at(start), at(end), BLUE, 2.5), dot(at(end), BLUE, 6));
    parts.push(text([x0 + 2 * s, y0 + 2 * s + 34], "the same path is one straight line"));
  }
  save(
    "quotient.svg",
    860,
    370,
    "A straight path in a flat torus and in its covering plane",
    parts,
  );
}

/** Light rays past a hole without spin, by Binet's equation u″ = −u + 3u² (M = 1). */
function rays() {
  const parts = [];
  const s = 17;
  const c = [330, 225];
  const at = ([x, y]) => [c[0] + s * x, c[1] - s * y];
  const start = 18;
  const critical = Math.sqrt(27);
  for (const b of [2, 3, 4, 5, critical + 0.004, 5.4, 6, 7, 8.5, 10]) {
    const r0 = Math.hypot(start, b);
    let phi = Math.atan2(b, -start);
    let u = 1 / r0;
    let du = Math.sqrt(Math.max(1 / (b * b) - u * u + 2 * u ** 3, 0));
    const force = (x) => -x + 3 * x * x;
    const h = 0.004;
    const points = [];
    for (let i = 0; i < 6000; i++) {
      const p = [Math.cos(phi) / u, Math.sin(phi) / u];
      points.push(p);
      if (u > 0.5 || (i > 10 && (Math.abs(p[0]) > start || Math.abs(p[1]) > 12.5))) break;
      const k1 = [du, force(u)];
      const k2 = [du + (h / 2) * k1[1], force(u + (h / 2) * k1[0])];
      const k3 = [du + (h / 2) * k2[1], force(u + (h / 2) * k2[0])];
      const k4 = [du + h * k3[1], force(u + h * k3[0])];
      u += (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
      du += (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
      phi -= h;
      if (u <= 0) break;
    }
    const near = Math.abs(b - critical) < 0.01;
    const color = near ? GREEN : b < critical ? RED : BLUE;
    parts.push(
      path(
        points.filter((_, i) => i % 5 === 0 || i > points.length - 3).map(at),
        color,
        near ? 2.5 : 1.8,
      ),
    );
  }
  parts.push(`<circle cx="${c[0]}" cy="${c[1]}" r="${2 * s}" fill="#111"/>`);
  parts.push(ring(c, 3 * s, GREY, 1.5, DASH));
  parts.push(text([165, 440], "dashed: r = 3M, where light can circle", { color: "#66727f" }));

  // The barrier (1 − 2/r)/r² against r, with the levels 1/b².
  const [x0, y0, w, h] = [690, 380, 270, 290];
  const X = (r) => x0 + (w * (r - 2)) / 10;
  const Y = (v) => y0 - (h * v) / 0.05;
  parts.push(text([330, 30], "Rays with different b", { weight: 600, size: 16 }));
  parts.push(text([x0 + w / 2, 30], "The barrier they meet", { weight: 600, size: 16 }));
  parts.push(arrow([x0, y0], [x0 + w + 12, y0]), arrow([x0, y0], [x0, y0 - h - 12]));
  const hill = Array.from({ length: 101 }, (_, i) => 2 + i / 10).map((r) => [
    X(r),
    Y((1 - 2 / r) / r ** 2),
  ]);
  parts.push(path(hill, INK, 2.5));
  const V = (r) => (1 - 2 / r) / r ** 2;
  const level = (b, color, label, dy) => {
    const v = 1 / (b * b);
    // At the critical b the ray creeps up to the top of the barrier, at r = 3, and stays there.
    let stop = b < critical ? 2 : 3;
    if (b > critical) for (stop = 12; V(stop) < v;) stop -= 0.01;
    parts.push(line([X(12), Y(v)], [X(stop), Y(v)], color, 2.2));
    parts.push(head([X(stop), Y(v)], [-1, 0], color, 10));
    parts.push(text([X(12), Y(v) + dy], label, { color, anchor: "end", size: 13 }));
  };
  level(5, RED, "b = 5: falls in", -8);
  level(critical, GREEN, "b = √27 ≈ 5.196: circles", 17);
  level(6, BLUE, "b = 6: turns back", 17);
  for (const r of [2, 3, 6, 9, 12]) parts.push(text([X(r), y0 + 18], String(r), { size: 12 }));
  parts.push(text([x0 + w / 2, y0 + 40], "distance r (in M)"));
  parts.push(text([x0 + 8, y0 - h - 8], "1/b²", { anchor: "start", size: 13 }));
  save("rays.svg", 1000, 460, "Light rays near a black hole and their barrier", parts);
}

/** A box that passes at 0.8 c: on board, as the city measures it, and as it is seen. */
function restFrame() {
  const parts = [];
  const beta = 0.8;
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const [long, wide, away] = [4, 2, 5];
  const s = 38;
  // Outline points on board: front and rear faces, near and far sides.
  const side = (a, b) =>
    Array.from({ length: 25 }, (_, i) => [
      a[0] + ((b[0] - a[0]) * i) / 24,
      a[1] + ((b[1] - a[1]) * i) / 24,
    ]);
  const near = side([-long / 2, 0], [long / 2, 0]);
  const rear = side([-long / 2, 0], [-long / 2, wide]);
  const front = side([long / 2, 0], [long / 2, wide]);
  const far = side([-long / 2, wide], [long / 2, wide]);
  const at =
    (c) =>
    ([x, y]) => [c[0] + s * x, c[1] - s * y];

  {
    const p = at([135, 200]);
    parts.push(text([135, 32], "1. On board", { weight: 600, size: 16 }));
    parts.push(text([135, 54], "full length, standing still", { size: 13 }));
    for (const [face, color] of [
      [far, INK],
      [front, INK],
      [near, BLUE],
      [rear, RED],
    ])
      parts.push(path(face.map(p), color, 3));
    parts.push(text(p([0, 0.8]), "4 m"));
  }
  // In the city the picture is taken at the origin at time 0; a point x runs along
  // x/γ + β(t − now), and is seen where |place| = −t.
  const middle = [0, away];
  // Choose the box so that the middle of its near side is seen straight across.
  const shift = beta * Math.hypot(...middle);
  const now = ([x, y]) => [x / gamma + shift, away + y];
  const seen = (x) => {
    const [X, Y] = now(x);
    // |(X + βt, Y)| = −t
    const a = 1 - beta * beta;
    const t = (beta * X - Math.sqrt(beta * beta * X * X + a * (X * X + Y * Y))) / a;
    return [X + beta * t, Y];
  };
  {
    const p = at([350, 390]);
    parts.push(text([470, 32], "2. In the city, now", { weight: 600, size: 16 }));
    parts.push(text([470, 54], "contracted to 2.4 m", { size: 13 }));
    const q = (x) => {
      const [X, Y] = now(x);
      return p([X - shift + 3.2, Y]);
    };
    for (const [face, color] of [
      [far, INK],
      [front, INK],
      [near, BLUE],
      [rear, RED],
    ])
      parts.push(path(face.map(q), color, 3));
    const from = p([3.2 + 1.5, away + 1]);
    parts.push(
      arrow(from, [from[0] + 60, from[1]], INK, 2),
      text([from[0] + 28, from[1] - 12], "0.8 c"),
    );
  }
  {
    const p = at([800, 390]);
    parts.push(text([840, 32], "3. What you see", { weight: 600, size: 16 }));
    parts.push(text([840, 54], "each corner at its own moment", { size: 13 }));
    for (const x of [near[0], near[24], rear[24]])
      parts.push(line(p(seen(x)), p([0, 0]), FAINT, 1.5));
    for (const face of [far, front, near, rear])
      parts.push(
        path(
          face.map((x) => p(now(x))),
          GREY,
          1.5,
          DASH,
        ),
      );
    for (const [face, color] of [
      [far, INK],
      [front, INK],
      [near, BLUE],
      [rear, RED],
    ])
      parts.push(
        path(
          face.map((x) => p(seen(x))),
          color,
          3,
        ),
      );
    parts.push(
      dot(p([0, 0]), INK, 6),
      text([p([0, 0])[0] + 14, p([0, 0])[1] + 5], "your eye", { anchor: "start" }),
    );
    parts.push(
      text([p([shift, away])[0], p([0, away])[1] + 22], "where it is by now", {
        color: "#66727f",
        size: 13,
      }),
    );
  }
  parts.push(
    line([40, 330], [70, 330], BLUE, 3),
    text([80, 335], "side facing you", { anchor: "start", size: 13 }),
  );
  parts.push(
    line([40, 355], [70, 355], RED, 3),
    text([80, 360], "rear", { anchor: "start", size: 13 }),
  );
  save("rest-frame.svg", 1040, 420, "A box passing at 0.8 c: on board, now, and as seen", parts);
}

/** Directions of light, evenly spread at rest, for observers at three speeds. */
function aberration() {
  const parts = [];
  const R = 120;
  [0, 0.9, 0.99].forEach((beta, i) => {
    const c = [160 + 300 * i, 215];
    parts.push(text([c[0], 34], beta ? `${beta} c` : "at rest", { weight: 600, size: 16 }));
    for (let deg = -165; deg <= 180; deg += 15) {
      const a = (deg * Math.PI) / 180;
      const k = Math.sqrt((1 - beta) / (1 + beta));
      const seen = Math.abs(deg) === 180 ? Math.PI : 2 * Math.atan(k * Math.tan(a / 2));
      const tip = [c[0] + R * Math.sin(seen), c[1] - R * Math.cos(seen)];
      const side = Math.abs(deg) === 90;
      const color = side ? GREEN : Math.abs(deg) < 90 ? BLUE : RED;
      parts.push(line(tip, c, color, side ? 2.5 : 1.3), dot(tip, color, side ? 5 : 3.5));
    }
    parts.push(ring(c, R, FAINT, 1), dot(c, INK, 5));
    if (beta) parts.push(arrow([c[0], 82], [c[0], 50], INK, 2));
    const half = (Math.acos(beta) * 180) / Math.PI;
    parts.push(text([c[0], 372], `front half: ${half.toFixed(0)}° around ahead`));
  });
  parts.push(
    text([460, 404], "blue: from ahead · green: from exactly beside you · red: from behind", {
      size: 13,
      color: "#66727f",
    }),
  );
  save(
    "aberration.svg",
    920,
    420,
    "The same light rays for observers at rest, at 0.9 c and at 0.99 c",
    parts,
  );
}

projection();
quotient();
rays();
restFrame();
aberration();

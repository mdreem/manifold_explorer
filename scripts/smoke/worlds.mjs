// Opens every world of the built site in a headless browser and fails if one reports an error, stays
// blank, or stands still while a key is held. Run `npm run build` first, then `npm run smoke`, or
// `npm run smoke -- city closed` for some of them.
//
// Frames are drawn by hand (requestAnimationFrame is a queue), because the software graphics driver
// is slow: a few frames of each world are enough, at whatever speed they come.
import { chromium } from "playwright";
import { createServer, preview } from "vite";

const SIZE = { width: 320, height: 200 };
const WORKERS = 2;
/** Seconds between two frames, as the page sees them. */
const FRAME = 0.05;

/** Ids of all worlds, from the list that the site itself uses. */
async function worldIds() {
  const server = await createServer({ server: { middlewareMode: true }, logLevel: "error" });
  try {
    const { cases } = await server.ssrLoadModule("/src/cases/index.ts");
    return cases.map((c) => c.id);
  } finally {
    await server.close();
  }
}

/**
 * Runs in the page: makes frames wait until `drawFrames` is called, and reads the picture from the
 * texture that was drawn. Reading the canvas would need a browser that can also show it, which one
 * without a real graphics card often can not.
 */
function takeOverFrames() {
  let waiting = [];
  let now = 1000;
  window.requestAnimationFrame = (f) => waiting.push(f);

  let device;
  let texture;
  const context = GPUCanvasContext.prototype;
  const { configure, getCurrentTexture } = context;
  context.configure = function (c) {
    device = c.device;
    const usage = (c.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC;
    configure.call(this, { ...c, usage });
  };
  context.getCurrentTexture = function () {
    return (texture = getCurrentTexture.call(this));
  };

  /** Copies the picture; to be called before the browser takes the frame. */
  const copy = () => {
    const { width, height } = texture;
    const bytesPerRow = 256 * Math.ceil((4 * width) / 256);
    const usage = GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ;
    const buffer = device.createBuffer({ size: bytesPerRow * height, usage });
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture }, { buffer, bytesPerRow }, [width, height]);
    device.queue.submit([encoder.finish()]);
    return { buffer, width, height, bytesPerRow };
  };
  /** Every fourth pixel each way, as red, green and blue in some order. */
  const read = async ({ buffer, width, height, bytesPerRow }) => {
    await buffer.mapAsync(GPUMapMode.READ);
    const bytes = new Uint8Array(buffer.getMappedRange());
    const pixels = [];
    for (let y = 0; y < height; y += 4)
      for (let x = 0; x < width; x += 4) {
        const at = y * bytesPerRow + 4 * x;
        pixels.push(bytes[at], bytes[at + 1], bytes[at + 2]);
      }
    buffer.destroy();
    return pixels;
  };

  window.drawFrames = async (n, seconds) => {
    let picture;
    for (let i = 0; i < n; i++) {
      now += 1000 * seconds;
      texture = undefined;
      const due = waiting;
      waiting = [];
      for (const f of due) f(now);
      if (texture) picture = copy();
      await new Promise((done) => setTimeout(done));
      if (i < n - 1) picture?.buffer.destroy();
    }
    return picture ? read(picture) : [];
  };
}

/** Mean difference of two pictures, 0 to 255. */
const difference = (a, b) => a.reduce((sum, x, i) => sum + Math.abs(x - b[i]), 0) / a.length;
const colours = (p) =>
  new Set(p.map((x, i) => (i % 4 ? 0 : (x << 16) | (p[i + 1] << 8) | p[i + 2])));

async function check(browser, url, id) {
  const problems = [];
  const warnings = [];
  const page = await browser.newPage({ viewport: SIZE });
  page.on("console", (m) => {
    // The site has no icon, which browsers look for by themselves.
    if (m.location().url.endsWith("/favicon.ico")) return;
    if (m.type() === "error") problems.push(`console: ${m.text()}`);
    if (m.type() === "warning") warnings.push(`warning: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`exception: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(`status ${r.status()}: ${r.url()}`);
  });
  page.on("requestfailed", (r) => problems.push(`request failed: ${r.url()}`));
  try {
    await page.addInitScript(takeOverFrames);
    await page.goto(`${url}?dev#case=${id}`);
    const draw = (n) => page.evaluate(([n, dt]) => window.drawFrames(n, dt), [n, FRAME]);
    const running = () =>
      page.evaluate(() => {
        const id = (name) => document.getElementById(name);
        // The panel is filled when the world is there.
        return id("loading").hidden && id("panel").childElementCount > 0;
      });
    const deadline = Date.now() + 60_000;
    while (!(await running())) {
      if (Date.now() > deadline) throw new Error("does not start within a minute");
      await draw(1);
      await page.waitForTimeout(100);
    }
    // People and trees come in while the world is running.
    await page.waitForLoadState("networkidle");
    await page.keyboard.press("Escape");
    const before = await draw(3);
    // The test pattern has one colour, which W changes.
    if (id !== "test" && colours(before) < 3) problems.push("the picture is blank");
    await page.keyboard.down("w");
    const after = await draw(8);
    await page.keyboard.up("w");
    if (difference(before, after) < 0.05) problems.push("nothing moves while W is held");
  } catch (e) {
    problems.push(e.message);
  }
  await page.close();
  // Warnings do not fail a world, but they help to see why it failed.
  return problems.length > 0 ? [...problems, ...warnings] : [];
}

const all = await worldIds();
const wanted = process.argv.slice(2);
const unknown = wanted.filter((id) => !all.includes(id));
if (unknown.length > 0) throw new Error(`no such world: ${unknown.join(", ")}`);
const queue = wanted.length > 0 ? wanted : [...all];

const server = await preview({ preview: { port: 0 }, logLevel: "error" });
const browser = await chromium.launch({
  // The whole browser: the smaller one that Playwright takes for headless runs loses its
  // graphics process as soon as a page draws with WebGPU.
  channel: "chromium",
  args: [
    "--enable-unsafe-webgpu",
    "--enable-features=Vulkan",
    "--use-vulkan=swiftshader",
    "--use-angle=vulkan",
    "--disable-vulkan-surface",
  ],
});
let failed = 0;
async function work() {
  for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
    const begun = Date.now();
    const problems = await check(browser, server.resolvedUrls.local[0], id);
    const seconds = ((Date.now() - begun) / 1000).toFixed(1);
    console.log(`${problems.length > 0 ? "FAIL" : "ok  "} ${id} (${seconds} s)`);
    for (const p of new Set(problems)) console.log(`       ${p}`);
    if (problems.length > 0) failed++;
  }
}
await Promise.all(Array.from({ length: WORKERS }, work));
await browser.close();
await server.close();
if (failed > 0) {
  console.error(`${failed} of the worlds failed`);
  process.exit(1);
}
process.exit(0);

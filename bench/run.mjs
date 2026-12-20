// Shared pieces of the black-hole benchmark: a Vite server and headless Chromium with WebGPU
// (SwiftShader, so CPU-only: use it for relative timings, not absolute ones), PNG output and
// an image difference.
// Playwright is not a dependency of the app: point PLAYWRIGHT at an install if it is not global.
const { chromium } = await import(process.env.PLAYWRIGHT ?? "playwright");
import { createServer } from "vite";
import fs from "node:fs";
import zlib from "node:zlib";

export async function withBench(fn) {
  const server = await createServer({
    server: { port: 5199, hmr: false, watch: null },
    logLevel: "error",
  });
  await server.listen();
  const browser = await chromium.launch({
    args: [
      "--enable-unsafe-webgpu",
      "--enable-features=Vulkan",
      "--use-vulkan=swiftshader",
      "--use-angle=vulkan",
      "--disable-vulkan-surface",
    ],
  });
  const page = await browser.newPage();
  page.on("console", (m) => process.stderr.write(`[page] ${m.text()}\n`));
  await page.goto("http://localhost:5199/bench/bh.html");
  await page.waitForFunction(() => window.benchReady === true, null, { timeout: 60000 });
  try {
    return await fn(async (job) => {
      const shader = job.shaderFile ? fs.readFileSync(job.shaderFile, "utf8") : job.shader;
      const r = await page.evaluate((j) => window.runBench(j), { ...job, shader });
      r.pixels = Buffer.from(r.pixels, "base64");
      return r;
    }, page);
  } finally {
    await browser.close();
    await server.close();
  }
}

export function savePng(file, w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const crcT = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcT[n] = c >>> 0;
  }
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (t, d) => {
    const l = Buffer.alloc(4);
    l.writeUInt32BE(d.length);
    const td = Buffer.concat([Buffer.from(t), d]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([l, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  fs.writeFileSync(
    file,
    Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", ihdr),
      chunk("IDAT", zlib.deflateSync(raw)),
      chunk("IEND", Buffer.alloc(0)),
    ]),
  );
}

/** Image difference in sRGB 0..255: mean abs, and fraction of pixels off by more than 24 in any channel. */
export function diff(a, b) {
  let sum = 0,
    bad = 0,
    n = a.length / 4;
  for (let i = 0; i < a.length; i += 4) {
    let m = 0;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a[i + c] - b[i + c]);
      sum += d;
      if (d > m) m = d;
    }
    if (m > 24) bad++;
  }
  return { mae: sum / (3 * n), bad: bad / n };
}

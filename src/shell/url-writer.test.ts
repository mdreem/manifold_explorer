import { describe, expect, it } from "vitest";
import { UrlWriter, type UrlWriterEnv } from "./url-writer";

function fake() {
  let now = 0;
  let nextId = 1;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const replaced: { at: number; hash: string }[] = [];
  const pushed: string[] = [];
  const env: UrlWriterEnv = {
    now: () => now,
    replace: (hash) => replaced.push({ at: now, hash }),
    push: (hash) => pushed.push(hash),
    setTimeout: (fn, ms) => {
      timers.set(nextId, { at: now + ms, fn });
      return nextId++;
    },
    clearTimeout: (id) => void timers.delete(id),
  };
  const advance = (ms: number): void => {
    const end = now + ms;
    for (;;) {
      const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].fn();
    }
    now = end;
  };
  return { env, replaced, pushed, advance };
}

describe("UrlWriter", () => {
  it("writes a single change at once", () => {
    const f = fake();
    const w = new UrlWriter(400, f.env);
    w.replace(() => "#a");
    expect(f.replaced.map((r) => r.hash)).toEqual(["#a"]);
  });

  it("stays under Safari's 100 writes in 30 s through a change on every frame", () => {
    const f = fake();
    const w = new UrlWriter(400, f.env);
    let state = 0;
    // 60 s at 120 Hz, as a long slider drag or a chain of tour glides.
    for (let i = 0; i < 7200; i++) {
      state = i;
      w.replace(() => `#${state}`);
      f.advance(1000 / 120);
    }
    f.advance(1000);
    for (const start of [0, 10_000, 20_000, 30_000])
      expect(
        f.replaced.filter((r) => r.at >= start && r.at < start + 30_000).length,
      ).toBeLessThanOrEqual(76);
    // The last write carries the last state.
    expect(f.replaced.at(-1)!.hash).toBe("#7199");
  });

  it("asks for the link when it writes, not when the change came", () => {
    const f = fake();
    const w = new UrlWriter(400, f.env);
    let state = "a";
    w.replace(() => `#${state}`);
    w.replace(() => `#${state}`);
    state = "c";
    f.advance(400);
    expect(f.replaced.map((r) => r.hash)).toEqual(["#a", "#c"]);
  });

  it("pushes at once and drops a waiting replace", () => {
    const f = fake();
    const w = new UrlWriter(400, f.env);
    w.replace(() => "#a");
    w.replace(() => "#b");
    w.push("#world2");
    f.advance(1000);
    expect(f.pushed).toEqual(["#world2"]);
    expect(f.replaced.map((r) => r.hash)).toEqual(["#a"]);
  });

  it("replaces at once when asked to, and drops a waiting replace", () => {
    const f = fake();
    const w = new UrlWriter(400, f.env);
    w.replace(() => "#a");
    w.replace(() => "#b");
    w.replaceNow("#pose");
    f.advance(1000);
    expect(f.replaced.map((r) => r.hash)).toEqual(["#a", "#pose"]);
  });

  it("flushes a waiting link on demand, and writes nothing without a link", () => {
    const f = fake();
    const w = new UrlWriter(400, f.env);
    w.replace(() => "#a");
    w.replace(() => "#b");
    w.flush();
    expect(f.replaced.map((r) => r.hash)).toEqual(["#a", "#b"]);
    w.flush();
    f.advance(1000);
    w.replace(() => undefined);
    expect(f.replaced.length).toBe(2);
  });
});

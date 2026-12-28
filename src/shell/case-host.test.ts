import { describe, expect, it } from "vitest";
import type { Case, CaseContext, CaseEntry, KnobDef } from "./case";
import { CaseHost } from "./case-host";
import { encodePose } from "./url-state";

/** What the graphics card objects to since the scope was opened. */
let refused: string | undefined;
const device = {
  pushErrorScope: () => (refused = undefined),
  popErrorScope: async () => (refused === undefined ? null : { message: refused }),
};
const ctx = { gpu: { device }, settings: { reduceMotion: false } } as unknown as CaseContext;

class Fake implements Case {
  readonly knobs: readonly KnobDef[] = [];
  readonly about = { title: "", summary: "", tryThis: [] };
  readonly poseVersion = 2;
  disposed = false;
  updates = 0;
  pose = "";
  constructor(
    private readonly initDelay: Promise<void> = Promise.resolve(),
    private readonly fail = false,
  ) {}
  controls() {
    return { mode: "fly" as const, lines: [] };
  }
  async init(): Promise<void> {
    await this.initDelay;
    if (this.fail) throw new Error("no");
  }
  update(): void {
    this.updates++;
  }
  render(): void {}
  getPose(): string {
    return this.pose;
  }
  setPose(p: string): boolean {
    if (p === "bad") return false;
    this.pose = p;
    return true;
  }
  reset(): void {
    this.pose = "start";
  }
  dispose(): void {
    this.disposed = true;
  }
}

function entry(id: string, make: () => Fake): CaseEntry {
  return {
    id,
    title: id,
    group: { title: "", blurb: "" },
    blurb: "",
    mode: "fly",
    create: async () => make(),
  };
}

const host = () => new CaseHost(ctx, () => Promise.resolve());

describe("CaseHost", () => {
  it("loads, warms up and disposes the previous case", async () => {
    const h = host();
    const a = new Fake();
    const b = new Fake();
    await h.load(
      entry("a", () => a),
      () => ({}),
    );
    const r = await h.load(
      entry("b", () => b),
      () => ({}),
    );
    expect(r.kind).toBe("ready");
    expect(a.disposed).toBe(true);
    expect(b.updates).toBe(1);
    expect(h.running?.entry.id).toBe("b");
    expect(h.state.kind).toBe("ready");
  });

  it("fails a world whose pipeline the graphics card refuses, and keeps the old one", async () => {
    const h = host();
    const a = new Fake();
    const b = new Fake();
    b.init = async () => void (refused = "bad shader");
    await h.load(
      entry("a", () => a),
      () => ({}),
    );
    const r = await h.load(
      entry("b", () => b),
      () => ({}),
    );
    expect(r).toMatchObject({ kind: "failed", error: new Error("bad shader") });
    expect([a.disposed, b.disposed]).toEqual([false, true]);
    expect(h.running?.entry.id).toBe("a");
  });

  it("lets the latest load win and disposes the superseded one", async () => {
    const h = host();
    let release!: () => void;
    const slow = new Fake(new Promise((r) => (release = r)));
    const fast = new Fake();
    const first = h.load(
      entry("slow", () => slow),
      () => ({}),
    );
    const second = h.load(
      entry("fast", () => fast),
      () => ({}),
    );
    expect((await second).kind).toBe("ready");
    release();
    expect((await first).kind).toBe("superseded");
    expect(slow.disposed).toBe(true);
    expect(h.running?.entry.id).toBe("fast");
  });

  it("keeps the running case when the new one fails", async () => {
    const h = host();
    const a = new Fake();
    await h.load(
      entry("a", () => a),
      () => ({}),
    );
    const bad = new Fake(undefined, true);
    const r = await h.load(
      entry("bad", () => bad),
      () => ({}),
    );
    expect(r.kind).toBe("failed");
    expect(bad.disposed).toBe(true);
    expect(a.disposed).toBe(false);
    expect(h.running?.entry.id).toBe("a");
  });

  it("applies a pose of the right version after the warm-up", async () => {
    const h = host();
    const a = new Fake();
    const r = await h.load(
      entry("a", () => a),
      () => ({}),
      encodePose(2, "1_2_3"),
    );
    expect(r.kind === "ready" && r.poseOk).toBe(true);
    expect(a.pose).toBe("1_2_3");
    const b = new Fake();
    const old = await h.load(
      entry("b", () => b),
      () => ({}),
      encodePose(1, "1_2_3"),
    );
    expect(old.kind === "ready" && old.poseOk).toBe(false);
    const c = new Fake();
    const bad = await h.load(
      entry("c", () => c),
      () => ({}),
      encodePose(2, "bad"),
    );
    expect(bad.kind === "ready" && bad.poseOk).toBe(false);
  });

  it("restarts the running case in place, from its start, with new knobs and a pose", async () => {
    const h = host();
    const a = new Fake();
    await h.load(
      entry("a", () => a),
      () => ({ x: 1 }),
    );
    a.pose = "moved";
    const plain = h.restart(() => ({ x: 2 }));
    expect(plain.kind === "ready" && plain.poseOk).toBe(true);
    expect(a.pose).toBe("start");
    expect(h.running?.values).toEqual({ x: 2 });
    const posed = h.restart(() => ({ x: 3 }), encodePose(2, "1_2_3"));
    expect(posed.kind === "ready" && posed.poseOk).toBe(true);
    expect(a.pose).toBe("1_2_3");
    expect(h.running?.instance).toBe(a);
    expect(a.disposed).toBe(false);
  });

  it("lets a restart win over a load in flight", async () => {
    const h = host();
    await h.load(
      entry("a", () => new Fake()),
      () => ({}),
    );
    let release!: () => void;
    const slow = new Fake(new Promise<void>((r) => (release = r)));
    const pending = h.load(
      entry("b", () => slow),
      () => ({}),
    );
    h.restart(() => ({}));
    release();
    expect((await pending).kind).toBe("superseded");
    expect(h.running?.entry.id).toBe("a");
  });

  it("unloads: disposes the case and cancels a load in flight", async () => {
    const h = host();
    const a = new Fake();
    await h.load(
      entry("a", () => a),
      () => ({}),
    );
    let release!: () => void;
    const slow = new Fake(new Promise<void>((r) => (release = r)));
    const pending = h.load(
      entry("b", () => slow),
      () => ({}),
    );
    h.unload();
    expect(a.disposed).toBe(true);
    expect(h.running).toBeUndefined();
    expect(h.state.kind).toBe("idle");
    release();
    expect((await pending).kind).toBe("superseded");
    expect(slow.disposed).toBe(true);
  });
});

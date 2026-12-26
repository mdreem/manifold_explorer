import { describe, expect, it } from "vitest";
import { share } from "./shared";

/** A thing whose loading ends when we say so. */
function thing() {
  const log: string[] = [];
  let finish!: (fail?: boolean) => void;
  const load = (cancelled: () => boolean): Promise<string | undefined> => {
    log.push("load");
    return new Promise((done, reject) => {
      finish = (fail) =>
        fail ? reject(new Error("no")) : done(cancelled() ? undefined : "people");
    });
  };
  const free = (x: string): void => void log.push(`free ${x}`);
  return { log, load, free, finish: (fail?: boolean) => finish(fail) };
}
const settled = (): Promise<void> => new Promise((done) => setTimeout(done));

describe("shared things", () => {
  it("are loaded once and freed by the last user", async () => {
    const [gpu, t] = [{}, thing()];
    const a = share(gpu, "x", t.load, t.free);
    const b = share(gpu, "x", t.load, t.free);
    t.finish();
    expect(await Promise.all([a.ready, b.ready])).toEqual(["people", "people"]);
    a.release();
    a.release();
    await settled();
    expect(t.log).toEqual(["load"]);
    b.release();
    await settled();
    expect(t.log).toEqual(["load", "free people"]);
  });

  it("are loaded afresh after everyone has left", async () => {
    const [gpu, t] = [{}, thing()];
    const a = share(gpu, "x", t.load, t.free);
    a.release();
    const finishFirst = t.finish;
    finishFirst();
    expect(await a.ready).toBeUndefined();
    const b = share(gpu, "x", t.load, t.free);
    t.finish();
    expect(await b.ready).toBe("people");
    expect(t.log).toEqual(["load", "load"]);
  });

  it("are tried again after a failure", async () => {
    const [gpu, t] = [{}, thing()];
    const a = share(gpu, "x", t.load, t.free);
    t.finish(true);
    await expect(a.ready).rejects.toThrow("no");
    const b = share(gpu, "x", t.load, t.free);
    t.finish();
    expect(await b.ready).toBe("people");
    // The failed one takes nothing away from its successor.
    a.release();
    await settled();
    expect(t.log).toEqual(["load", "load"]);
  });

  it("belong to one graphics card each", () => {
    const t = thing();
    share({}, "x", t.load, t.free);
    share({}, "x", t.load, t.free);
    expect(t.log).toEqual(["load", "load"]);
  });
});

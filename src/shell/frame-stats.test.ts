import { describe, expect, it } from "vitest";
import { FrameStats } from "./frame-stats";

describe("FrameStats", () => {
  it("has nothing to say before the first frame or after clear", () => {
    const s = new FrameStats();
    expect(s.summary()).toBeUndefined();
    s.add(0.01, 0.002);
    s.clear();
    expect(s.summary()).toBeUndefined();
  });

  it("summarises mean, 95th percentile and worst frame", () => {
    const s = new FrameStats();
    for (let i = 0; i < 94; i++) s.add(0.01, 0.002);
    for (let i = 0; i < 5; i++) s.add(0.02, 0.004);
    s.add(0.05, 0.03);
    const r = s.summary()!;
    expect(r.frames).toBe(100);
    expect(r.seconds).toBeCloseTo(1.09, 9);
    expect(r.fps).toBeCloseTo(100 / 1.09, 6);
    expect(r.meanMs).toBeCloseTo(10.9, 6);
    expect(r.p95Ms).toBeCloseTo(20, 9);
    expect(r.worstMs).toBeCloseTo(50, 9);
    expect(r.cpuMeanMs).toBeCloseTo(2.38, 6);
    expect(r.cpuP95Ms).toBeCloseTo(4, 9);
  });

  it("forgets frames older than the window, and keeps one longer than it", () => {
    const s = new FrameStats(1);
    s.add(0.5, 0.1);
    for (let i = 0; i < 8; i++) s.add(0.125, 0.001);
    expect(s.summary()!.frames).toBe(8);
    expect(s.summary()!.worstMs).toBeCloseTo(125, 9);
    expect(s.summary()!.cpuMeanMs).toBeCloseTo(1, 9);
    s.add(3, 0.2);
    expect(s.summary()!.frames).toBe(1);
    expect(s.summary()!.meanMs).toBeCloseTo(3000, 6);
  });

  it("gives the GPU time of the same seconds, and how coarsely the pictures were drawn", () => {
    const s = new FrameStats(1);
    s.add(0.5, 0.1, 0.25);
    s.addGpu(80);
    expect(s.summary()!.shareLeast).toBe(0.25);
    for (let i = 0; i < 8; i++) {
      s.add(0.125, 0.001, i % 2 ? 1 : 0.5);
      if (i % 2) s.addGpu(i);
    }
    expect(s.summary()!.gpu).toEqual({ meanMs: 4, p95Ms: 7, worstMs: 7 });
    expect(s.summary()!.shareMean).toBeCloseTo(0.75, 9);
    expect(s.summary()!.shareLeast).toBe(0.5);
    s.clear();
    s.add(0.1, 0.001);
    expect(s.summary()!.gpu).toBeUndefined();
  });
});

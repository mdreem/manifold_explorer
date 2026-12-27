import { afterEach, describe, expect, it, vi } from "vitest";
import { storage } from "./storage";

describe("storage", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("keeps values in memory when localStorage throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("SecurityError");
      },
    };
    vi.stubGlobal("localStorage", blocked);
    expect(() => storage.set("k", "v")).not.toThrow();
    expect(storage.get("k")).toBe("v");
    expect(storage.get("missing")).toBeNull();
  });
  it("prefers what a full store refused over the old value in it", () => {
    let full = false;
    const store = new Map([["full", "old"]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (full) throw new Error("QuotaExceededError");
        store.set(k, v);
      },
    });
    full = true;
    storage.set("full", "new");
    expect(storage.get("full")).toBe("new");
    full = false;
    storage.set("full", "newer");
    // Written by another tab: nothing is held back here any more.
    store.set("full", "elsewhere");
    expect(storage.get("full")).toBe("elsewhere");
  });
});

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
});

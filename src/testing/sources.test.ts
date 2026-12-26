import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** Every file below `folder` whose name ends in one of these. */
const files = (folder: string, ...ends: string[]): string[] =>
  readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((f) => ends.some((e) => f.endsWith(e)))
    .map((f) => join(folder, f));
const read = (file: string): string => readFileSync(file, "utf8");
const SOURCES = read("docs/sources.md");

/** The surname and year of what the code cites: "Pu et al. 2016", "Page & Thorne (1974)". */
const CITED =
  /(\p{Lu}[\p{L}-]+)(?:,? (?:\p{Lu}\.|\p{Lu}[\p{L}-]+|von|and|&|et|al\.),?)*[ \n/*]+\(?((?:19|20)\d\d)\b/gu;

describe("docs/sources.md", () => {
  it("lists every paper that the code cites", () => {
    const rows = SOURCES.split("\n");
    const missing = files("src", ".ts", ".wgsl")
      .filter((f) => !f.endsWith(".test.ts"))
      .flatMap((f) =>
        [...read(f).matchAll(CITED)]
          .filter(([, name, year]) => !rows.some((r) => r.includes(name) && r.includes(year)))
          .map(([text]) => `${f}: ${text}`),
      );
    expect(missing).toEqual([]);
  });

  it("lists every arXiv number in the code", () => {
    const numbers = files("src", ".ts", ".wgsl").flatMap((f) =>
      [...read(f).matchAll(/arXiv:(\d{4}\.\d{4,5})/g)].map((m) => m[1]),
    );
    expect(numbers.length).toBeGreaterThan(5);
    expect(numbers.filter((n) => !SOURCES.includes(n))).toEqual([]);
  });

  it("lists every library", () => {
    const { dependencies, devDependencies } = JSON.parse(read("package.json")) as Record<
      string,
      Record<string, string>
    >;
    const names = Object.keys({ ...dependencies, ...devDependencies });
    expect(names.filter((n) => !SOURCES.includes(`\`${n}\``))).toEqual([]);
  });

  it("has every entry that the pages link to", () => {
    const missing = files("docs", ".md").flatMap((f) =>
      [...read(f).matchAll(/sources\.md#([\w-]+)/g)]
        .map((m) => m[1])
        .filter((id) => id !== "assets" && id !== "estimated-numbers")
        .filter((id) => !SOURCES.includes(`<a id="${id}">`))
        .map((id) => `${f}: ${id}`),
    );
    expect(missing).toEqual([]);
  });
});

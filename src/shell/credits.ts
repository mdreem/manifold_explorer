/** Third-party work the page shows, credited in the gallery and on a world's About card. */
export interface Credit {
  readonly what: string;
  readonly name: string;
  readonly url: string;
  readonly terms: string;
}

export const ROCKETBOX: Credit = {
  what: "People",
  name: "Microsoft Rocketbox",
  url: "https://github.com/microsoft/Microsoft-Rocketbox",
  terms: "© 2020 Microsoft, MIT licence",
};

export const EZ_TREE: Credit = {
  what: "Leaf and bark photos",
  name: "EZ-Tree",
  url: "https://github.com/dgreenheck/ez-tree",
  terms: "© 2024 Daniel Greenheck, MIT licence",
};

/** "People: Microsoft Rocketbox (© …)", with the name linked. */
export function creditLine(credits: readonly Credit[]): HTMLElement {
  const p = document.createElement("p");
  p.className = "credits";
  credits.forEach((c, i) => {
    const a = document.createElement("a");
    a.href = c.url;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = c.name;
    p.append(`${i ? " · " : ""}${c.what}: `, a, ` (${c.terms})`);
  });
  return p;
}

/** Third-party work the page shows, credited in the gallery and on a world's About card. */
export interface Credit {
  readonly what: string;
  readonly name: string;
  readonly url: string;
  readonly terms: string;
  /** For licences that want a link to their text. */
  readonly licence?: { readonly name: string; readonly url: string };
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

export const BLUE_MARBLE: Credit = {
  what: "Planet maps",
  name: "NASA Blue Marble",
  url: "https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/",
  terms: "NASA Earth Observatory, public domain; prepared by three-globe",
};

export const HIPPARCOS: Credit = {
  what: "Real stars",
  name: "Hipparcos catalogue",
  url: "https://www.cosmos.esa.int/web/hipparcos/catalogues",
  terms: "Credit: ESA; converted by this project from d3-celestial",
  licence: {
    name: "CC BY-NC 3.0 IGO, non-commercial use only",
    url: "https://creativecommons.org/licenses/by-nc/3.0/igo/",
  },
};

function link({ name, url }: { readonly name: string; readonly url: string }): HTMLElement {
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = name;
  return a;
}

/** "People: Microsoft Rocketbox (© …)", with the name linked. */
export function creditLine(credits: readonly Credit[]): HTMLElement {
  const p = document.createElement("p");
  p.className = "credits";
  credits.forEach((c, i) => {
    p.append(`${i ? " · " : ""}${c.what}: `, link(c), ` (${c.terms}`);
    if (c.licence) p.append("; ", link(c.licence));
    p.append(")");
  });
  return p;
}

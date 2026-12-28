import type { CaseEntry, StartView, WorldClass } from "./case";

/** One world with its starting views. */
export interface CatalogueWorld {
  readonly entry: CaseEntry;
  readonly views: readonly StartView[];
}

/** Worlds that stand together: those of one subclass, or a whole class that has none. */
export interface CataloguePart {
  readonly subclass?: WorldClass;
  readonly worlds: readonly CatalogueWorld[];
}

/** One class of worlds, a section of the gallery. */
export interface CatalogueSection {
  readonly group: WorldClass;
  readonly parts: readonly CataloguePart[];
}

/** The items under each key, with the keys in the order in which they first appear. */
function groupBy<K, T>(items: readonly T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

/**
 * The worlds by class and subclass, each with its own starting views. Classes and subclasses come
 * in the order in which the worlds first name them, and worlds and views keep their order.
 * Developer worlds are listed only with `dev`.
 */
export function catalogue(
  cases: readonly CaseEntry[],
  views: readonly StartView[],
  dev: boolean,
): CatalogueSection[] {
  const worlds = cases
    .filter((c) => dev || !c.dev)
    .map((entry) => ({ entry, views: views.filter((v) => v.caseId === entry.id) }));
  const classes = groupBy(worlds, (w) => w.entry.group.parent ?? w.entry.group);
  return [...classes].map(([group, members]) => ({
    group,
    parts: [...groupBy(members, (w) => w.entry.group)].map(([g, part]) => ({
      subclass: g === group ? undefined : g,
      worlds: part,
    })),
  }));
}

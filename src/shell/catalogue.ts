import type { CaseEntry, StartView, WorldClass } from "./case";

/** One world with its starting views. */
export interface CatalogueWorld {
  readonly entry: CaseEntry;
  readonly views: readonly StartView[];
}

/** One class of worlds, a section of the gallery. */
export interface CatalogueSection {
  readonly group: WorldClass;
  readonly worlds: readonly CatalogueWorld[];
}

/**
 * The worlds by class, each with its own starting views. Classes come in the order in which the
 * worlds first name them, and worlds and views keep their order. Developer worlds are listed only
 * with `dev`.
 */
export function catalogue(
  cases: readonly CaseEntry[],
  views: readonly StartView[],
  dev: boolean,
): CatalogueSection[] {
  const sections = new Map<WorldClass, CatalogueWorld[]>();
  for (const entry of cases) {
    if (entry.dev && !dev) continue;
    const world = { entry, views: views.filter((v) => v.caseId === entry.id) };
    const worlds = sections.get(entry.group);
    if (worlds) worlds.push(world);
    else sections.set(entry.group, [world]);
  }
  return [...sections].map(([group, worlds]) => ({ group, worlds }));
}

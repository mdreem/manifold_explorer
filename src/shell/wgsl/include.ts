/**
 * A tiny WGSL include mechanism. WGSL has no preprocessor, so shared snippets are plain
 * strings registered under a name and spliced in where a line reads `#include "name"`.
 * Each snippet is included at most once per shader, and includes may nest.
 */
export type SnippetLibrary = Readonly<Record<string, string>>;

const INCLUDE = /^[ \t]*#include\s+"([^"]+)"[ \t]*$/gm;

export function resolveIncludes(source: string, library: SnippetLibrary): string {
  const seen = new Set<string>();
  const expand = (src: string, stack: string[]): string =>
    src.replace(INCLUDE, (_line, name: string) => {
      if (stack.includes(name))
        throw new Error(`WGSL include cycle: ${[...stack, name].join(" -> ")}`);
      const snippet = library[name];
      if (snippet === undefined) throw new Error(`Unknown WGSL include "${name}"`);
      if (seen.has(name)) return `// (already included: ${name})`;
      seen.add(name);
      return `// begin include: ${name}\n${expand(snippet, [...stack, name])}\n// end include: ${name}`;
    });
  return expand(source, []);
}

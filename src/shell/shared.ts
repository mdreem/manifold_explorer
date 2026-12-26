/**
 * Things that several worlds need and that are costly to load: each is there once, for as long as
 * some world uses it. The shell opens the next world before it closes the last one, so what both
 * need stays loaded in between, and side by side they use the same.
 */

/** A world's share in such a thing. */
export interface Lease<T> {
  /** Undefined if everyone gave it back before it had loaded. */
  readonly ready: Promise<T | undefined>;
  /** Gives it back. The last one to do so frees it. */
  release(): void;
}

interface Held {
  users: number;
  readonly ready: Promise<unknown>;
}

const pools = new WeakMap<object, Map<string, Held>>();

/**
 * Takes a share in the thing called `key` that belongs to `owner` (the graphics card), and loads it
 * if nobody has it. `load` may ask `cancelled` before costly work and return undefined then. What
 * failed to load is tried again the next time.
 */
export function share<T>(
  owner: object,
  key: string,
  load: (cancelled: () => boolean) => Promise<T | undefined>,
  free: (thing: T) => void,
): Lease<T> {
  let pool = pools.get(owner);
  if (!pool) pools.set(owner, (pool = new Map()));
  const forget = (h: Held): void => {
    if (pool.get(key) === h) pool.delete(key);
  };
  let held = pool.get(key);
  if (!held) {
    const made: Held = { users: 0, ready: load(() => made.users === 0) };
    // Whoever holds a lease hears of a failure through `ready`.
    made.ready.catch(() => forget(made));
    pool.set(key, (held = made));
  }
  const mine = held;
  mine.users++;
  let released = false;
  return {
    ready: mine.ready as Promise<T | undefined>,
    release: () => {
      if (released) return;
      released = true;
      if (--mine.users > 0) return;
      forget(mine);
      mine.ready.then(
        (thing) => {
          if (thing !== undefined) free(thing as T);
        },
        () => {},
      );
    },
  };
}

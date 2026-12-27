/**
 * localStorage that never throws: storage-blocked browsers (cookies off, some private modes)
 * throw on access, and a full store throws on writing only. What could not be written is kept in
 * memory for this page's lifetime, and wins over an older value in the store.
 */
const memory = new Map<string, string>();

export const storage = {
  get(key: string): string | null {
    const unsaved = memory.get(key);
    if (unsaved !== undefined) return unsaved;
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },
};

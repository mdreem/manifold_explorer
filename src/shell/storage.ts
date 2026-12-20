/**
 * localStorage that never throws: storage-blocked browsers (cookies off, some private modes)
 * throw on access, so every read and write falls back to memory for this page's lifetime.
 */
const memory = new Map<string, string>();

export const storage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  set(key: string, value: string): void {
    memory.set(key, value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Kept in memory only.
    }
  },
};

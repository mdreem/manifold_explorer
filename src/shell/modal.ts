/** Parts that must stay reachable or be read out while a dialog is open. */
const ALWAYS_LIVE = ["error", "loading", "notice"];

/**
 * Makes `root` the only part of the page that can be used, and closes it with Escape wherever the
 * focus is. `inert` takes everything else out of the tab order, so Tab stays in the dialog without
 * counting its focusable elements. Returns the function that gives the page back.
 *
 * The browser's own `<dialog>` does the same, but it also swallows the keys with which the view
 * closes its cards (W, G, I).
 */
export function openModal(root: HTMLElement, onEscape: () => void): () => void {
  const rest = [...document.body.children].filter(
    (e): e is HTMLElement =>
      e instanceof HTMLElement && e !== root && !e.inert && !ALWAYS_LIVE.includes(e.id),
  );
  for (const e of rest) e.inert = true;
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape") onEscape();
  };
  window.addEventListener("keydown", onKey);
  return () => {
    for (const e of rest) e.inert = false;
    window.removeEventListener("keydown", onKey);
  };
}

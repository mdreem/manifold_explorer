/** What one pane's label shows, and where the pane is on screen (CSS pixels). */
export interface PaneLabel {
  readonly title: string;
  readonly status: string;
  readonly rect: readonly [number, number, number, number];
}

/**
 * The name tags over split-screen panes. The first pane's tag says the panel sets it; the
 * second has "⇄ Swap" (so the panel sets that world instead) and "✕" (back to one world).
 */
export class PaneLabels {
  private tags: { root: HTMLElement; title: HTMLElement; status: HTMLElement }[] = [];

  constructor(
    private readonly root: HTMLElement,
    actions: { swap: () => void; close: () => void },
  ) {
    for (let i = 0; i < 2; i++) {
      const tag = document.createElement("div");
      tag.className = "pane-tag";
      const title = document.createElement("span");
      title.className = "pane-title";
      const status = document.createElement("span");
      status.className = "pane-status";
      tag.append(title, status);
      if (i === 0) {
        const note = document.createElement("span");
        note.className = "pane-note";
        note.textContent = "panel";
        note.title = "The panel's knobs set this world";
        tag.prepend(note);
      } else {
        const button = (text: string, label: string, run: () => void): HTMLButtonElement => {
          const b = document.createElement("button");
          b.type = "button";
          b.textContent = text;
          b.title = label;
          b.setAttribute("aria-label", label);
          b.addEventListener("click", () => {
            b.blur();
            run();
          });
          return b;
        };
        tag.append(
          button("⇄ Swap", "Swap sides: the panel then sets this world", actions.swap),
          button("✕", "Back to one world", actions.close),
        );
      }
      root.append(tag);
      this.tags.push({ root: tag, title, status });
    }
    root.hidden = true;
  }

  /**
   * Places the tags where nothing else sits: side by side, low in each pane, above the
   * status line; stacked, on either side of the seam in the middle of the screen.
   */
  update(panes: readonly PaneLabel[]): void {
    this.root.hidden = false;
    const columns = panes.length > 1 && panes[1].rect[1] === panes[0].rect[1];
    this.tags.forEach((t, i) => {
      const p = panes[i];
      t.root.hidden = !p;
      if (!p) return;
      const [x, y, w, h] = p.rect;
      const below = !columns && i > 0;
      t.root.style.left = `${x + w / 2}px`;
      t.root.style.top = `${below ? y + 8 : y + h - (columns ? 96 : 8)}px`;
      t.root.style.transform = below ? "translate(-50%, 0)" : "translate(-50%, -100%)";
      if (t.title.textContent !== p.title) t.title.textContent = p.title;
      if (t.status.textContent !== p.status) t.status.textContent = p.status;
      t.status.hidden = p.status === "";
    });
  }

  hide(): void {
    this.root.hidden = true;
  }
}

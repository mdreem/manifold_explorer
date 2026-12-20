import type { BladeApi } from "@tweakpane/core";
import { type FolderApi, Pane } from "tweakpane";
import type { KnobDef, KnobValues } from "./case";
import { saveSettings, settings } from "./settings";

const DEV_FOLDER = "Developer";

/**
 * Tweakpane panel generated from a case's knob list. Edits the `values` object in place and
 * reports every change, so the shell can write the URL.
 */
export class KnobPanel {
  private pane: Pane;
  private readonly controls: { def: KnobDef; api: BladeApi; marks?: HTMLElement }[] = [];
  private readonly folders = new Map<string, FolderApi>();

  constructor(
    container: HTMLElement,
    title: string,
    caseOptions: Record<string, string>,
    currentCase: string,
    defs: readonly KnobDef[],
    readonly values: KnobValues,
    handlers: {
      onCase: (id: string) => void;
      onChange: () => void;
      onButton: (key: string) => void;
      /** The case can go back to its start: adds "Back to start (R)". */
      onReset?: () => void;
      onAbout: () => void;
      onCopyLink: () => void;
      onGallery: () => void;
      onBenchmark?: () => void;
      onDiagram?: () => void;
      /** The "Show frame rate" developer toggle; `showFps` is its current state. */
      onFps: (on: boolean) => void;
      showFps: boolean;
      /** Start folded to the title bar (narrow screens). */
      collapsed?: boolean;
    },
  ) {
    this.pane = new Pane({ container, title, expanded: !handlers.collapsed });
    // After picking from a dropdown, give the keyboard back to the view, so W/A/S/D fly
    // instead of choosing an entry by its first letter.
    container.addEventListener("change", () => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    });
    const caseHolder = { case: currentCase };
    this.pane
      .addBinding(caseHolder, "case", { label: "World", options: caseOptions })
      .on("change", (e) => handlers.onCase(e.value));
    this.pane.addButton({ title: "Choose a world… (G)" }).on("click", handlers.onGallery);
    this.pane.addButton({ title: "About this world (I)" }).on("click", handlers.onAbout);
    if (handlers.onDiagram) {
      this.pane.addButton({ title: "Map (M)" }).on("click", handlers.onDiagram);
    }
    this.pane.addButton({ title: "Copy link to this view (L)" }).on("click", handlers.onCopyLink);
    if (handlers.onReset) {
      this.pane.addButton({ title: "Back to start (R)" }).on("click", handlers.onReset);
    }
    this.pane.addBlade({ view: "separator" });

    const changed = (d: KnobDef) => () => {
      if (d.kind === "select" && d.presets && !this.applying) {
        const preset = d.presets[values[d.key] as string];
        if (preset) {
          Object.assign(values, preset);
          // Show the new values without re-firing every binding's change handler.
          this.applying = true;
          this.pane.refresh();
          this.applying = false;
        }
      }
      this.updateVisibility();
      handlers.onChange();
    };
    for (const d of defs) {
      let parent: FolderApi | Pane = this.pane;
      const folder = d.dev ? DEV_FOLDER : d.folder;
      if (folder) {
        let f = this.folders.get(folder);
        if (!f) {
          f = this.pane.addFolder({ title: folder, expanded: false });
          this.folders.set(folder, f);
        }
        parent = f;
      }
      let api: BladeApi;
      switch (d.kind) {
        case "number":
          api = parent
            .addBinding(values, d.key, { label: d.label, min: d.min, max: d.max, step: d.step })
            .on("change", changed(d));
          break;
        case "boolean":
        case "color":
          api = parent.addBinding(values, d.key, { label: d.label }).on("change", changed(d));
          break;
        case "select":
          api = parent
            .addBinding(values, d.key, { label: d.label, options: d.options })
            .on("change", changed(d));
          break;
        case "button": {
          api = parent.addButton({ title: d.label }).on("click", () => handlers.onButton(d.key));
          break;
        }
      }
      const element = api.element;
      if (d.hint) {
        element.title = d.hint;
        element.classList.add("knob-hint");
      }
      if (d.primary) element.classList.add("knob-primary");
      let marks: HTMLElement | undefined;
      if (d.kind === "number" && d.marks) {
        marks = document.createElement("div");
        marks.className = "knob-marks";
        for (const m of d.marks) {
          const b = document.createElement("button");
          b.textContent = m.label;
          b.title = `${d.label} = ${m.value}`;
          b.addEventListener("click", () => {
            values[d.key] = m.value;
            this.pane.refresh();
            this.updateVisibility();
            handlers.onChange();
          });
          marks.append(b);
        }
        // Inside the value cell, under the slider: Tweakpane owns the order of its rows.
        (element.querySelector(".tp-lblv_v") ?? element).append(marks);
      }
      this.controls.push({ def: d, api, marks });
    }

    // The viewer's own preferences, the same in every world.
    const prefs = this.pane.addFolder({ title: "Settings", expanded: false });
    prefs
      .addBinding(settings, "lookSensitivity", {
        label: "Look sensitivity",
        min: 0.2,
        max: 3,
        step: 0.05,
      })
      .on("change", saveSettings);
    prefs
      .addBinding(settings, "invertY", { label: "Invert look up/down" })
      .on("change", saveSettings);
    prefs
      .addBinding(settings, "reduceMotion", { label: "Reduce motion" })
      .on("change", saveSettings);

    // Developer tools last, collapsed: frame rate, benchmark view, plus any `dev` knobs above.
    let dev = this.folders.get(DEV_FOLDER);
    if (!dev) {
      dev = this.pane.addFolder({ title: DEV_FOLDER, expanded: false });
      this.folders.set(DEV_FOLDER, dev);
    }
    const fpsHolder = { fps: handlers.showFps };
    dev
      .addBinding(fpsHolder, "fps", { label: "Show frame rate" })
      .on("change", (e) => handlers.onFps(e.value));
    if (handlers.onBenchmark) {
      dev.addButton({ title: "Benchmark view (B)" }).on("click", handlers.onBenchmark);
    }
    this.updateVisibility();
  }

  /** Shows values changed from outside the panel (a pasted link, a reset). */
  refresh(): void {
    this.applying = true;
    this.pane.refresh();
    this.applying = false;
    this.updateVisibility();
  }

  private applying = false;

  /** Hides knobs that do not apply to the current values, and folders left empty. */
  private updateVisibility(): void {
    const shown = new Map<string, boolean>();
    for (const { def, api, marks } of this.controls) {
      const visible = def.visible ? def.visible(this.values) : true;
      api.hidden = !visible;
      if (marks) marks.hidden = !visible;
      if (def.folder) shown.set(def.folder, (shown.get(def.folder) ?? false) || visible);
    }
    for (const [name, folder] of this.folders) {
      folder.hidden = name !== DEV_FOLDER && !shown.get(name);
    }
  }

  dispose(): void {
    this.pane.dispose();
  }
}

import type { BindingApi, BladeApi } from "@tweakpane/core";
import { type FolderApi, Pane } from "tweakpane";
import type { KnobDef, KnobValues, StartView } from "./case";
import { saveSettings, settings } from "./settings";

const DEV_FOLDER = "Developer";
const ADVANCED_FOLDER = "Advanced";

/**
 * Tweakpane panel generated from a case's knob list. Edits the `values` object in place and
 * reports every change, so the shell can write the URL.
 */
export class KnobPanel {
  private pane: Pane;
  /** The container outlives this panel, so its listeners must go with it. */
  private readonly listeners = new AbortController();
  private readonly controls: {
    def: KnobDef;
    api: BladeApi;
    /** The folder the knob landed in, explicit or the implicit "Advanced". */
    folder?: string;
    marks?: HTMLElement;
    /** Shows the name and hint that suit the current values. */
    rename?: () => void;
  }[] = [];
  private readonly folders = new Map<string, FolderApi>();
  /** Folders that open by themselves when they come into view. */
  private readonly opening = new Set<string>();

  constructor(
    container: HTMLElement,
    title: string,
    defs: readonly KnobDef[],
    readonly values: KnobValues,
    handlers: {
      onChange: () => void;
      onButton: (key: string) => void;
      onBenchmark?: () => void;
      /** The "Show frame rate" developer toggle; `showFps` is its current state. */
      onFps: (on: boolean) => void;
      showFps: boolean;
      /** Start folded to the title bar (narrow screens). */
      collapsed?: boolean;
      /** Places to start from in this world, as buttons at the top. */
      views: readonly StartView[];
      onView: (params: Record<string, string>) => void;
    },
  ) {
    this.pane = new Pane({ container, title, expanded: !handlers.collapsed });
    // After picking from a dropdown, give the keyboard back to the view, so W/A/S/D fly
    // instead of choosing an entry by its first letter.
    // Not after a key: somebody who steps through the entries with the arrows wants to go on.
    let byPointer = false;
    const { signal } = this.listeners;
    container.addEventListener("pointerdown", () => (byPointer = true), { signal, capture: true });
    container.addEventListener("keydown", () => (byPointer = false), { signal, capture: true });
    container.addEventListener(
      "change",
      () => {
        if (byPointer && document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
      },
      { signal },
    );
    if (handlers.views.length) this.addViews(handlers.views, handlers.onView);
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
      // Only the primary knob and the few marked basic stay at the top; the rest wait in
      // "Advanced", so the knob that matters stands out.
      const secondary = !d.primary && !d.basic && d.kind !== "button";
      const folder = d.dev ? DEV_FOLDER : (d.folder ?? (secondary ? ADVANCED_FOLDER : undefined));
      if (folder) {
        let f = this.folders.get(folder);
        if (!f) {
          f = this.pane.addFolder({ title: folder, expanded: d.open === true });
          this.folders.set(folder, f);
          if (d.open) this.opening.add(folder);
        }
        parent = f;
      }
      let api: BladeApi | BindingApi;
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
      let hintLine: HTMLElement | undefined;
      if (d.hint || d.naming) {
        // The hint shows as a line under the row while it is hovered or focused (a title
        // tooltip is slow, and touch and keyboard users never see it).
        element.classList.add("knob-hint");
        const line = document.createElement("div");
        line.className = "knob-hint-line";
        line.textContent = d.hint ?? "";
        line.hidden = true;
        line.id = `hint-${d.key}`;
        element.querySelector("input,select,button")?.setAttribute("aria-describedby", line.id);
        element.append(line);
        hintLine = line;
        const show = (on: boolean) => () => (line.hidden = !on);
        element.addEventListener("mouseenter", show(true));
        element.addEventListener("mouseleave", show(false));
        element.addEventListener("focusin", show(true));
        element.addEventListener("focusout", show(false));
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
      const naming = d.naming;
      const rename =
        naming &&
        (() => {
          const { label, hint } = naming(values);
          if ("label" in api) api.label = label;
          if (hintLine) hintLine.textContent = hint;
        });
      this.controls.push({ def: d, api, folder, marks, rename });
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

  /** One button per starting view, after one for the world's own start with default knobs. */
  private addViews(
    views: readonly StartView[],
    onView: (params: Record<string, string>) => void,
  ): void {
    const folder = this.pane.addFolder({ title: "Start from" });
    const row = document.createElement("div");
    row.className = "knob-marks knob-views";
    const standard = {
      title: "Standard",
      blurb: "The usual start, all settings back.",
      params: {},
    };
    for (const v of [standard, ...views]) {
      const b = document.createElement("button");
      b.textContent = v.title;
      b.title = v.blurb;
      b.addEventListener("click", () => {
        // The keyboard goes back to the view, so Space jumps instead of pressing this again.
        b.blur();
        onView(v.params);
      });
      row.append(b);
    }
    (folder.element.querySelector(".tp-fldv_c") ?? folder.element).append(row);
  }

  /** Whether the panel was open before it was folded for a tour. */
  private wasOpen?: boolean;

  /** Folds the panel to its title, or puts it back as it was. The viewer can still open it. */
  fold(on: boolean): void {
    if (on === (this.wasOpen !== undefined)) return;
    if (on) {
      this.wasOpen = this.pane.expanded;
      this.pane.expanded = false;
    } else {
      this.pane.expanded ||= this.wasOpen!;
      this.wasOpen = undefined;
    }
  }

  /** Shows values changed from outside the panel (a pasted link, a reset). */
  refresh(): void {
    this.applying = true;
    this.pane.refresh();
    this.applying = false;
    this.updateVisibility();
  }

  private applying = false;

  /** Hides knobs that do not apply to the current values, and folders left empty; renames knobs. */
  private updateVisibility(): void {
    const shown = new Map<string, boolean>();
    for (const { def, api, folder, marks, rename } of this.controls) {
      rename?.();
      const visible = def.visible ? def.visible(this.values) : true;
      api.hidden = !visible;
      if (marks) marks.hidden = !visible;
      // Count the folder the knob actually sits in: knobs without one land in "Advanced",
      // which would otherwise always look empty and be hidden.
      if (folder) shown.set(folder, (shown.get(folder) ?? false) || visible);
    }
    for (const [name, folder] of this.folders) {
      const hidden = name !== DEV_FOLDER && !shown.get(name);
      if (folder.hidden && !hidden && this.opening.has(name)) folder.expanded = true;
      folder.hidden = hidden;
    }
  }

  dispose(): void {
    this.listeners.abort();
    this.pane.dispose();
  }
}

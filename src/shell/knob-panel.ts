import type { BladeApi } from "@tweakpane/core";
import { type FolderApi, Pane } from "tweakpane";
import type { KnobDef, KnobValues } from "./case";

/**
 * Tweakpane panel generated from a case's knob list. Edits the `values` object in place and
 * reports every change, so the shell can write the URL.
 */
export class KnobPanel {
  private pane: Pane;
  private readonly controls: { def: KnobDef; api: BladeApi }[] = [];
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
      onBenchmark?: () => void;
      onDiagram?: () => void;
    },
  ) {
    this.pane = new Pane({ container, title });
    const caseHolder = { case: currentCase };
    this.pane
      .addBinding(caseHolder, "case", { label: "Case", options: caseOptions })
      .on("change", (e) => handlers.onCase(e.value));
    if (handlers.onBenchmark) {
      this.pane.addButton({ title: "Benchmark view (B)" }).on("click", handlers.onBenchmark);
    }
    if (handlers.onDiagram) {
      this.pane.addButton({ title: "Diagram (M)" }).on("click", handlers.onDiagram);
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
      if (d.folder) {
        let f = this.folders.get(d.folder);
        if (!f) {
          f = this.pane.addFolder({ title: d.folder, expanded: false });
          this.folders.set(d.folder, f);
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
        case "button":
          api = parent.addButton({ title: d.label }).on("click", () => handlers.onButton(d.key));
          break;
      }
      this.controls.push({ def: d, api });
    }
    this.updateVisibility();
  }

  private applying = false;

  /** Hides knobs that do not apply to the current values, and folders left empty. */
  private updateVisibility(): void {
    const shown = new Map<string, boolean>();
    for (const { def, api } of this.controls) {
      const visible = def.visible ? def.visible(this.values) : true;
      api.hidden = !visible;
      if (def.folder) shown.set(def.folder, (shown.get(def.folder) ?? false) || visible);
    }
    for (const [name, folder] of this.folders) folder.hidden = !shown.get(name);
  }

  dispose(): void {
    this.pane.dispose();
  }
}

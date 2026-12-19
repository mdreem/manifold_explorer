import { Pane } from "tweakpane";
import type { KnobDef, KnobValues } from "./case";

/**
 * Tweakpane panel generated from a case's knob list. Edits the `values` object in place and
 * reports every change, so the shell can write the URL.
 */
export class KnobPanel {
  private pane: Pane;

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
    this.pane.addBlade({ view: "separator" });

    for (const d of defs) {
      switch (d.kind) {
        case "number":
          this.pane
            .addBinding(values, d.key, { label: d.label, min: d.min, max: d.max, step: d.step })
            .on("change", handlers.onChange);
          break;
        case "boolean":
        case "color":
          this.pane.addBinding(values, d.key, { label: d.label }).on("change", handlers.onChange);
          break;
        case "select":
          this.pane
            .addBinding(values, d.key, { label: d.label, options: d.options })
            .on("change", handlers.onChange);
          break;
        case "button":
          this.pane.addButton({ title: d.label }).on("click", () => handlers.onButton(d.key));
          break;
      }
    }
  }

  dispose(): void {
    this.pane.dispose();
  }
}

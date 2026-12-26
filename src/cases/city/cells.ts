import { type Box, boxRound, solidsOf } from "../../city/horizon";
import { type Block, type Placed, planBlock } from "../../city/plan";
import { PITCH } from "../../city/street";

/** Eight kinds of tree (see src/scenery/scenery.ts). */
const TREE_KINDS = 8;
/** No tree is higher (m), and nothing stands higher on a roof. */
const TREE_TOP = 20;
const ON_THE_ROOF = 6;

/** A block with what it takes up and what it hides. */
export interface Cell {
  readonly i: number;
  readonly j: number;
  readonly block: Block;
  readonly box: Box;
  readonly solids: readonly Box[];
}

/** The blocks of the city, each planned when it is first asked for. */
export class Cells {
  private readonly cells = new Map<string, Cell>();

  at(i: number, j: number): Cell {
    const key = `${i},${j}`;
    let cell = this.cells.get(key);
    if (!cell) {
      if (this.cells.size > 2000) this.cells.clear();
      const block = planBlock(i, j, TREE_KINDS);
      const solids = solidsOf(block);
      const top = Math.max(TREE_TOP, ...solids.map((b) => b.top + ON_THE_ROOF));
      const box = boxRound(...block.centre, PITCH / 2, top);
      this.cells.set(key, (cell = { i, j, block, box, solids }));
    }
    return cell;
  }
}

/** The traffic signal on corner q of block (i, j). */
export function signalAt(i: number, j: number, q: number): Placed {
  const [co, si] = [Math.cos((q * Math.PI) / 2), Math.sin((q * Math.PI) / 2)];
  const [x, z] = [7, 9.8];
  const [ox, oz] = [co * x + si * z, -si * x + co * z];
  const at = [(i - 0.5 * Math.sign(ox)) * PITCH + ox, (j - 0.5 * Math.sign(oz)) * PITCH + oz];
  return { at: [at[0], at[1]], turn: q, tint: [1, 1, 1] };
}

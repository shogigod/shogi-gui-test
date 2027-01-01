// Graphical book tree layout for the book panel: a left-to-right
// figure anchored at the current position. Column 1 lists every
// candidate of the current position; column n+1 stacks the reply
// blocks of column n's candidates in order (the first candidate's
// replies on top, then the second's, and so on), so the whole
// registered subtree unfolds. A candidate that transposes to an
// already drawn position (合流) becomes an edge joining the drawn node
// instead of a repeated subtree. Pure computation: the App maps boxes
// and edges to positioned views.
import type { BookLang } from "./bookLangs";
import type { BookNode, BookTree } from "./book";

export interface TreeBox {
  id: string;
  // Column 0 is the anchor position; 1.. the candidate columns.
  column: number;
  // Layout row; internal nodes center on their children, so blocks of
  // sibling subtrees stack in candidate order.
  row: number;
  // Moves from the game root; empty for the anchor box.
  path: string[];
  label: string;
  // Reached by the entry's first candidate (the preference best).
  best: boolean;
  // Entry key, or "" for a frontier move without candidates.
  key: string;
}

export interface TreeEdge {
  fromId: string;
  toId: string;
  best: boolean;
  // A transposition edge joining an already drawn node.
  merge: boolean;
  // Caption for merge edges: the target's first-visit path.
  caption: string;
}

export interface BookTreeLayout {
  boxes: TreeBox[];
  edges: TreeEdge[];
  columns: number;
  rows: number;
}

// Lay out the tree that grows from the anchor position. Entries not
// reachable from it (deliberate orphans kept for transposition
// matches) are not part of the figure. When the anchor is not a book
// entry, nothing is laid out.
export function layoutBookTree(
  tree: BookTree,
  anchorKey: string,
  anchorPath: string[],
  lang: BookLang,
): BookTreeLayout | null {
  const anchor = tree.nodesByKey.get(anchorKey);
  if (anchor === undefined) return null;
  const boxes: TreeBox[] = [];
  const edges: TreeEdge[] = [];
  const placed = new Map<string, string>();
  const firstPathName = new Map<string, string>();
  let nextRow = 0;
  let counter = 0;
  const newId = (): string => `b${counter++}`;
  const rootPrefix = tree.roots[0] !== undefined ? `${tree.roots[0].name[lang]} ` : "";
  const stripped = (name: string): string =>
    name.startsWith(rootPrefix) ? name.slice(rootPrefix.length) : name;

  const place = (
    node: BookNode,
    column: number,
    path: string[],
    label: string,
    best: boolean,
  ): string => {
    const id = newId();
    const box: TreeBox = { id, column, row: 0, path, label, best, key: node.key };
    boxes.push(box);
    // Row rule: the parent takes the row of its first newly placed
    // child, so the main line (first candidates) runs straight along
    // the top row and the default view shows it. A candidate that only
    // merges contributes no row; a parent of merges alone takes a
    // fresh row below everything placed so far.
    const childRows: { row: number; fresh: boolean }[] = [];
    node.candidates.forEach((candidate, index) => {
      const bestEdge = index === 0;
      const nextPath = [...path, candidate.move.usi];
      const child = tree.nodesByKey.get(candidate.childKey);
      if (child === undefined) {
        // Frontier move: the position after it has no candidates.
        const id2 = newId();
        const row = nextRow++;
        boxes.push({
          id: id2,
          column: column + 1,
          row,
          path: nextPath,
          label: candidate.text[lang],
          best: bestEdge,
          key: "",
        });
        childRows.push({ row, fresh: true });
        edges.push({ fromId: id, toId: id2, best: bestEdge, merge: false, caption: "" });
        return;
      }
      const existing = placed.get(child.key);
      if (existing !== undefined) {
        // 合流: join the already drawn node.
        edges.push({
          fromId: id,
          toId: existing,
          best: bestEdge,
          merge: true,
          caption: stripped(firstPathName.get(child.key) ?? ""),
        });
        childRows.push({
          row: boxes.find((candidate2) => candidate2.id === existing)!.row,
          fresh: false,
        });
        return;
      }
      firstPathName.set(child.key, stripped(child.name[lang]));
      const childId = place(child, column + 1, nextPath, candidate.text[lang], bestEdge);
      placed.set(child.key, childId);
      childRows.push({
        row: boxes.find((candidate2) => candidate2.id === childId)!.row,
        fresh: true,
      });
      edges.push({ fromId: id, toId: childId, best: bestEdge, merge: false, caption: "" });
    });
    const firstFresh = childRows.find((child) => child.fresh);
    box.row = firstFresh !== undefined ? firstFresh.row : nextRow++;
    return id;
  };

  place(anchor, 0, anchorPath, stripped(anchor.name[lang]), false);
  return {
    boxes,
    edges,
    columns: boxes.reduce((max, box) => Math.max(max, box.column + 1), 0),
    rows: nextRow,
  };
}

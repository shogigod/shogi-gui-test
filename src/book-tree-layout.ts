// Graphical book tree layout for the book panel: a left-to-right
// figure anchored at the current position. Each column lists the
// positions at that ply in book order: column 1 is every candidate of
// the anchor stacked vertically; column 2 stacks the replies of
// column 1's first move, then the replies of its second move, and so
// on. Ordering each column by the candidate-index path from the anchor
// keeps the best line (index 0 at every step) on row 0, so the default
// top-left view shows the full best line running horizontally.
//
// Positions reached by transposition are drawn once (at their first
// placement); later moves that reach them become merge edges joining
// the existing box. Pure computation: the App maps boxes and edges to
// positioned views.
import type { BookLang } from "./bookLangs";
import type { BookNode, BookTree } from "./book";

export interface TreeBox {
  id: string;
  // Column 0 is the anchor position; 1.. the candidate columns.
  column: number;
  // Index within the column; the best line sits on row 0.
  row: number;
  // Moves from the game root; empty for the anchor box.
  path: string[];
  label: string;
  // Reached by the entry's first candidate (the preference best).
  best: boolean;
  // Entry key, or "" for a frontier move without candidates.
  key: string;
  // Leaf of the displayed tree: no outgoing connector (a book endpoint).
  terminal: boolean;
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
  // Number of rows in the tallest column.
  rows: number;
}

interface Draft {
  id: string;
  node: BookNode | null;
  column: number;
  path: string[];
  label: string;
  best: boolean;
  key: string;
  // Candidate indices from the anchor; orders boxes within a column.
  order: number[];
}

// Compare two candidate-index paths lexicographically.
function compareOrder(a: number[], b: number[]): number {
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) return (a[i] ?? 0) - (b[i] ?? 0);
  }
  return a.length - b.length;
}

// Lay out the tree that grows from the anchor position. Entries not
// reachable from it (deliberate orphans kept for transposition matches)
// are not part of the figure. When the anchor is not a book entry,
// nothing is laid out.
export function layoutBookTree(
  tree: BookTree,
  anchorKey: string,
  anchorPath: string[],
  lang: BookLang,
): BookTreeLayout | null {
  const anchor = tree.nodesByKey.get(anchorKey);
  if (anchor === undefined) return null;

  const rootPrefix = tree.roots[0] !== undefined ? `${tree.roots[0].name[lang]} ` : "";
  const stripped = (name: string): string =>
    name.startsWith(rootPrefix) ? name.slice(rootPrefix.length) : name;

  const drafts: Draft[] = [];
  const edges: TreeEdge[] = [];
  // First placement of each entry key, for transposition joins.
  const placed = new Map<string, { id: string; name: string }>();
  let counter = 0;
  const newId = (): string => `b${counter++}`;

  const rootId = newId();
  drafts.push({
    id: rootId,
    node: anchor,
    column: 0,
    path: anchorPath,
    label: stripped(anchor.name[lang]),
    best: false,
    key: anchor.key,
    order: [],
  });
  placed.set(anchor.key, { id: rootId, name: stripped(anchor.name[lang]) });

  // Collect every reachable box depth-first, visiting candidates in
  // book order so the best line (index 0 at every step) claims each
  // transposition node's path and caption. Column ordering is fixed
  // afterwards from the candidate-index paths.
  const visit = (parent: Draft): void => {
    const node = parent.node;
    if (node === null) return;
    node.candidates.forEach((candidate, index) => {
      const bestEdge = index === 0;
      const path = [...parent.path, candidate.move.usi];
      const order = [...parent.order, index];
      const child = tree.nodesByKey.get(candidate.childKey);
      if (child === undefined) {
        // Frontier move: the position after it has no candidates.
        const id = newId();
        drafts.push({
          id,
          node: null,
          column: parent.column + 1,
          path,
          label: candidate.text[lang],
          best: bestEdge,
          key: "",
          order,
        });
        edges.push({ fromId: parent.id, toId: id, best: bestEdge, merge: false, caption: "" });
        return;
      }
      const existing = placed.get(child.key);
      if (existing !== undefined) {
        // 合流: join the already drawn node.
        edges.push({
          fromId: parent.id,
          toId: existing.id,
          best: bestEdge,
          merge: true,
          caption: existing.name,
        });
        return;
      }
      const id = newId();
      const draft: Draft = {
        id,
        node: child,
        column: parent.column + 1,
        path,
        label: candidate.text[lang],
        best: bestEdge,
        key: child.key,
        order,
      };
      drafts.push(draft);
      placed.set(child.key, { id, name: stripped(child.name[lang]) });
      edges.push({ fromId: parent.id, toId: id, best: bestEdge, merge: false, caption: "" });
      visit(draft);
    });
  };
  visit(drafts[0]!);

  // Group by column and order each column by its candidate-index path.
  const byColumn = new Map<number, Draft[]>();
  for (const draft of drafts) {
    const list = byColumn.get(draft.column) ?? [];
    list.push(draft);
    byColumn.set(draft.column, list);
  }
  const boxes: TreeBox[] = [];
  let rows = 0;
  const columns = byColumn.size;
  for (const [column, list] of [...byColumn.entries()].sort((a, b) => a[0] - b[0])) {
    list.sort((a, b) => compareOrder(a.order, b.order));
    list.forEach((draft, row) => {
      boxes.push({
        id: draft.id,
        column,
        row,
        path: draft.path,
        label: draft.label,
        best: draft.best,
        key: draft.key,
        terminal: false,
      });
    });
    rows = Math.max(rows, list.length);
  }

  // The anchor box ("開始局面" / the current position name) is omitted
  // from the figure: the first visible column is its candidate list.
  // Edges leaving the anchor go with it, and the remaining columns
  // shift one step left.
  const visibleEdges = edges.filter((edge) => edge.fromId !== rootId);
  // Boxes with no outgoing connector are book endpoints (frontier leaves
  // or entries whose candidates were all removed): dim them slightly.
  const outgoing = new Set(visibleEdges.map((edge) => edge.fromId));
  const visibleBoxes = boxes
    .filter((box) => box.id !== rootId)
    .map((box) => ({
      ...box,
      column: box.column - 1,
      terminal: !outgoing.has(box.id),
    }));
  return {
    boxes: visibleBoxes,
    edges: visibleEdges,
    columns: Math.max(0, columns - 1),
    rows,
  };
}

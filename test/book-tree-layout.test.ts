// Book tree layout tests: expectations from the tree shape of the
// registered moves (shogi rules), never from implementation output.
import { describe, expect, it } from "vitest";
import { parseBookDb, buildBookTree } from "../src/book";
import { layoutBookTree } from "../src/book-tree-layout";

const HEADER = "#YANEURAOU-DB2016 1.00";
const STARTPOS = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";
const AFTER_7G7F = "lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w - 2";
const AFTER_2G2F = "lnsgkgsnl/1r5b1/ppppppppp/9/9/7P1/PPPPPPP1P/1B5R1/LNSGKGSNL w - 2";
const AFTER_7G7F_3C3D = "lnsgkgsnl/1r5b1/pppppp1pp/6p2/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL b - 3";
const AFTER_2G2F_3C3D = "lnsgkgsnl/1r5b1/pppppp1pp/6p2/9/7P1/PPPPPPP1P/1B5R1/LNSGKGSNL b - 3";
// Both ☗7六歩 ☖3四歩 ☗2六歩 and ☗2六歩 ☖3四歩 ☗7六歩 reach this
// position: 合流.
const MERGED = "lnsgkgsnl/1r5b1/pppppp1pp/6p2/9/2P4P1/PP1PPPP1P/1B5R1/LNSGKGSNL w - 4";

function sample() {
  const parsed = parseBookDb(
    [
      HEADER,
      `sfen ${STARTPOS}`,
      "7g7f none none none",
      "2g2f none none none",
      `sfen ${AFTER_7G7F}`,
      "3c3d none none none",
      `sfen ${AFTER_2G2F}`,
      "3c3d none none none",
      `sfen ${AFTER_7G7F_3C3D}`,
      "2g2f none none none",
      `sfen ${AFTER_2G2F_3C3D}`,
      "7g7f none none none",
      `sfen ${MERGED}`,
      "2f2e none none none",
    ].join("\n"),
  );
  if (!parsed.ok) throw new Error(parsed.error);
  return buildBookTree(parsed.book);
}

describe("layoutBookTree", () => {
  it("lays out nothing when the anchor is not a book entry", () => {
    expect(layoutBookTree(sample(), "bogus", [], "ja")).toBeNull();
  });

  it("unfolds the whole subtree with merge edges for transpositions", () => {
    const tree = sample();
    const layout = layoutBookTree(tree, tree.roots[0]!.key, [], "ja");
    expect(layout).not.toBeNull();
    if (layout === null) return;
    // The anchor box is omitted: two replies, two third moves, the
    // merged position, and the frontier move = six boxes. The two
    // anchor edges are omitted too; the second order's last move joins
    // the already drawn merged node, leaving five edges.
    expect(layout.boxes.length).toBe(6);
    expect(layout.edges.length).toBe(5);
    const merges = layout.edges.filter((edge) => edge.merge);
    expect(merges.length).toBe(1);
    expect(merges[0]!.caption).toBe("☗7六歩 ☖3四歩 ☗2六歩");
  });

  it("runs the main line straight along the top row", () => {
    const tree = sample();
    const layout = layoutBookTree(tree, tree.roots[0]!.key, [], "ja");
    if (layout === null) return;
    const byPath = new Map(layout.boxes.map((box) => [box.path.join(" "), box]));
    // The anchor box is omitted; the best line still runs along row 0.
    expect(byPath.get("7g7f")!.row).toBe(0);
    expect(byPath.get("7g7f 3c3d")!.row).toBe(0);
    expect(byPath.get("7g7f 3c3d 2g2f")!.row).toBe(0);
    expect(byPath.get("7g7f 3c3d 2g2f 2f2e")!.row).toBe(0);
    // The second order's subtree stacks below the main line.
    expect(byPath.get("2g2f")!.row).toBe(1);
    expect(layout.rows).toBe(2);
    expect(layout.columns).toBe(4);
  });

  it("re-anchors at a mid-book position", () => {
    const tree = sample();
    const after = tree.nodesByKey.get(
      tree.roots[0]!.candidates.find((candidate) => candidate.move.usi === "7g7f")!.childKey,
    )!;
    const layout = layoutBookTree(tree, after.key, ["7g7f"], "ja");
    expect(layout).not.toBeNull();
    if (layout === null) return;
    // The anchor (☗7六歩) is omitted; its single reply and the subtree
    // remain: three boxes across three columns.
    expect(layout.boxes.length).toBe(3);
    expect(layout.boxes[0]!.label).toBe("☖3四歩");
    expect(layout.columns).toBe(3);
  });
});

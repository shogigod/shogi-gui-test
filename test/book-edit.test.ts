// Book editor operation tests: expectations from shogi rules (the
// position after each move) and the DB2016 format definition, never
// from implementation output.
import { describe, expect, it } from "vitest";
import { parseBookDb, serializeBook } from "../src/book";
import { addBookLine, moveBookCandidate, removeBookCandidate } from "../src/book-edit";

const HEADER = "#YANEURAOU-DB2016 1.00";
const STARTPOS = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";
const AFTER_7G7F = "lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w - 2";
const AFTER_2G2F = "lnsgkgsnl/1r5b1/ppppppppp/9/9/7P1/PPPPPPP1P/1B5R1/LNSGKGSNL w - 2";
const AFTER_7G7F_3C3D = "lnsgkgsnl/1r5b1/pppppp1pp/6p2/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL b - 3";
const AFTER_2G2F_3C3D = "lnsgkgsnl/1r5b1/pppppp1pp/6p2/9/7P1/PPPPPPP1P/1B5R1/LNSGKGSNL b - 3";
// Both move orders of the two independent pawn advances reach this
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
  return parsed.book;
}

const keyOf = (sfen: string): string => sfen.replace(/ \d+$/, "");

function entryKeys(book: ReturnType<typeof sample>): string[] {
  return book.entries.map((entry) => keyOf(entry.sfen));
}

describe("addBookLine", () => {
  it("appends only the missing links of a played path", () => {
    const base = sample();
    // ☗7六歩 ☖3四歩 ☗2六歩 is fully registered already.
    const next = addBookLine(base, ["7g7f", "3c3d", "2g2f"]);
    expect(entryKeys(next)).toEqual(entryKeys(base));
    const root = next.byKey.get(keyOf(STARTPOS))!;
    expect(root.moves.map((move) => move.usi)).toEqual(["7g7f", "2g2f"]);
  });

  it("extends the book along a new line and leaves the leaf implicit", () => {
    const base = sample();
    // ☗7六歩 ☖8四歩 ☗2六歩: the middle position does not exist yet.
    const next = addBookLine(base, ["7g7f", "8c8d", "2g2f"]);
    expect(next.entries.length).toBe(base.entries.length + 1);
    const middle = next.entries.find((entry) =>
      entry.sfen.startsWith("lnsgkgsnl/1r5b1/p1ppppppp/1p7/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL b"),
    )!;
    expect(middle.moves.map((move) => move.usi)).toEqual(["2g2f"]);
    const added = middle.moves[0]!;
    expect(added.score).toBeNull();
    expect(added.depth).toBeNull();
    expect(added.count).toBeNull();
    // The position after ☗2六歩 has no candidates, so no entry exists.
    expect(next.entries.some((entry) => entry.sfen.includes("p1ppppppp/1p7/9/2P4P1"))).toBe(false);
  });

  it("keeps existing candidates in place and appends new ones", () => {
    const base = sample();
    const next = addBookLine(base, ["2g2f", "8c8d"]);
    const root = next.byKey.get(keyOf(STARTPOS))!;
    expect(root.moves.map((move) => move.usi)).toEqual(["7g7f", "2g2f"]);
    const after = next.byKey.get(keyOf(AFTER_2G2F))!;
    expect(after.moves.map((move) => move.usi)).toEqual(["3c3d", "8c8d"]);
  });

  it("returns the same book for an empty path", () => {
    const base = sample();
    expect(addBookLine(base, [])).toBe(base);
  });
});

describe("removeBookCandidate", () => {
  it("link-only deletion keeps the child position as a deliberate orphan", () => {
    const base = sample();
    const startKey = keyOf(STARTPOS);
    const next = removeBookCandidate(base, startKey, "7g7f", false);
    expect(entryKeys(next)).toEqual(entryKeys(base));
    const root = next.byKey.get(startKey)!;
    expect(root.moves.map((move) => move.usi)).toEqual(["2g2f"]);
  });

  it("deletion with positions drops the subtree but keeps merged positions", () => {
    const base = sample();
    const startKey = keyOf(STARTPOS);
    const next = removeBookCandidate(base, startKey, "7g7f", true);
    // The ☖3四歩 subtree under ☗7六歩 is gone; the merged position
    // survives through ☗2六歩 ☖3四歩 ☗7六歩.
    expect(entryKeys(next)).toEqual([
      keyOf(STARTPOS),
      keyOf(AFTER_2G2F),
      keyOf(AFTER_2G2F_3C3D),
      keyOf(MERGED),
    ]);
    expect(next.byKey.get(startKey)!.moves.map((move) => move.usi)).toEqual(["2g2f"]);
  });
});

describe("moveBookCandidate", () => {
  it("reorders the preference order", () => {
    const base = sample();
    const startKey = keyOf(STARTPOS);
    const next = moveBookCandidate(base, startKey, "2g2f", -1);
    expect(next.byKey.get(startKey)!.moves.map((move) => move.usi)).toEqual(["2g2f", "7g7f"]);
  });

  it("does nothing at the edges or for a missing move", () => {
    const base = sample();
    const startKey = keyOf(STARTPOS);
    expect(moveBookCandidate(base, startKey, "7g7f", -1).byKey.get(startKey)!.moves).toEqual(
      base.byKey.get(startKey)!.moves,
    );
    expect(moveBookCandidate(base, startKey, "9i9h", 1).entries.length).toBe(base.entries.length);
  });
});

describe("serializeBook", () => {
  it("round-trips through the parser without inventing values", () => {
    const base = sample();
    const text = serializeBook(base);
    expect(text).not.toMatch(/ $/m);
    const reparsed = parseBookDb(text);
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    expect(reparsed.book.entries.length).toBe(base.entries.length);
    for (const entry of base.entries) {
      const other = reparsed.book.byKey.get(entry.key)!;
      expect(other.moves).toEqual(entry.moves);
    }
  });

  it("writes normalized plies and the none form", () => {
    const base = sample();
    const text = serializeBook(base);
    const lines = text.split("\n");
    expect(lines[0]).toBe(HEADER);
    expect(lines).toContain(`sfen ${keyOf(STARTPOS)} 1`);
    expect(lines).toContain("7g7f none none none");
    // Entries sort by normalized SFEN.
    const sfenLines = lines.filter((line) => line.startsWith("sfen "));
    expect([...sfenLines].sort()).toEqual(sfenLines);
  });

  it("keeps numeric reply-less moves in the canonical four-token form", () => {
    // A numeric four-token line must not gain a stray "none" reply column
    // on export: that would produce a five-token line the project
    // validator rejects.
    const parsed = parseBookDb(
      [HEADER, `sfen ${STARTPOS}`, "7g7f 30000 20 1", "2g2f 0 20 1"].join("\n"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const text = serializeBook(parsed.book);
    expect(text).toContain("7g7f 30000 20 1");
    expect(text).toContain("2g2f 0 20 1");
    for (const line of text.split("\n")) {
      if (line.startsWith("sfen ") || line.startsWith("#") || line === "") continue;
      expect(line.split(/\s+/).length).toBe(4);
    }
    const reparsed = parseBookDb(text);
    expect(reparsed.ok).toBe(true);
    if (!reparsed.ok) return;
    const root = reparsed.book.byKey.get(keyOf(STARTPOS))!;
    expect(root.moves[0]).toMatchObject({
      usi: "7g7f",
      score: 30000,
      depth: 20,
      count: 1,
      reply: null,
    });
  });

  it("skips entries without candidates", () => {
    const base = sample();
    const startKey = keyOf(STARTPOS);
    const emptied = removeBookCandidate(
      removeBookCandidate(base, startKey, "7g7f", false),
      startKey,
      "2g2f",
      false,
    );
    const text = serializeBook(emptied);
    expect(parseBookDb(text).ok).toBe(true);
    expect(text).not.toContain(keyOf(STARTPOS));
  });
});

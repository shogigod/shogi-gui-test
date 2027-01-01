// Formal book (*.db) parser tests: expectations from the YaneuraOu
// DB2016 format definition, never from implementation output.
import { describe, expect, it } from "vitest";
import { parseBookDb } from "../src/book";

const HEADER = "#YANEURAOU-DB2016 1.00";
const STARTPOS = "lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1";
const AFTER_PAWN = "lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w - 2";

describe("book header", () => {
  it("requires the DB2016 header line first", () => {
    expect(parseBookDb("").ok).toBe(false);
    expect(parseBookDb("sfen x").ok).toBe(false);
    const parsed = parseBookDb(`${HEADER}\n`);
    expect(parsed.ok).toBe(false); // header alone: no positions at all
    if (parsed.ok) return;
    expect(parsed.error).toContain("no positions in book");
  });

  it("accepts meta lines such as # NOE between entries", () => {
    const text = [
      HEADER,
      "# NOE:2",
      `sfen ${STARTPOS}`,
      "7g7f 3c3d 0 32 2",
      "# NOE:2",
      `sfen ${AFTER_PAWN}`,
      "3c3d none 10 24 1",
    ].join("\n");
    const parsed = parseBookDb(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.book.entries.length).toBe(2);
  });
});

describe("book entries", () => {
  it("parses five-token move lines with replies", () => {
    const parsed = parseBookDb(
      [HEADER, `sfen ${STARTPOS}`, "7g7f 3c3d 0 32 2", "2g2f none -10 24 1"].join("\n"),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const [entry] = parsed.book.entries;
    expect(entry!.moves).toEqual([
      { usi: "7g7f", reply: "3c3d", score: 0, depth: 32, count: 2 },
      { usi: "2g2f", reply: null, score: -10, depth: 24, count: 1 },
    ]);
  });

  it("parses the reply-less four-token form", () => {
    const parsed = parseBookDb([HEADER, `sfen ${STARTPOS}`, "7g7f 0 32 1000"].join("\n"));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.book.entries[0]!.moves).toEqual([
      { usi: "7g7f", reply: null, score: 0, depth: 32, count: 1000 },
    ]);
  });

  it("keys entries by canonical position, not raw spelling", () => {
    // The same position with and without the trailing ply must merge
    // into one key, so a duplicate is rejected.
    const withPly = `${HEADER}\nsfen ${STARTPOS}\n7g7f 0 32 1\n`;
    const withoutPly = `${HEADER}\nsfen ${STARTPOS.replace(/ 1$/, "")}\n7g7f 0 32 1\n`;
    const parsed = parseBookDb(`${withPly}${withoutPly.replace(HEADER + "\n", "")}`);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error).toContain("duplicate position");
    expect(parseBookDb(withoutPly).ok).toBe(true);
  });

  it("rejects malformed lines", () => {
    expect(parseBookDb(`${HEADER}\nhello world\n`).ok).toBe(false);
    expect(parseBookDb(`${HEADER}\n7g7f 0 32 1\n`).ok).toBe(false);
    expect(parseBookDb(`${HEADER}\nsfen ${STARTPOS}\n9x9x 0 32 1\n`).ok).toBe(false);
    expect(parseBookDb(`${HEADER}\nsfen ${STARTPOS}\n7g7f x y z\n`).ok).toBe(false);
  });
});

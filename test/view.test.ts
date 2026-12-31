// Formal tests for board orientation mapping.
// Expectations come from board geometry, not implementation output.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  displayFiles,
  displayRanks,
  displaySquares,
  farColor,
  handDifferences,
  handSurplus,
  pieceUpsideDown,
} from "../src/view";
import { idx, initialPosition, squareName, type Position } from "../src/shogi";

describe("display squares", () => {
  it("sente viewpoint renders 9一 first and 1九 last", () => {
    const squares = displaySquares("sente");
    expect(squareName(squares[0])).toBe("9一");
    expect(squareName(squares[80])).toBe("1九");
  });
  it("gote viewpoint is the 180-degree rotation", () => {
    const squares = displaySquares("gote");
    expect(squareName(squares[0])).toBe("1九");
    expect(squareName(squares[80])).toBe("9一");
    // Center 5五 stays in the middle under rotation.
    expect(squares[40]).toBe(idx(4, 4));
  });
  it("both viewpoints are permutations, gote reversing sente", () => {
    for (const orientation of ["sente", "gote"] as const) {
      expect([...displaySquares(orientation)].sort((a, b) => a - b)).toEqual(
        Array.from({ length: 81 }, (_, i) => i),
      );
    }
    expect(displaySquares("gote")).toEqual([...displaySquares("sente")].reverse());
  });
  it("rotating any square twice returns it", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 80 }), (square) => {
        expect(80 - (80 - square)).toBe(square);
        expect(displaySquares("gote")[80 - square]).toBe(square);
      }),
    );
  });
});

describe("coordinates and piece direction", () => {
  it("files run 9..1 for sente and 1..9 for gote", () => {
    expect(displayFiles("sente")).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1]);
    expect(displayFiles("gote")).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  it("ranks run 一..九 for sente and 九..一 for gote", () => {
    expect(displayRanks("sente")).toEqual(["一", "二", "三", "四", "五", "六", "七", "八", "九"]);
    expect(displayRanks("gote")).toEqual(["九", "八", "七", "六", "五", "四", "三", "二", "一"]);
  });
  it("far side and upside-down pieces swap with viewpoint", () => {
    expect(farColor("sente")).toBe("gote");
    expect(farColor("gote")).toBe("sente");
    expect(pieceUpsideDown("gote", "sente")).toBe(true);
    expect(pieceUpsideDown("sente", "sente")).toBe(false);
    expect(pieceUpsideDown("sente", "gote")).toBe(true);
    expect(pieceUpsideDown("gote", "gote")).toBe(false);
  });
});

describe("hand differences", () => {
  // Position with the given hands and an empty board.
  const withHands = (
    sente: Position["hands"]["sente"],
    gote: Position["hands"]["gote"],
  ): Position => ({
    board: Array.from({ length: 81 }, () => null),
    hands: { sente, gote },
    turn: "sente",
  });
  it("initial position and equal hands have no difference", () => {
    expect(handDifferences(initialPosition())).toEqual([]);
    expect(handDifferences(withHands({ FU: 2, KI: 1 }, { FU: 2, KI: 1 }))).toEqual([]);
    expect(handSurplus(withHands({ FU: 1 }, { FU: 1 }), "sente")).toEqual([]);
  });
  it("differences are sente minus gote in canonical order", () => {
    // Sente leads by one rook and two pawns, trails by one gold.
    const pos = withHands({ FU: 3, HI: 1 }, { FU: 1, KI: 1 });
    expect(handDifferences(pos)).toEqual([
      { kind: "HI", sente: 1, gote: 0, diff: 1 },
      { kind: "KI", sente: 0, gote: 1, diff: -1 },
      { kind: "FU", sente: 3, gote: 1, diff: 2 },
    ]);
  });
  it("each side's surplus is only what it leads by", () => {
    const pos = withHands({ FU: 3, HI: 1 }, { FU: 1, KI: 1 });
    expect(handSurplus(pos, "sente")).toEqual([
      { kind: "HI", count: 1 },
      { kind: "FU", count: 2 },
    ]);
    expect(handSurplus(pos, "gote")).toEqual([{ kind: "KI", count: 1 }]);
  });
  it("surpluses of both sides never share a kind", () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc.constantFrom("HI", "KA", "KI", "GI", "KE", "KY", "FU"),
          fc.integer({ min: 0, max: 4 }),
        ),
        fc.dictionary(
          fc.constantFrom("HI", "KA", "KI", "GI", "KE", "KY", "FU"),
          fc.integer({ min: 0, max: 4 }),
        ),
        (sente, gote) => {
          const pos = withHands(sente, gote);
          const senteKinds = handSurplus(pos, "sente").map((e) => e.kind);
          for (const { kind } of handSurplus(pos, "gote")) {
            expect(senteKinds).not.toContain(kind);
          }
          // Every reported difference recomputes from the raw counts.
          for (const d of handDifferences(pos)) {
            expect(d.diff).toBe((sente[d.kind] ?? 0) - (gote[d.kind] ?? 0));
            expect(d.diff).not.toBe(0);
          }
        },
      ),
    );
  });
});

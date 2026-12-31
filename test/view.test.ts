// Formal tests for board orientation mapping.
// Expectations come from board geometry, not implementation output.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { displayFiles, displayRanks, displaySquares, farColor, pieceUpsideDown } from "../src/view";
import { idx, squareName } from "../src/shogi";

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

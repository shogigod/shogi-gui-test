// Formal tests for piece image mapping.
// Expectations come from the hitomoji asset set: sente assets stand
// upright, gote assets are pre-rotated, sente's king is 玉 (king2),
// gote's king is 王 (king), promoted kinds have their own faces.
import { describe, expect, it } from "vitest";
import { pieceImageName, pieceImageRotated, pieceImageSource } from "../src/piece-images";
import type { BaseKind, Piece } from "../src/shogi";

const piece = (kind: BaseKind, color: Piece["color"], promoted = false): Piece => ({
  kind,
  color,
  promoted,
});

describe("piece image names", () => {
  it("maps every unpromoted kind for both colors", () => {
    const expected: Record<BaseKind, string> = {
      OU: "king",
      HI: "rook",
      KA: "bishop",
      KI: "gold",
      GI: "silver",
      KE: "knight",
      KY: "lance",
      FU: "pawn",
    };
    for (const [kind, name] of Object.entries(expected) as [BaseKind, string][]) {
      expect(pieceImageName(piece(kind, "gote"))).toBe(`gote_${name}.png`);
      if (kind !== "OU") expect(pieceImageName(piece(kind, "sente"))).toBe(`sente_${name}.png`);
    }
  });

  it("sente king is the 玉 variant, gote king is the 王 variant", () => {
    expect(pieceImageName(piece("OU", "sente"))).toBe("sente_king2.png");
    expect(pieceImageName(piece("OU", "gote"))).toBe("gote_king.png");
  });

  it("maps every promoted kind for both colors", () => {
    const expected: Partial<Record<BaseKind, string>> = {
      HI: "dragon",
      KA: "horse",
      GI: "prom_silver",
      KE: "prom_knight",
      KY: "prom_lance",
      FU: "prom_pawn",
    };
    for (const [kind, name] of Object.entries(expected) as [BaseKind, string][]) {
      expect(pieceImageName(piece(kind, "sente", true))).toBe(`sente_${name}.png`);
      expect(pieceImageName(piece(kind, "gote", true))).toBe(`gote_${name}.png`);
    }
  });

  it("every mapped identity has a bundled source, all distinct", () => {
    const kinds: BaseKind[] = ["OU", "HI", "KA", "KI", "GI", "KE", "KY", "FU"];
    const sources = new Set<unknown>();
    for (const color of ["sente", "gote"] as const) {
      for (const kind of kinds) {
        for (const promoted of kind === "OU" || kind === "KI" ? [false] : [false, true]) {
          const source = pieceImageSource(piece(kind, color, promoted));
          expect(source).toBeTruthy();
          sources.add(source);
        }
      }
    }
    // 14 identities per color: 8 kinds plus 6 promoted faces.
    expect(sources.size).toBe(28);
  });
});

describe("piece image rotation", () => {
  it("sente viewpoint needs no turn, gote viewpoint turns both colors", () => {
    expect(pieceImageRotated("sente")).toBe(false);
    expect(pieceImageRotated("gote")).toBe(true);
  });
});

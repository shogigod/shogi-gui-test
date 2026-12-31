// Board orientation for display: sente viewpoint or gote viewpoint.
// Pure mapping only; position and move logic stay in ./shogi.
import type { Color } from "./shogi";

// Side whose pieces stand upright at the bottom of the screen.
export type Orientation = Color;

// Squares in render order, top-left first, for the given viewpoint.
// Sente viewpoint: file 9..1 left to right, rank 1..9 top to bottom.
// Gote viewpoint is the 180-degree rotation: square s maps to 80 - s.
export function displaySquares(orientation: Orientation): number[] {
  const squares = Array.from({ length: 81 }, (_, i) => i);
  return orientation === "sente" ? squares : squares.reverse();
}

// File numbers left to right above the board.
export function displayFiles(orientation: Orientation): number[] {
  const files = [9, 8, 7, 6, 5, 4, 3, 2, 1];
  return orientation === "sente" ? files : files.reverse();
}

// Rank kanji top to bottom beside the board.
export function displayRanks(orientation: Orientation): string[] {
  const ranks = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];
  return orientation === "sente" ? ranks : ranks.reverse();
}

// Color shown at the top (far side) for the given viewpoint.
export const farColor = (orientation: Orientation): Color =>
  orientation === "sente" ? "gote" : "sente";

// Whether a piece is drawn rotated 180 degrees in this viewpoint.
export const pieceUpsideDown = (pieceColor: Color, orientation: Orientation): boolean =>
  pieceColor !== orientation;

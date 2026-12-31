// Board orientation for display: sente viewpoint or gote viewpoint.
// Pure mapping only; position and move logic stay in ./shogi.
import { HAND_ORDER, type BaseKind, type Color, type Position } from "./shogi";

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

// Hand-count difference for one kind, sente count minus gote count.
export interface HandDifference {
  kind: Exclude<BaseKind, "OU">;
  sente: number;
  gote: number;
  diff: number;
}

// Nonzero hand differences in canonical hand order.
// Equal counts cancel out and kinds neither side holds are omitted.
export function handDifferences(position: Position): HandDifference[] {
  return HAND_ORDER.flatMap((kind) => {
    const sente = position.hands.sente[kind] ?? 0;
    const gote = position.hands.gote[kind] ?? 0;
    return sente === gote ? [] : [{ kind, sente, gote, diff: sente - gote }];
  });
}

// Kinds one side holds more of than the opponent, with the surplus.
// This is what each komadai shows as its hand difference.
export function handSurplus(
  position: Position,
  color: Color,
): { kind: Exclude<BaseKind, "OU">; count: number }[] {
  return handDifferences(position).flatMap(({ kind, diff }) => {
    const count = color === "sente" ? diff : -diff;
    return count > 0 ? [{ kind, count }] : [];
  });
}

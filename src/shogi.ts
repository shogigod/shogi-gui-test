// GUI vocabulary and display labels, backed by shogi-js-test.
// Rules adjudication (legal moves incl. uchifuzume, check, applying
// moves, initial position) comes from the library, pinned by git sha
// in package.json. This file only converts between the GUI's square
// indices / piece names and the library's squares / kinds, and keeps
// the Japanese move-label formatting the library does not export.
import {
  applyMove as libApplyMove,
  initialPosition as libInitialPosition,
  isInCheck as libIsInCheck,
  legalMoves,
  repetitionOutcome as libRepetitionOutcome,
  type RepetitionOutcome,
  squareIndex,
  type BaseKind as LibBaseKind,
  type Move as LibMove,
  type PieceKind as LibPieceKind,
  type Position as LibPosition,
} from "shogi-js-test";

export type Color = "sente" | "gote";
export type BaseKind = "FU" | "KY" | "KE" | "GI" | "KI" | "KA" | "HI" | "OU";
export interface Piece {
  kind: BaseKind;
  color: Color;
  promoted: boolean;
}
type Hand = Partial<Record<Exclude<BaseKind, "OU">, number>>;
export interface Position {
  board: (Piece | null)[];
  hands: Record<Color, Hand>;
  turn: Color;
}
export interface Move {
  from: number | null; // null means a drop
  to: number;
  kind: BaseKind;
  promote: boolean;
}

// Board geometry: index = y * 9 + x, x 0..8 is file 9..1, y 0..8 is rank 1..9.
// This is the library's board order too, so indices pass through.
export const idx = (x: number, y: number): number => y * 9 + x;
const xy = (i: number): [number, number] => [i % 9, Math.floor(i / 9)];

// GUI kind to library kind.
const TO_LIB: Record<BaseKind, LibBaseKind> = {
  FU: "P",
  KY: "L",
  KE: "N",
  GI: "S",
  KI: "G",
  KA: "B",
  HI: "R",
  OU: "K",
};

// Library kind (promoted or not) to GUI piece identity.
const FROM_LIB: Record<LibPieceKind, { kind: BaseKind; promoted: boolean }> = {
  P: { kind: "FU", promoted: false },
  L: { kind: "KY", promoted: false },
  N: { kind: "KE", promoted: false },
  S: { kind: "GI", promoted: false },
  G: { kind: "KI", promoted: false },
  B: { kind: "KA", promoted: false },
  R: { kind: "HI", promoted: false },
  K: { kind: "OU", promoted: false },
  "+P": { kind: "FU", promoted: true },
  "+L": { kind: "KY", promoted: true },
  "+N": { kind: "KE", promoted: true },
  "+S": { kind: "GI", promoted: true },
  "+B": { kind: "KA", promoted: true },
  "+R": { kind: "HI", promoted: true },
};

// Convert a GUI position to the library position.
function toLib(pos: Position): LibPosition {
  const hand = (h: Hand): LibPosition["hands"][Color] =>
    Object.fromEntries(
      Object.entries(h).map(([kind, count]) => [TO_LIB[kind as BaseKind], count]),
    ) as LibPosition["hands"][Color];
  return {
    board: pos.board.map((p) =>
      p
        ? {
            color: p.color,
            kind: (p.promoted ? `+${TO_LIB[p.kind]}` : TO_LIB[p.kind]) as LibPieceKind,
          }
        : null,
    ),
    hands: { sente: hand(pos.hands.sente), gote: hand(pos.hands.gote) },
    turn: pos.turn,
    moveNumber: 1,
  };
}

// Convert a library position to the GUI position.
export function fromLib(pos: LibPosition): Position {
  const hand = (h: LibPosition["hands"][Color]): Hand =>
    Object.fromEntries(
      Object.entries(h).map(([kind, count]) => [FROM_LIB[kind as LibPieceKind].kind, count]),
    ) as Hand;
  return {
    board: pos.board.map((p) => (p ? { color: p.color, ...FROM_LIB[p.kind] } : null)),
    hands: { sente: hand(pos.hands.sente), gote: hand(pos.hands.gote) },
    turn: pos.turn,
  };
}

// Convert a GUI move to the library move.
function moveToLib(move: Move): LibMove {
  const to = { file: 9 - (move.to % 9), rank: Math.floor(move.to / 9) + 1 };
  if (move.from === null)
    return { kind: "drop", piece: TO_LIB[move.kind] as Exclude<LibBaseKind, "K">, to };
  return {
    kind: "move",
    from: { file: 9 - (move.from % 9), rank: Math.floor(move.from / 9) + 1 },
    to,
    promote: move.promote,
  };
}

// Convert a library move to the GUI move, given the position before it.
export function moveFromLib(pos: Position, move: LibMove): Move {
  const to = squareIndex(move.to);
  if (move.kind === "drop")
    return { from: null, to, kind: FROM_LIB[move.piece].kind, promote: false };
  const from = squareIndex(move.from);
  return { from, to, kind: pos.board[from]?.kind ?? "FU", promote: move.promote };
}

// Initial position from the library.
export const initialPosition = (): Position => fromLib(libInitialPosition());

// Apply a move through the library, returning the next position.
export const applyMove = (pos: Position, move: Move): Position =>
  fromLib(libApplyMove(toLib(pos), moveToLib(move)));

// All legal moves of the side to move, from the library.
export const allLegalMoves = (pos: Position): Move[] =>
  legalMoves(toLib(pos)).map((move) => moveFromLib(pos, move));

// Legal moves from one square.
export const movesFrom = (pos: Position, from: number): Move[] =>
  allLegalMoves(pos).filter((move) => move.from === from);

// Legal drops of one hand kind.
export const dropMoves = (pos: Position, kind: Exclude<BaseKind, "OU">): Move[] =>
  allLegalMoves(pos).filter((move) => move.from === null && move.kind === kind);

// Whether the given color's king is currently attacked.
export const isInCheck = (pos: Position, color: Color): boolean => libIsInCheck(toLib(pos), color);

// Repetition adjudication from the library: fourfold repetition is
// a draw, perpetual check loses for the checking side. The GUI only
// converts its initial position and played moves; it does not judge.
export type { RepetitionOutcome };
export const repetitionOutcome = (initial: Position, moves: Move[]): RepetitionOutcome =>
  libRepetitionOutcome({ initial: toLib(initial), moves: moves.map(moveToLib) });

// Kanji label for a piece.
export const PIECE_LABEL: Record<BaseKind, string> = {
  FU: "歩",
  KY: "香",
  KE: "桂",
  GI: "銀",
  KI: "金",
  KA: "角",
  HI: "飛",
  OU: "玉",
};
const PROMOTED_LABEL: Partial<Record<BaseKind, string>> = {
  FU: "と",
  KY: "成香",
  KE: "成桂",
  GI: "成銀",
  KA: "馬",
  HI: "龍",
};
export const pieceLabel = (p: Piece): string =>
  p.promoted ? (PROMOTED_LABEL[p.kind] ?? PIECE_LABEL[p.kind]) : PIECE_LABEL[p.kind];

// Canonical hand display order, strongest first.
export const HAND_ORDER: Exclude<BaseKind, "OU">[] = ["HI", "KA", "KI", "GI", "KE", "KY", "FU"];

// Rank kanji for square names, rank 1 first.
const RANK_KANJI = ["一", "二", "三", "四", "五", "六", "七", "八", "九"];

// Square name in file-rank form, e.g. 7六 for file 7 rank 6.
export function squareName(square: number): string {
  const [x, y] = xy(square);
  return `${9 - x}${RANK_KANJI[y]}`;
}

// Origin square as two digits, file then rank, e.g. 77 for file 7 rank 7.
const originDigits = (square: number): string => {
  const [x, y] = xy(square);
  return `${9 - x}${y + 1}`;
};

// Whether another board piece of the same identity can also legally
// reach the same square. A possible drop never makes a board move
// ambiguous: unmarked means the board piece moved, 打 marks the drop.
// Promotion choice from the same origin is not ambiguity.
function hasBoardRival(pos: Position, move: Move): boolean {
  const promoted = move.from === null ? false : (pos.board[move.from]?.promoted ?? false);
  return allLegalMoves(pos).some(
    (other) =>
      other.from !== null &&
      other.from !== move.from &&
      other.to === move.to &&
      other.kind === move.kind &&
      (pos.board[other.from]?.promoted ?? false) === promoted,
  );
}

// Whether promotion was available for this board move: the same move
// exists in legal moves with promote=true while this one declines.
function promotionAvailable(pos: Position, move: Move): boolean {
  return (
    move.from !== null &&
    !move.promote &&
    allLegalMoves(pos).some(
      (other) => other.from === move.from && other.to === move.to && other.promote,
    )
  );
}

// Move label from the position before the move, Japanese kifu style.
// Same destination as the previous move reads 同 instead of coordinates.
// 打 marks a drop only when a board piece could also reach the square;
// an ambiguous board move carries its origin digits, e.g. ☗5八金(68).
// Declining an available promotion reads 不成.
export function moveLabel(pos: Position, move: Move, previousTo: number | null = null): string {
  const mark = pos.turn === "sente" ? "☗" : "☖";
  const destination = previousTo === move.to ? "同" : squareName(move.to);
  const piece =
    move.from === null
      ? PIECE_LABEL[move.kind]
      : pieceLabel(pos.board[move.from] ?? { kind: move.kind, color: pos.turn, promoted: false });
  const rival = hasBoardRival(pos, move);
  const dropMark = move.from === null && rival ? "打" : "";
  const promotion = move.promote ? "成" : promotionAvailable(pos, move) ? "不成" : "";
  const origin = move.from !== null && rival ? `(${originDigits(move.from)})` : "";
  return `${mark}${destination}${piece}${dropMark}${promotion}${origin}`;
}

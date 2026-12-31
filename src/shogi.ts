// Core shogi position and move generation for the GUI.
// NOTE: full rules adjudication belongs to shogi-js-test; this is a
// deliberately duplicated minimal subset so the GUI can accept input
// before that library is consumable. Uchifuzume is not adjudicated here.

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
export const idx = (x: number, y: number): number => y * 9 + x;
const xy = (i: number): [number, number] => [i % 9, Math.floor(i / 9)];
const opponent = (c: Color): Color => (c === "sente" ? "gote" : "sente");
const forward = (c: Color): number => (c === "sente" ? -1 : 1);

// Initial position setup.
export function initialPosition(): Position {
  const board: (Piece | null)[] = Array.from({ length: 81 }, () => null);
  const back: BaseKind[] = ["KY", "KE", "GI", "KI", "OU", "KI", "GI", "KE", "KY"];
  back.forEach((kind, x) => {
    board[idx(x, 0)] = { kind, color: "gote", promoted: false };
    board[idx(x, 8)] = { kind, color: "sente", promoted: false };
    board[idx(x, 2)] = { kind: "FU", color: "gote", promoted: false };
    board[idx(x, 6)] = { kind: "FU", color: "sente", promoted: false };
  });
  board[idx(1, 1)] = { kind: "HI", color: "gote", promoted: false };
  board[idx(7, 1)] = { kind: "KA", color: "gote", promoted: false };
  board[idx(1, 7)] = { kind: "KA", color: "sente", promoted: false };
  board[idx(7, 7)] = { kind: "HI", color: "sente", promoted: false };
  return { board, hands: { sente: {}, gote: {} }, turn: "sente" };
}

// Step offsets per piece, sente orientation; gote mirrors vertically.
function steps(piece: Piece): [number, number][] {
  const gold: [number, number][] = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [0, 1],
  ];
  let s: [number, number][];
  if (piece.promoted && ["FU", "KY", "KE", "GI"].includes(piece.kind)) s = gold;
  else
    switch (piece.kind) {
      case "FU":
        s = [[0, -1]];
        break;
      case "KE":
        s = [
          [-1, -2],
          [1, -2],
        ];
        break;
      case "GI":
        s = [
          [-1, -1],
          [0, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ];
        break;
      case "KI":
        s = gold;
        break;
      case "OU":
        s = [
          [-1, -1],
          [0, -1],
          [1, -1],
          [-1, 0],
          [1, 0],
          [-1, 1],
          [0, 1],
          [1, 1],
        ];
        break;
      case "KA":
        s = piece.promoted
          ? [
              [0, -1],
              [-1, 0],
              [1, 0],
              [0, 1],
            ]
          : [];
        break;
      case "HI":
        s = piece.promoted
          ? [
              [-1, -1],
              [1, -1],
              [-1, 1],
              [1, 1],
            ]
          : [];
        break;
      default:
        s = [];
    }
  return piece.color === "sente" ? s : s.map(([dx, dy]) => [dx, -dy] as [number, number]);
}

// Sliding directions per piece.
function slides(piece: Piece): [number, number][] {
  if (piece.kind === "KY" && !piece.promoted) return [[0, forward(piece.color)]];
  if (piece.kind === "KA")
    return [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];
  if (piece.kind === "HI")
    return [
      [0, -1],
      [-1, 0],
      [1, 0],
      [0, 1],
    ];
  return [];
}

const inZone = (color: Color, y: number): boolean => (color === "sente" ? y <= 2 : y >= 6);
const promotable = (p: Piece): boolean => !p.promoted && p.kind !== "KI" && p.kind !== "OU";
const deadRank = (kind: BaseKind, color: Color, y: number): boolean => {
  const last = color === "sente" ? 0 : 8;
  const second = color === "sente" ? 1 : 7;
  if ((kind === "FU" || kind === "KY") && y === last) return true;
  return kind === "KE" && (y === last || y === second);
};

// Pseudo-legal destinations of the piece on a square.
function destinations(pos: Position, from: number): number[] {
  const piece = pos.board[from];
  if (!piece) return [];
  const [x, y] = xy(from);
  const out: number[] = [];
  for (const [dx, dy] of steps(piece)) {
    const nx = x + dx,
      ny = y + dy;
    if (nx < 0 || nx > 8 || ny < 0 || ny > 8) continue;
    const t = pos.board[idx(nx, ny)];
    if (!t || t.color !== piece.color) out.push(idx(nx, ny));
  }
  for (const [dx, dy] of slides(piece)) {
    let nx = x + dx,
      ny = y + dy;
    while (nx >= 0 && nx <= 8 && ny >= 0 && ny <= 8) {
      const t = pos.board[idx(nx, ny)];
      if (!t) out.push(idx(nx, ny));
      else {
        if (t.color !== piece.color) out.push(idx(nx, ny));
        break;
      }
      nx += dx;
      ny += dy;
    }
  }
  return out;
}

// Whether a square is attacked by a color.
function attacked(pos: Position, target: number, by: Color): boolean {
  return pos.board.some((p, i) => p?.color === by && destinations(pos, i).includes(target));
}

// Apply a move, returning the next position.
export function applyMove(pos: Position, move: Move): Position {
  const board = pos.board.slice();
  const hands: Record<Color, Hand> = {
    sente: { ...pos.hands.sente },
    gote: { ...pos.hands.gote },
  };
  const captured = board[move.to];
  if (captured && captured.kind !== "OU") {
    const hand = hands[pos.turn];
    hand[captured.kind] = (hand[captured.kind] ?? 0) + 1;
  }
  if (move.from === null) {
    const hand = hands[pos.turn];
    const k = move.kind as Exclude<BaseKind, "OU">;
    hand[k] = (hand[k] ?? 0) - 1;
    if (hand[k] === 0) delete hand[k];
    board[move.to] = { kind: move.kind, color: pos.turn, promoted: false };
  } else {
    const piece = board[move.from];
    if (!piece) throw new Error("no piece on from square");
    board[move.from] = null;
    board[move.to] = { ...piece, promoted: piece.promoted || move.promote };
  }
  return { board, hands, turn: opponent(pos.turn) };
}

// Legal moves from one square, king safety included.
export function movesFrom(pos: Position, from: number): Move[] {
  const piece = pos.board[from];
  if (!piece || piece.color !== pos.turn) return [];
  const [, fy] = xy(from);
  const moves: Move[] = [];
  for (const to of destinations(pos, from)) {
    const [, ty] = xy(to);
    const canPromote = promotable(piece) && (inZone(piece.color, fy) || inZone(piece.color, ty));
    const mustPromote = promotable(piece) && deadRank(piece.kind, piece.color, ty);
    if (canPromote) moves.push({ from, to, kind: piece.kind, promote: true });
    if (!mustPromote) moves.push({ from, to, kind: piece.kind, promote: false });
  }
  return moves.filter((m) => kingSafe(pos, m));
}

// Legal drops of one hand kind, nifu and dead ranks excluded.
export function dropMoves(pos: Position, kind: Exclude<BaseKind, "OU">): Move[] {
  if (!pos.hands[pos.turn][kind]) return [];
  const moves: Move[] = [];
  for (let to = 0; to < 81; to++) {
    if (pos.board[to]) continue;
    const [x, y] = xy(to);
    if (deadRank(kind, pos.turn, y)) continue;
    if (
      kind === "FU" &&
      pos.board.some(
        (p, i) => p?.kind === "FU" && !p.promoted && p.color === pos.turn && xy(i)[0] === x,
      )
    )
      continue;
    moves.push({ from: null, to, kind, promote: false });
  }
  return moves.filter((m) => kingSafe(pos, m));
}

// Own king must not be in check after the move.
function kingSafe(pos: Position, move: Move): boolean {
  const next = applyMove(pos, move);
  const king = next.board.findIndex((p) => p?.kind === "OU" && p.color === pos.turn);
  return king >= 0 && !attacked(next, king, opponent(pos.turn));
}

// All legal moves of the side to move.
export function allLegalMoves(pos: Position): Move[] {
  const moves: Move[] = [];
  pos.board.forEach((p, i) => {
    if (p?.color === pos.turn) moves.push(...movesFrom(pos, i));
  });
  (Object.keys(pos.hands[pos.turn]) as Exclude<BaseKind, "OU">[]).forEach((k) =>
    moves.push(...dropMoves(pos, k)),
  );
  return moves;
}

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

// Whether the given color's king is currently attacked.
export function isInCheck(pos: Position, color: Color): boolean {
  const king = pos.board.findIndex((p) => p?.kind === "OU" && p.color === color);
  return king >= 0 && attacked(pos, king, opponent(color));
}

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
  return allLegalMoves(pos).some((other) => {
    if (other.to !== move.to || other.kind !== move.kind) return false;
    if (other.from === null || other.from === move.from) return false;
    return (pos.board[other.from]?.promoted ?? false) === promoted;
  });
}

// Whether promotion was available for this board move.
function promotionAvailable(pos: Position, move: Move): boolean {
  if (move.from === null) return false;
  const piece = pos.board[move.from];
  if (!piece || !promotable(piece)) return false;
  return inZone(piece.color, xy(move.from)[1]) || inZone(piece.color, xy(move.to)[1]);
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

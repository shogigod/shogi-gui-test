// USI protocol boundary: the GUI sends USI commands and validates
// USI replies through shogi-js-test. No engine implementation lives here.
import { currentPosition, gameStatus, recordClock, type Game } from "./game";
import {
  allLegalMoves,
  moveToUsi,
  type BaseKind,
  type Color,
  type Move,
  type Position,
} from "./shogi";

// One USI engine process, worker, or remote bridge. Any USI engine
// can implement this handle; the GUI never imports engine internals.
export interface UsiEngineHandle {
  send(command: string): void;
  onLine(listener: (line: string) => void): () => void;
  dispose(): void;
}

// Supplier of a fresh engine handle for one search.
export type UsiEngineFactory = () => UsiEngineHandle;

// Parsed USI info line.
export interface UsiInfo {
  depth: number | null;
  scoreCp: number | null;
  scoreMate: number | null;
  nodes: number | null;
  pv: string[];
}

// Parse a USI `info` line; null for other lines.
export function parseUsiInfo(line: string): UsiInfo | null {
  const tokens = line.trim().split(/\s+/);
  if (tokens[0] !== "info") return null;
  const info: UsiInfo = { depth: null, scoreCp: null, scoreMate: null, nodes: null, pv: [] };
  for (let i = 1; i < tokens.length; i++) {
    switch (tokens[i]) {
      case "depth":
        info.depth = Number(tokens[++i]);
        break;
      case "nodes":
        info.nodes = Number(tokens[++i]);
        break;
      case "score":
        if (tokens[++i] === "cp") info.scoreCp = Number(tokens[++i]);
        else if (tokens[i] === "mate") info.scoreMate = Number(tokens[++i]);
        break;
      case "pv":
        info.pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
      default:
        break;
    }
  }
  return info;
}

// Parse a USI `bestmove` token ("7g7f" or "resign"); null otherwise.
export function parseBestmove(line: string): string | null {
  const match = /^bestmove\s+(\S+)/.exec(line.trim());
  return match ? match[1] : null;
}

// USI position command for the line up to the cursor.
export function positionCommand(game: Game): string {
  const moves = game.played.slice(0, game.cursor).map((played) => moveToUsi(played.move));
  return moves.length === 0 ? "position startpos" : `position startpos moves ${moves.join(" ")}`;
}

// USI go command bounded by movetime, optionally capped by depth.
export function goCommand(movetimeMs: number, maxDepth?: number): string {
  const ms = Math.max(1, Math.trunc(movetimeMs));
  return maxDepth === undefined
    ? `go movetime ${ms}`
    : `go movetime ${ms} depth ${Math.max(1, Math.trunc(maxDepth))}`;
}

const BOARD_USI = /^([1-9])([a-i])([1-9])([a-i])(\+?)$/;
const DROP_USI = /^([PLNSGBR])\*([1-9])([a-i])$/;
const DROP_KIND: Record<string, Exclude<BaseKind, "OU">> = {
  P: "FU",
  L: "KY",
  N: "KE",
  S: "GI",
  G: "KI",
  B: "KA",
  R: "HI",
};

const usiSquareIndex = (file: string, rank: string): number =>
  (rank.charCodeAt(0) - 97) * 9 + (9 - Number(file));

// Convert a USI move to a GUI move, accepted only when legal in pos.
export function parseUsiMoveGui(pos: Position, text: string): Move | null {
  let move: Move;
  const board = BOARD_USI.exec(text);
  const drop = board ? null : DROP_USI.exec(text);
  if (board) {
    move = {
      from: usiSquareIndex(board[1], board[2]),
      to: usiSquareIndex(board[3], board[4]),
      kind: pos.board[usiSquareIndex(board[1], board[2])]?.kind ?? "FU",
      promote: board[5] === "+",
    };
  } else if (drop) {
    move = {
      from: null,
      to: usiSquareIndex(drop[2], drop[3]),
      kind: DROP_KIND[drop[1]],
      promote: false,
    };
  } else {
    return null;
  }
  return allLegalMoves(pos).some((legal) => moveToUsi(legal) === text) ? move : null;
}

// Whether the engine owes a move at the current cursor.
// Whether the engine owes a move at the cursor. A loaded record
// carries recorded clock series and is never driven by the engine.
export function aiShouldMove(game: Game, humanColor: Color, enabled: boolean): boolean {
  if (!enabled || recordClock(game) !== null) return false;
  if (game.cursor !== game.played.length) return false;
  const status = gameStatus(game);
  if (status !== "playing" && status !== "check") return false;
  return currentPosition(game).turn !== humanColor;
}

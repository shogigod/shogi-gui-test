// Pure game state for the GUI: validated play, undo, and redo.
// Rules adjudication still belongs to shogi-js-test; validation here
// reuses the duplicated minimal legal-move subset in ./shogi.
import {
  allLegalMoves,
  applyMove,
  initialPosition,
  isInCheck,
  moveLabel,
  type Move,
  type Position,
} from "./shogi";

// One played move with its label taken from the position before it.
interface PlayedMove {
  move: Move;
  label: string;
}

// Immutable game: position stack plus a cursor for undo and redo.
export interface Game {
  positions: Position[];
  played: PlayedMove[];
  cursor: number;
}

// Terminal and check states of the side to move.
export type GameStatus = "playing" | "check" | "checkmate" | "no-legal-moves";

// Fresh game at the initial position.
export function createGame(): Game {
  return { positions: [initialPosition()], played: [], cursor: 0 };
}

// Position at the cursor.
export const currentPosition = (game: Game): Position => game.positions[game.cursor];

// Move equality for validation against generated legal moves.
const sameMove = (a: Move, b: Move): boolean =>
  a.from === b.from && a.to === b.to && a.kind === b.kind && a.promote === b.promote;

// Play a move if legal, truncating any redo branch; otherwise null.
export function playMove(game: Game, move: Move): Game | null {
  const position = currentPosition(game);
  if (!allLegalMoves(position).some((legal) => sameMove(legal, move))) return null;
  const positions = game.positions.slice(0, game.cursor + 1);
  const played = game.played.slice(0, game.cursor);
  positions.push(applyMove(position, move));
  const previousTo = game.cursor === 0 ? null : game.played[game.cursor - 1].move.to;
  played.push({ move, label: moveLabel(position, move, previousTo) });
  return { positions, played, cursor: game.cursor + 1 };
}

// Step one move back, keeping the redo branch.
export const undoMove = (game: Game): Game =>
  game.cursor === 0 ? game : { ...game, cursor: game.cursor - 1 };

// Step one move forward along the redo branch.
export const redoMove = (game: Game): Game =>
  game.cursor >= game.played.length ? game : { ...game, cursor: game.cursor + 1 };

// Jump to any cursor in the played line, clamped to its ends.
// The redo branch stays intact; only playing a new move truncates it.
export function jumpToMove(game: Game, cursor: number): Game {
  const clamped = Math.min(game.played.length, Math.max(0, Math.trunc(cursor)));
  return clamped === game.cursor ? game : { ...game, cursor: clamped };
}

// Jump to the initial position, keeping the whole played line.
export const goToStart = (game: Game): Game => jumpToMove(game, 0);

// Jump to the latest played position.
export const goToEnd = (game: Game): Game => jumpToMove(game, game.played.length);

// Status of the side to move at the cursor.
export function gameStatus(game: Game): GameStatus {
  const position = currentPosition(game);
  const inCheck = isInCheck(position, position.turn);
  if (allLegalMoves(position).length > 0) return inCheck ? "check" : "playing";
  // No legal move loses in shogi, whether in check or not.
  return inCheck ? "checkmate" : "no-legal-moves";
}

// Last played move at the cursor, for board highlighting.
export const lastMove = (game: Game): Move | null =>
  game.cursor === 0 ? null : game.played[game.cursor - 1].move;

// King square of the side to move while in check, else null.
// Checkmate included: the mated king stays highlighted.
export function checkedKingSquare(game: Game): number | null {
  const position = currentPosition(game);
  if (!isInCheck(position, position.turn)) return null;
  const king = position.board.findIndex((p) => p?.kind === "OU" && p.color === position.turn);
  return king >= 0 ? king : null;
}

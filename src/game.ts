// Pure game state for the GUI: validated play, undo, and redo.
// Rules adjudication belongs to shogi-js-test, reached through ./shogi.
import { parseKifGame, type Game as LibGame } from "shogi-js-test";
import {
  allLegalMoves,
  applyMove,
  fromLib,
  initialPosition,
  isInCheck,
  moveFromLib,
  moveLabel,
  repetitionOutcome,
  type Color,
  type Move,
  type Position,
  type RepetitionOutcome,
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

// Terminal and check states of the side to move. Repetition states
// come from the library's adjudication over the line up to the cursor.
export type GameStatus =
  | "playing"
  | "check"
  | "checkmate"
  | "no-legal-moves"
  | "repetition-draw"
  | "perpetual-check";

// Fresh game at the initial position.
export function createGame(): Game {
  return { positions: [initialPosition()], played: [], cursor: 0 };
}

// Load a KIF record (pasted text) as a replayable game at move 0.
// Parsing is shogi-js-test's KIF processing; every move is applied
// through the same validated path as hand input. Throws on bad KIF.
export function loadKif(text: string): Game {
  return loadRecord(parseKifGame(text));
}

// Load a parsed library record as a replayable game at move 0.
// Every move is applied through the same validated path as hand
// input, so an illegal record throws instead of displaying.
// External viewers parse KI2/KIF with shogi-js-test and hand the
// record here; the board and replay UI stay in this package.
export function loadRecord(record: LibGame): Game {
  if (record.moves.length === 0) throw new Error("no moves in record");
  let game: Game = { positions: [fromLib(record.initial)], played: [], cursor: 0 };
  for (const libMove of record.moves) {
    const move = moveFromLib(currentPosition(game), libMove);
    const next = playMove(game, move);
    if (!next) throw new Error(`illegal move in record: ${moveLabel(currentPosition(game), move)}`);
    game = next;
  }
  return { ...game, cursor: 0 };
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

// Repetition outcome of the line up to the cursor, judged by the
// library. The redo branch past the cursor does not count.
export const repetition = (game: Game): RepetitionOutcome =>
  repetitionOutcome(
    game.positions[0],
    game.played.slice(0, game.cursor).map((played) => played.move),
  );

// Loser of a perpetual-check repetition at the cursor, else null.
export const perpetualCheckLoser = (game: Game): Color | null => {
  const outcome = repetition(game);
  return outcome.type === "perpetual-check" ? outcome.loser : null;
};

// Status of the side to move at the cursor.
export function gameStatus(game: Game): GameStatus {
  const position = currentPosition(game);
  const inCheck = isInCheck(position, position.turn);
  if (allLegalMoves(position).length === 0) {
    // No legal move loses in shogi, whether in check or not.
    return inCheck ? "checkmate" : "no-legal-moves";
  }
  const outcome = repetition(game);
  if (outcome.type === "draw") return "repetition-draw";
  if (outcome.type === "perpetual-check") return "perpetual-check";
  return inCheck ? "check" : "playing";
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

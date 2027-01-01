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

// Recorded consumed time per side, milliseconds.
export interface RecordClock {
  senteMs: number;
  goteMs: number;
}

// One auto-saved displaced line: the moves that used to follow the
// branch point before a different move was played there.
export interface Branch {
  id: string;
  // Number of played moves kept before the displaced line starts.
  at: number;
  played: PlayedMove[];
  // Positions after each displaced move, aligned with `played`.
  positions: Position[];
  recordClockMs?: RecordClock[];
}

// Immutable game: position stack plus a cursor for undo and redo.
// A loaded record carries recordClockMs, one entry per cursor:
// the recorded consumed time up to that move. Replay shows those
// values and never counts real time. A hand-played game has none.
// Playing a different move at an earlier cursor auto-saves the
// displaced future as a branch instead of destroying it.
export interface Game {
  positions: Position[];
  played: PlayedMove[];
  cursor: number;
  recordClockMs?: RecordClock[];
  branches?: Branch[];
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
  return { ...game, cursor: 0, recordClockMs: recordClockSeries(record) };
}

// Parse one recorded move time to milliseconds. KIF writes
// "m:ss/h:mm:ss" (this move / cumulative for the mover); CSA
// writes "T<seconds>" for this move only. Null when unrecorded.
function parseMoveTime(
  text: string | null | undefined,
): { moveMs: number; totalMs: number | null } | null {
  if (!text) return null;
  const csa = /^T(\d+)$/.exec(text.trim());
  if (csa) return { moveMs: Number(csa[1]) * 1000, totalMs: null };
  const parts = text.split("/").map((part) => {
    const fields = part.trim().split(":").map(Number);
    if (fields.some((field) => !Number.isFinite(field))) return null;
    return fields.reduce((sum, field) => sum * 60 + field, 0) * 1000;
  });
  if (parts[0] === null || parts[0] === undefined) return null;
  return { moveMs: parts[0], totalMs: parts[1] ?? null };
}

// Recorded consumed time at every cursor of a loaded record.
// The mover of move i is the side to move before it; sides
// alternate from the initial turn. Unrecorded times stay at the
// last recorded total, so a record without times reads 0:00.
function recordClockSeries(record: LibGame): RecordClock[] {
  const series: RecordClock[] = [{ senteMs: 0, goteMs: 0 }];
  let turn = record.initial.turn;
  for (let i = 0; i < record.moves.length; i++) {
    const previous = series[i];
    const parsed = parseMoveTime(record.moveTimes?.[i]);
    const charged =
      parsed === null
        ? previous[turn === "sente" ? "senteMs" : "goteMs"]
        : (parsed.totalMs ?? previous[turn === "sente" ? "senteMs" : "goteMs"] + parsed.moveMs);
    series.push(
      turn === "sente" ? { ...previous, senteMs: charged } : { ...previous, goteMs: charged },
    );
    turn = turn === "sente" ? "gote" : "sente";
  }
  return series;
}

// Recorded consumed time at the cursor, or null for a hand-played
// game whose clock counts real time from the first move.
export const recordClock = (game: Game): RecordClock | null =>
  game.recordClockMs ? game.recordClockMs[game.cursor] : null;

// Position at the cursor.
export const currentPosition = (game: Game): Position => game.positions[game.cursor];

// Move equality for validation against generated legal moves.
const sameMove = (a: Move, b: Move): boolean =>
  a.from === b.from && a.to === b.to && a.kind === b.kind && a.promote === b.promote;

// Play a move if legal; otherwise null. Replaying the recorded next
// move just advances the cursor. A different move at an earlier
// cursor auto-saves the displaced future as a branch (never
// destroying played moves).
export function playMove(game: Game, move: Move): Game | null {
  const position = currentPosition(game);
  if (!allLegalMoves(position).some((legal) => sameMove(legal, move))) return null;
  // Replaying the recorded next move is a redo, not a branch.
  const recorded = game.played[game.cursor];
  if (recorded && sameMove(recorded.move, move)) {
    return { ...game, cursor: game.cursor + 1 };
  }
  // Auto-save the displaced future line.
  const displacedPlayed = game.played.slice(game.cursor);
  const displacedPositions = game.positions.slice(game.cursor + 1);
  const displacedClock = game.recordClockMs?.slice(game.cursor + 1);
  const branch: Branch | null =
    displacedPlayed.length > 0
      ? {
          id: `b${(game.branches?.length ?? 0) + 1}`,
          at: game.cursor,
          played: displacedPlayed,
          positions: displacedPositions,
          ...(displacedClock !== undefined ? { recordClockMs: displacedClock } : {}),
        }
      : null;
  const branches = branch !== null ? [...(game.branches ?? []), branch] : game.branches;
  const positions = game.positions.slice(0, game.cursor + 1);
  const played = game.played.slice(0, game.cursor);
  positions.push(applyMove(position, move));
  const previousTo = game.cursor === 0 ? null : game.played[game.cursor - 1].move.to;
  played.push({ move, label: moveLabel(position, move, previousTo) });
  // Branching off a loaded record keeps the recorded times up to
  // the branch point; the new move charges no recorded time.
  const recordClockMs = game.recordClockMs
    ? [...game.recordClockMs.slice(0, game.cursor + 1), game.recordClockMs[game.cursor]]
    : undefined;
  return {
    positions,
    played,
    cursor: game.cursor + 1,
    recordClockMs,
    ...(branches !== undefined ? { branches } : {}),
  };
}

// Switch to a saved branch line: the displaced current-line suffix is
// auto-saved in the branch's place, so switching never loses a line.
export function jumpToBranch(game: Game, branchId: string): Game {
  const branch = game.branches?.find((b) => b.id === branchId);
  if (!branch || branch.at > game.played.length) return game;
  const displacedPlayed = game.played.slice(branch.at);
  const displacedPositions = game.positions.slice(branch.at + 1);
  const displacedClock = game.recordClockMs?.slice(branch.at + 1);
  const branchAgain: Branch | null =
    displacedPlayed.length > 0
      ? {
          id: branch.id,
          at: branch.at,
          played: displacedPlayed,
          positions: displacedPositions,
          ...(displacedClock !== undefined ? { recordClockMs: displacedClock } : {}),
        }
      : null;
  const branches = [
    ...(game.branches ?? []).filter((b) => b.id !== branchId),
    ...(branchAgain !== null ? [branchAgain] : []),
  ];
  const positions = [...game.positions.slice(0, branch.at + 1), ...branch.positions];
  const played = [...game.played.slice(0, branch.at), ...branch.played];
  const recordClockMs = branch.recordClockMs
    ? [...(game.recordClockMs?.slice(0, branch.at + 1) ?? []), ...branch.recordClockMs]
    : game.recordClockMs?.slice(0, branch.at + 1);
  return {
    positions,
    played,
    cursor: played.length,
    recordClockMs,
    ...(branches.length > 0 ? { branches } : {}),
  };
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

// Formal tests for game state, check detection, and move labels.
// Expectations come from the rules of shogi, not implementation output.
import { describe, expect, it } from "vitest";
import {
  createGame,
  currentPosition,
  gameStatus,
  lastMove,
  playMove,
  redoMove,
  undoMove,
} from "../src/game";
import { HAND_ORDER, idx, isInCheck, moveLabel, squareName, type Position } from "../src/shogi";

// Empty board helper for constructed positions.
function bare(turn: "sente" | "gote" = "sente"): Position {
  return {
    board: Array.from({ length: 81 }, () => null),
    hands: { sente: {}, gote: {} },
    turn,
  };
}

describe("play, undo, redo", () => {
  it("accepts a legal pawn move and labels it", () => {
    const game = playMove(createGame(), {
      from: idx(2, 6),
      to: idx(2, 5),
      kind: "FU",
      promote: false,
    });
    expect(game).not.toBeNull();
    expect(game?.played[0].label).toBe("☗7六歩");
    expect(currentPosition(game!).turn).toBe("gote");
    expect(lastMove(game!)).toEqual({ from: idx(2, 6), to: idx(2, 5), kind: "FU", promote: false });
  });
  it("rejects an illegal move", () => {
    // A pawn cannot advance two squares.
    expect(
      playMove(createGame(), { from: idx(2, 6), to: idx(2, 4), kind: "FU", promote: false }),
    ).toBeNull();
  });
  it("undo then redo restores the position, new move truncates redo", () => {
    const first = playMove(createGame(), {
      from: idx(2, 6),
      to: idx(2, 5),
      kind: "FU",
      promote: false,
    })!;
    const second = playMove(first, { from: idx(6, 2), to: idx(6, 3), kind: "FU", promote: false })!;
    const undone = undoMove(second);
    expect(currentPosition(undone).turn).toBe("gote");
    expect(currentPosition(redoMove(undone))).toBe(currentPosition(second));
    const branched = playMove(undone, {
      from: idx(7, 2),
      to: idx(7, 3),
      kind: "FU",
      promote: false,
    })!;
    expect(branched.played).toHaveLength(2);
    expect(redoMove(branched)).toBe(branched);
    expect(undoMove(createGame()).cursor).toBe(0);
  });
});

describe("check and game status", () => {
  it("rook on the king file gives check", () => {
    const pos = bare("gote");
    pos.board[idx(4, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(4, 4)] = { kind: "HI", color: "sente", promoted: false };
    expect(isInCheck(pos, "gote")).toBe(true);
    expect(isInCheck(pos, "sente")).toBe(false);
  });
  it("corner king covered by gold and rook is checkmated", () => {
    // Gote king 1一, sente gold 2二 covers 1二/2一/2二, rook 1九 covers 1二 file.
    const pos = bare("gote");
    pos.board[idx(8, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(7, 1)] = { kind: "KI", color: "sente", promoted: false };
    pos.board[idx(8, 8)] = { kind: "HI", color: "sente", promoted: false };
    pos.board[idx(7, 2)] = { kind: "FU", color: "sente", promoted: false };
    const game = { positions: [pos], played: [], cursor: 0 };
    expect(gameStatus(game)).toBe("checkmate");
  });
  it("initial position is playing", () => {
    expect(gameStatus(createGame())).toBe("playing");
  });
});

describe("labels and hand order", () => {
  it("square names run file 9..1 and rank 一..九", () => {
    expect(squareName(idx(0, 0))).toBe("9一");
    expect(squareName(idx(8, 8))).toBe("1九");
    expect(squareName(idx(4, 4))).toBe("5五");
  });
  it("drop and promotion suffixes", () => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.hands.sente = { FU: 1 };
    expect(moveLabel(pos, { from: null, to: idx(4, 4), kind: "FU", promote: false })).toBe(
      "☗5五歩打",
    );
    pos.board[idx(4, 3)] = { kind: "KA", color: "sente", promoted: false };
    expect(moveLabel(pos, { from: idx(4, 3), to: idx(2, 1), kind: "KA", promote: true })).toBe(
      "☗7二角成",
    );
  });
  it("hand order is strongest first without the king", () => {
    expect(HAND_ORDER).toEqual(["HI", "KA", "KI", "GI", "KE", "KY", "FU"]);
  });
});

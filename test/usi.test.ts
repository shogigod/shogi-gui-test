// Formal USI boundary tests: expectations from the USI protocol
// and the rules of shogi, never from implementation output.
import { describe, expect, it } from "vitest";
import { createGame, playMove, undoMove, type Game } from "../src/game";
import { allLegalMoves, idx, moveToUsi, squareToUsi, type Position } from "../src/shogi";
import {
  aiShouldMove,
  goCommand,
  parseBestmove,
  parseUsiInfo,
  parseUsiMoveGui,
  positionCommand,
} from "../src/usi";

// Empty board helper for constructed positions.
function bare(turn: "sente" | "gote" = "sente"): Position {
  return {
    board: Array.from({ length: 81 }, () => null),
    hands: { sente: {}, gote: {} },
    turn,
  };
}

describe("USI notation conversion", () => {
  it("formats squares and moves from board geometry", () => {
    expect(squareToUsi(idx(2, 6))).toBe("7g");
    expect(squareToUsi(idx(4, 0))).toBe("5a");
    expect(moveToUsi({ from: idx(2, 6), to: idx(2, 5), kind: "FU", promote: false })).toBe("7g7f");
    expect(moveToUsi({ from: idx(1, 7), to: idx(7, 1), kind: "KA", promote: true })).toBe("8h2b+");
    expect(moveToUsi({ from: null, to: idx(4, 4), kind: "FU", promote: false })).toBe("P*5e");
  });

  it("accepts a USI move only when legal in the position", () => {
    const start = createGame();
    const move = parseUsiMoveGui(start.positions[0], "7g7f");
    expect(move).toEqual({ from: idx(2, 6), to: idx(2, 5), kind: "FU", promote: false });
    expect(moveToUsi(move!)).toBe("7g7f");
    expect(parseUsiMoveGui(start.positions[0], "7g7e")).toBeNull();
    expect(parseUsiMoveGui(start.positions[0], "P*5e")).toBeNull();
    expect(parseUsiMoveGui(start.positions[0], "not-usi")).toBeNull();
    // Every legal move of a constructed drop position round-trips.
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(4, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.hands.sente = { FU: 1 };
    expect(parseUsiMoveGui(pos, "P*5e")).toEqual({
      from: null,
      to: idx(4, 4),
      kind: "FU",
      promote: false,
    });
    for (const legal of allLegalMoves(pos)) {
      expect(parseUsiMoveGui(pos, moveToUsi(legal))).toEqual(legal);
    }
  });
});

describe("USI command building", () => {
  it("builds position commands from the line up to the cursor", () => {
    expect(positionCommand(createGame())).toBe("position startpos");
    const after = playMove(createGame(), {
      from: idx(2, 6),
      to: idx(2, 5),
      kind: "FU",
      promote: false,
    })!;
    expect(positionCommand(after)).toBe("position startpos moves 7g7f");
    const afterTwo = playMove(after, {
      from: idx(6, 2),
      to: idx(6, 3),
      kind: "FU",
      promote: false,
    })!;
    expect(positionCommand(afterTwo)).toBe("position startpos moves 7g7f 3c3d");
    expect(positionCommand(undoMove(afterTwo))).toBe("position startpos moves 7g7f");
  });

  it("builds go commands with movetime and optional depth", () => {
    expect(goCommand(500)).toBe("go movetime 500");
    expect(goCommand(500, 3)).toBe("go movetime 500 depth 3");
    expect(goCommand(0)).toBe("go movetime 1");
  });
});

describe("USI response parsing", () => {
  it("parses info lines", () => {
    expect(parseUsiInfo("info depth 2 score cp 4 nodes 668 pv 2g2f 2b3c")).toEqual({
      depth: 2,
      scoreCp: 4,
      scoreMate: null,
      nodes: 668,
      pv: ["2g2f", "2b3c"],
    });
    expect(parseUsiInfo("info depth 3 score mate 3 nodes 1234 pv 5g5f")).toEqual({
      depth: 3,
      scoreCp: null,
      scoreMate: 3,
      nodes: 1234,
      pv: ["5g5f"],
    });
    expect(parseUsiInfo("bestmove 7g7f")).toBeNull();
  });

  it("parses bestmove lines", () => {
    expect(parseBestmove("bestmove 7g7f")).toBe("7g7f");
    expect(parseBestmove("bestmove resign")).toBe("resign");
    expect(parseBestmove("info depth 1 score cp 0 nodes 1")).toBeNull();
  });
});

describe("AI turn gating", () => {
  it("asks the engine only for the human's opposite turn at the cursor end", () => {
    const start = createGame();
    expect(aiShouldMove(start, "sente", true)).toBe(false);
    expect(aiShouldMove(start, "gote", true)).toBe(true);
    expect(aiShouldMove(start, "gote", false)).toBe(false);
    const after = playMove(start, { from: idx(2, 6), to: idx(2, 5), kind: "FU", promote: false })!;
    expect(aiShouldMove(after, "sente", true)).toBe(true);
    expect(aiShouldMove(after, "gote", true)).toBe(false);
    expect(aiShouldMove(undoMove(after), "sente", true)).toBe(false);
  });

  it("never asks the engine after a terminal position", () => {
    // Gote king 1一, sente gold 2二, rook 1九: gote is checkmated.
    const pos = bare("gote");
    pos.board[idx(8, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(7, 1)] = { kind: "KI", color: "sente", promoted: false };
    pos.board[idx(8, 8)] = { kind: "HI", color: "sente", promoted: false };
    pos.board[idx(7, 2)] = { kind: "FU", color: "sente", promoted: false };
    const mated: Game = { positions: [pos], played: [], cursor: 0 };
    expect(aiShouldMove(mated, "sente", true)).toBe(false);
  });

  it("never asks the engine while replaying a loaded record", () => {
    const game = { ...createGame(), recordClockMs: [{ senteMs: 0, goteMs: 0 }] };
    expect(aiShouldMove(game, "sente", true)).toBe(false);
  });
});

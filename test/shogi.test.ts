// Formal tests for the GUI move generation subset.
// Expectations come from the rules of shogi, not implementation output.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import {
  allLegalMoves,
  applyMove,
  dropMoves,
  idx,
  initialPosition,
  movesFrom,
  type Position,
} from "../src/shogi";

// Empty board helper for constructed positions.
function bare(): Position {
  return {
    board: Array.from({ length: 81 }, () => null),
    hands: { sente: {}, gote: {} },
    turn: "sente",
  };
}

describe("initial position", () => {
  it("has 40 pieces and 30 legal moves", () => {
    const pos = initialPosition();
    expect(pos.board.filter(Boolean)).toHaveLength(40);
    expect(allLegalMoves(pos)).toHaveLength(30);
  });
  it("pawn advances one square", () => {
    const pos = initialPosition();
    const moves = movesFrom(pos, idx(4, 6));
    expect(moves.map((m) => m.to)).toEqual([idx(4, 5)]);
  });
});

describe("captures, hands, drops", () => {
  it("captured piece enters hand demoted", () => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(0, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(4, 4)] = { kind: "HI", color: "sente", promoted: false };
    pos.board[idx(4, 2)] = { kind: "FU", color: "gote", promoted: true };
    const next = applyMove(pos, { from: idx(4, 4), to: idx(4, 2), kind: "HI", promote: true });
    expect(next.hands.sente.FU).toBe(1);
    expect(next.board[idx(4, 2)]?.promoted).toBe(true);
    expect(next.turn).toBe("gote");
  });
  it("nifu and dead-rank drops are excluded", () => {
    const pos = initialPosition();
    pos.hands.sente = { FU: 1, KE: 1 };
    const pawnDrops = dropMoves(pos, "FU");
    // Every file already has an unpromoted sente pawn: nifu everywhere.
    expect(pawnDrops).toHaveLength(0);
    const knightDrops = dropMoves(pos, "KE");
    expect(knightDrops.every((m) => Math.floor(m.to / 9) >= 2)).toBe(true);
    expect(knightDrops.length).toBeGreaterThan(0);
  });
});

describe("king safety", () => {
  it("pinned piece cannot expose the king", () => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(4, 7)] = { kind: "GI", color: "sente", promoted: false };
    pos.board[idx(4, 0)] = { kind: "HI", color: "gote", promoted: false };
    pos.board[idx(0, 0)] = { kind: "OU", color: "gote", promoted: false };
    const moves = movesFrom(pos, idx(4, 7));
    expect(moves.every((m) => m.to % 9 === 4)).toBe(true);
    expect(moves.length).toBeGreaterThan(0);
  });
});

describe("invariants under random legal play", () => {
  it("piece total and kings are conserved", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 60 }), (choices) => {
        let pos = initialPosition();
        for (const choice of choices) {
          const moves = allLegalMoves(pos);
          if (moves.length === 0) break;
          pos = applyMove(pos, moves[choice % moves.length]);
          const onBoard = pos.board.filter(Boolean).length;
          const inHands = (["sente", "gote"] as const).reduce(
            (sum, c) => sum + Object.values(pos.hands[c]).reduce((a, b) => a + (b ?? 0), 0),
            0,
          );
          expect(onBoard + inHands).toBe(40);
          expect(pos.board.filter((p) => p?.kind === "OU")).toHaveLength(2);
        }
      }),
      { numRuns: 30 },
    );
  });
});

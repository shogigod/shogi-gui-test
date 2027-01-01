import { describe, expect, it } from "vitest";
import { createGame, currentPosition, playMove } from "../src/game";
import { moveFromLib } from "../src/shogi";
import { parseUsiMove } from "shogi-js-test";

describe("book path replay", () => {
  it("plays a book move from a fresh game", () => {
    const game = createGame();
    const move = moveFromLib(currentPosition(game), parseUsiMove("2g2f"));
    // 2七 is index 61 (y=6, x=7) and 2六 is 52 (y=5, x=7).
    expect(move).toEqual({ from: 61, to: 52, kind: "FU", promote: false });
    expect(playMove(game, move)).not.toBeNull();
  });

  it("plays a two-move book path", () => {
    let game = createGame();
    for (const usi of ["2g2f", "8c8d"]) {
      const next = playMove(game, moveFromLib(currentPosition(game), parseUsiMove(usi)));
      expect(next).not.toBeNull();
      game = next!;
    }
    expect(game.cursor).toBe(2);
  });
});

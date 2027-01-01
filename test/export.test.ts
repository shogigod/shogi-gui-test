// Formal KIF export tests: expectations from the KIF format and the
// documented version header, never from implementation output.
import { describe, expect, it } from "vitest";
import { parseKifGame } from "shogi-js-test";
import { createGame, loadKif, playMove } from "../src/game";
import { copyText, downloadText, exportKif } from "../src/export";
import { idx } from "../src/shogi";

function playedTwoMoves() {
  let game = createGame();
  game = playMove(game, { from: idx(2, 6), to: idx(2, 5), kind: "FU", promote: false })!;
  game = playMove(game, { from: idx(6, 2), to: idx(6, 3), kind: "FU", promote: false })!;
  return game;
}

describe("KIF export", () => {
  it("starts with the version header and empty-game lines", () => {
    const kif = exportKif(createGame());
    const lines = kif.split("\n");
    expect(lines[0]).toBe("#KIF version=2.0 encoding=UTF-8");
    expect(kif).toContain("後手の持駒：なし");
    expect(kif).toContain("先手の持駒：なし");
    expect(kif).toContain("手数----指手---------消費時間--");
  });

  it("exports the played line up to the cursor as KIF moves", () => {
    const kif = exportKif(playedTwoMoves());
    expect(kif).toContain("７六歩(77)");
    expect(kif).toContain("３四歩(33)");
    // The headered export parses back to the same move sequence.
    const reparsed = parseKifGame(kif);
    expect(reparsed.moves.length).toBe(2);
    expect(reparsed.headerComments).toEqual(["KIF version=2.0 encoding=UTF-8"]);
  });

  it("re-exports a loaded record without duplicating the header", () => {
    const source = exportKif(playedTwoMoves());
    const game = loadKif(source);
    expect(exportKif(game).split("\n")).toEqual(source.split("\n"));
  });
});

describe("download and copy", () => {
  it("is unavailable outside a web document", () => {
    expect(downloadText("test.kif", "#KIF version=2.0 encoding=UTF-8\n")).toBe(false);
  });

  it("copy is unavailable without a clipboard", () => {
    expect(copyText("#KIF version=2.0 encoding=UTF-8\n")).toBe(false);
  });
});

// Formal tests for game state, check detection, and move labels.
// Expectations come from the rules of shogi, not implementation output.
import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { parseKi2Game } from "shogi-js-test";
import {
  checkedKingSquare,
  createGame,
  currentPosition,
  gameStatus,
  goToEnd,
  goToStart,
  jumpToMove,
  lastMove,
  loadKif,
  loadRecord,
  jumpToBranch,
  perpetualCheckLoser,
  playMove,
  recordClock,
  repetition,
  redoMove,
  undoMove,
} from "../src/game";
import {
  allLegalMoves,
  applyMove,
  dropMoves,
  HAND_ORDER,
  idx,
  initialPosition,
  isInCheck,
  moveLabel,
  squareName,
  type Position,
} from "../src/shogi";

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
    // No board pawn can reach 5五, so 打 is omitted.
    expect(moveLabel(pos, { from: null, to: idx(4, 4), kind: "FU", promote: false })).toBe(
      "☗5五歩",
    );
    pos.board[idx(4, 3)] = { kind: "KA", color: "sente", promoted: false };
    expect(moveLabel(pos, { from: idx(4, 3), to: idx(2, 1), kind: "KA", promote: true })).toBe(
      "☗7二角成",
    );
    // Declining the available promotion reads 不成.
    expect(moveLabel(pos, { from: idx(4, 3), to: idx(2, 1), kind: "KA", promote: false })).toBe(
      "☗7二角不成",
    );
  });
  it("same destination as the previous move reads 同", () => {
    // Bishop-exchange opening: 7六歩 3四歩 2二角成 同銀.
    let game = createGame();
    const play = (from: number, to: number, kind: "FU" | "KA" | "GI", promote = false) => {
      game = playMove(game, { from, to, kind, promote })!;
      expect(game).not.toBeNull();
    };
    play(idx(2, 6), idx(2, 5), "FU");
    play(idx(6, 2), idx(6, 3), "FU");
    play(idx(1, 7), idx(7, 1), "KA", true);
    play(idx(6, 0), idx(7, 1), "GI");
    expect(game.played.map((p) => p.label)).toEqual(["☗7六歩", "☖3四歩", "☗2二角成", "☖同銀"]);
  });
  it("ambiguous board moves carry 左/右, rival drops carry 打", () => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(0, 0)] = { kind: "OU", color: "gote", promoted: false };
    // Golds on 6八 and 4八 both reach 5八.
    pos.board[idx(3, 7)] = { kind: "KI", color: "sente", promoted: false };
    pos.board[idx(5, 7)] = { kind: "KI", color: "sente", promoted: false };
    expect(moveLabel(pos, { from: idx(3, 7), to: idx(4, 7), kind: "KI", promote: false })).toBe(
      "☗5八金左",
    );
    expect(moveLabel(pos, { from: idx(5, 7), to: idx(4, 7), kind: "KI", promote: false })).toBe(
      "☗5八金右",
    );
    // A gold in hand also reaches 5八: the drop needs 打, while the
    // board move stays unmarked (unmarked means the board piece).
    pos.board[idx(5, 7)] = null;
    pos.hands.sente = { KI: 1 };
    expect(moveLabel(pos, { from: null, to: idx(4, 7), kind: "KI", promote: false })).toBe(
      "☗5八金打",
    );
    expect(moveLabel(pos, { from: idx(3, 7), to: idx(4, 7), kind: "KI", promote: false })).toBe(
      "☗5八金",
    );
  });
  it("promoted piece and drop of its base kind need no disambiguation", () => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(0, 0)] = { kind: "OU", color: "gote", promoted: false };
    // と on 5六 reaches 5五; a pawn drop on 5五 is a different label,
    // so neither takes 打 or a disambiguation suffix.
    pos.board[idx(4, 5)] = { kind: "FU", color: "sente", promoted: true };
    pos.hands.sente = { FU: 1 };
    expect(moveLabel(pos, { from: idx(4, 5), to: idx(4, 4), kind: "FU", promote: false })).toBe(
      "☗5五と",
    );
    expect(moveLabel(pos, { from: null, to: idx(4, 4), kind: "FU", promote: false })).toBe(
      "☗5五歩",
    );
  });
  it("forced promotion still reads 成", () => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(0, 0)] = { kind: "OU", color: "gote", promoted: false };
    // A pawn on 5二 must promote on 5一; the label keeps 成.
    pos.board[idx(4, 1)] = { kind: "FU", color: "sente", promoted: false };
    expect(moveLabel(pos, { from: idx(4, 1), to: idx(4, 0), kind: "FU", promote: true })).toBe(
      "☗5一歩成",
    );
  });
  it("labels of distinct legal moves are distinct in random play", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 60 }), (choices) => {
        let pos = initialPosition();
        for (const choice of choices) {
          const moves = allLegalMoves(pos);
          if (moves.length === 0) break;
          const labels = moves.map((move) => moveLabel(pos, move));
          expect(new Set(labels).size).toBe(labels.length);
          pos = applyMove(pos, moves[choice % moves.length]);
        }
      }),
      { numRuns: 20 },
    );
  });
  it("hand order is strongest first without the king", () => {
    expect(HAND_ORDER).toEqual(["HI", "KA", "KI", "GI", "KE", "KY", "FU"]);
  });
});

describe("jump navigation", () => {
  // Two opening pawn moves: sente 7六歩, gote 3四歩.
  const twoMoves = () => {
    const first = playMove(createGame(), {
      from: idx(2, 6),
      to: idx(2, 5),
      kind: "FU",
      promote: false,
    })!;
    return playMove(first, { from: idx(6, 2), to: idx(6, 3), kind: "FU", promote: false })!;
  };
  it("jump to a move number shows that position and keeps the line", () => {
    const game = twoMoves();
    const atFirst = jumpToMove(game, 1);
    expect(atFirst.cursor).toBe(1);
    expect(currentPosition(atFirst).turn).toBe("gote");
    expect(lastMove(atFirst)?.to).toBe(idx(2, 5));
    // The redo branch survives a jump: redo and go-to-end still work.
    expect(currentPosition(redoMove(atFirst))).toBe(currentPosition(game));
    expect(goToEnd(atFirst).cursor).toBe(2);
    expect(goToStart(game).cursor).toBe(0);
    expect(lastMove(goToStart(game))).toBeNull();
    expect(currentPosition(goToStart(game)).turn).toBe("sente");
  });
  it("jump clamps outside the played line", () => {
    const game = twoMoves();
    expect(jumpToMove(game, -5).cursor).toBe(0);
    expect(jumpToMove(game, 99).cursor).toBe(2);
    expect(jumpToMove(game, 2)).toBe(game);
  });
  it("any jump target lands inside the line at the clamped cursor", () => {
    const game = twoMoves();
    fc.assert(
      fc.property(fc.integer({ min: -100, max: 100 }), (target) => {
        const jumped = jumpToMove(game, target);
        expect(jumped.cursor).toBe(Math.min(2, Math.max(0, target)));
        expect(jumped.played).toBe(game.played);
        expect(currentPosition(jumped)).toBe(game.positions[jumped.cursor]);
      }),
    );
  });
  it("playing from a jumped-back position truncates the old line", () => {
    const branched = playMove(jumpToMove(twoMoves(), 1), {
      from: idx(7, 2),
      to: idx(7, 3),
      kind: "FU",
      promote: false,
    })!;
    expect(branched.played.map((p) => p.label)).toEqual(["☗7六歩", "☖2四歩"]);
  });
});

describe("checked king square", () => {
  it("is null when the side to move is not in check", () => {
    expect(checkedKingSquare(createGame())).toBeNull();
  });
  it("names the attacked king square in check and in checkmate", () => {
    // Rook on the gote king file: check, king still has escapes.
    const pos = bare("gote");
    pos.board[idx(4, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(4, 4)] = { kind: "HI", color: "sente", promoted: false };
    expect(checkedKingSquare({ positions: [pos], played: [], cursor: 0 })).toBe(idx(4, 0));
    // Corner mate from the status tests: the mated king stays named.
    const mate = bare("gote");
    mate.board[idx(8, 0)] = { kind: "OU", color: "gote", promoted: false };
    mate.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    mate.board[idx(7, 1)] = { kind: "KI", color: "sente", promoted: false };
    mate.board[idx(8, 8)] = { kind: "HI", color: "sente", promoted: false };
    mate.board[idx(7, 2)] = { kind: "FU", color: "sente", promoted: false };
    const game = { positions: [mate], played: [], cursor: 0 };
    expect(gameStatus(game)).toBe("checkmate");
    expect(checkedKingSquare(game)).toBe(idx(8, 0));
  });
});

// KIF paste loading: live.shogi.or.jp style headers and move times.
describe("loadKif", () => {
  const kif = [
    "# --- Kifu for Windows Pro V7.50 棋譜ファイル ---",
    "開始日時：2026/01/01 10:00",
    "棋戦：テスト棋戦",
    "持ち時間：3時間",
    "手合割：平手",
    "先手：先手",
    "後手：後手",
    "手数----指手---------消費時間--",
    "   1 ７六歩(77)    ( 0:01/00:00:01)",
    "   2 ３四歩(33)    ( 0:01/00:00:01)",
    "   3 ２二角成(88)  ( 0:01/00:00:02)",
    "   4 同　銀(31)    ( 0:01/00:00:02)",
    "   5 投了",
  ].join("\n");
  it("loads as a replayable game from move 0", () => {
    const game = loadKif(kif);
    expect(game.cursor).toBe(0);
    expect(game.played).toHaveLength(4);
    expect(game.played[0].label).toBe("☗7六歩");
    const end = goToEnd(game);
    expect(currentPosition(end).hands.sente.KA).toBe(1);
    expect(currentPosition(end).turn).toBe("sente");
  });
  it("replay clock shows recorded consumed time, never real time", () => {
    const game = loadKif(kif);
    expect(recordClock(game)).toEqual({ senteMs: 0, goteMs: 0 });
    expect(recordClock(redoMove(game))).toEqual({ senteMs: 1000, goteMs: 0 });
    expect(recordClock(jumpToMove(game, 2))).toEqual({ senteMs: 1000, goteMs: 1000 });
    expect(recordClock(goToEnd(game))).toEqual({ senteMs: 2000, goteMs: 2000 });
    // Stepping back and forth is a pure function of the cursor.
    expect(recordClock(undoMove(goToEnd(game)))).toEqual({ senteMs: 2000, goteMs: 1000 });
  });
  it("rejects text that is not KIF", () => {
    expect(() => loadKif("not a kifu")).toThrow();
  });
});

// External record loading: a KI2 record parsed by shogi-js-test
// becomes a replayable game at move 0 through loadRecord.
describe("loadRecord", () => {
  it("loads a parsed KI2 record from move 0", () => {
    const game = loadRecord(parseKi2Game("▲７六歩 △３四歩 ▲２二角成 △同銀"));
    expect(game.cursor).toBe(0);
    expect(game.played).toHaveLength(4);
    expect(game.played[0].label).toBe("☗7六歩");
    expect(currentPosition(goToEnd(game)).hands.sente.KA).toBe(1);
  });
  it("a record without times reads 0:00 at every cursor", () => {
    const game = loadRecord(parseKi2Game("▲７六歩 △３四歩"));
    expect(recordClock(game)).toEqual({ senteMs: 0, goteMs: 0 });
    expect(recordClock(goToEnd(game))).toEqual({ senteMs: 0, goteMs: 0 });
  });
  it("a hand-played game has no recorded clock", () => {
    expect(recordClock(createGame())).toBeNull();
  });
  it("rejects a record with no moves", () => {
    expect(() => loadRecord(parseKi2Game(""))).toThrow();
  });
});

// Repetition: the same position (board, hands, turn) four times is
// a draw, unless one side gave check on every one of its moves in
// the cycle, in which case that side loses (perpetual check).
describe("repetition", () => {
  // Kings shuttle one square and back; the initial position recurs
  // every four moves, so the fourth occurrence lands at move 12.
  const shuttle = () => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(4, 0)] = { kind: "OU", color: "gote", promoted: false };
    let game = { positions: [pos], played: [], cursor: 0 } as ReturnType<typeof createGame>;
    const cycle: [number, number][] = [
      [idx(4, 8), idx(4, 7)],
      [idx(4, 0), idx(4, 1)],
      [idx(4, 7), idx(4, 8)],
      [idx(4, 1), idx(4, 0)],
    ];
    for (let round = 0; round < 3; round++) {
      for (const [from, to] of cycle) {
        game = playMove(game, { from, to, kind: "OU", promote: false })!;
        expect(game).not.toBeNull();
      }
    }
    return game;
  };
  it("fourth occurrence of the initial position is a draw", () => {
    const game = shuttle();
    expect(game.cursor).toBe(12);
    expect(repetition(game)).toEqual({
      type: "draw",
      occurrences: 4,
      perpetualCheckers: [],
    });
    expect(gameStatus(game)).toBe("repetition-draw");
    expect(perpetualCheckLoser(game)).toBeNull();
  });
  it("third occurrence is not yet a draw, and the cursor bounds the line", () => {
    const game = shuttle();
    const atThird = jumpToMove(game, 8);
    expect(repetition(atThird)).toEqual({ type: "none", occurrences: 3 });
    expect(gameStatus(atThird)).toBe("playing");
  });
  it("perpetual check loses for the checking side", () => {
    // Sente rook checks the gote king on the 1-file, king steps to
    // the 2-file, rook follows with check, king returns: sente
    // checks on every move of the four-move cycle.
    const pos = bare();
    pos.board[idx(0, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(8, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(7, 8)] = { kind: "HI", color: "sente", promoted: false };
    let game = { positions: [pos], played: [], cursor: 0 } as ReturnType<typeof createGame>;
    const cycle: [number, number, "OU" | "HI"][] = [
      [idx(7, 8), idx(8, 8), "HI"],
      [idx(8, 0), idx(7, 0), "OU"],
      [idx(8, 8), idx(7, 8), "HI"],
      [idx(7, 0), idx(8, 0), "OU"],
    ];
    for (let round = 0; round < 3; round++) {
      for (const [from, to, kind] of cycle) {
        game = playMove(game, { from, to, kind, promote: false })!;
        expect(game).not.toBeNull();
      }
    }
    expect(repetition(game)).toEqual({
      type: "perpetual-check",
      occurrences: 4,
      loser: "sente",
    });
    expect(gameStatus(game)).toBe("perpetual-check");
    expect(perpetualCheckLoser(game)).toBe("sente");
  });
});

// Uchifuzume: a pawn drop that checkmates is illegal, while the
// same mating drop with another piece is legal. Adjudication is
// the library's; the GUI must surface it in input and validation.
describe("uchifuzume", () => {
  it("mating pawn drop is not a legal move, mating rook drop is", () => {
    // Gote king 1一; sente golds 2三 and 3二 cover 1二, 2一, 2二,
    // so a pawn dropped on 1二 would mate and is forbidden.
    const pos = bare();
    pos.board[idx(8, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(7, 2)] = { kind: "KI", color: "sente", promoted: false };
    pos.board[idx(6, 1)] = { kind: "KI", color: "sente", promoted: false };
    pos.hands.sente = { FU: 1, HI: 1 };
    expect(isInCheck(pos, "gote")).toBe(false);
    expect(dropMoves(pos, "FU").some((move) => move.to === idx(8, 1))).toBe(false);
    const game = { positions: [pos], played: [], cursor: 0 };
    expect(playMove(game, { from: null, to: idx(8, 1), kind: "FU", promote: false })).toBeNull();
    // A rook dropped on the same square mates legally.
    const mated = playMove(game, { from: null, to: idx(8, 1), kind: "HI", promote: false });
    expect(mated).not.toBeNull();
    expect(gameStatus(mated!)).toBe("checkmate");
  });
});

// Association disambiguation (上・寄・引・左・右・直): expectations
// are the Japan Shogi Association's own notation examples, with
// ranks written as kanji here. A unique action stands alone; a
// unique relative position stands alone; otherwise both are written.
describe("association disambiguation", () => {
  // Place sente pieces on a bare board with both kings, then label.
  const label = (
    pieces: [number, number, "KI" | "GI" | "FU" | "HI", boolean][],
    from: [number, number],
    to: [number, number],
    kind: "KI" | "GI" | "FU" | "HI",
  ): string => {
    const pos = bare();
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(4, 0)] = { kind: "OU", color: "gote", promoted: false };
    for (const [x, y, pieceKind, promoted] of pieces) {
      pos.board[idx(x, y)] = { kind: pieceKind, color: "sente", promoted };
    }
    return moveLabel(pos, {
      from: idx(from[0], from[1]),
      to: idx(to[0], to[1]),
      kind,
      promote: false,
    });
  };
  it("unique action stands alone: 上 against 寄, 上 against 引", () => {
    // Golds 9三 and 7二 both reach 8二.
    const golds: [number, number, "KI", boolean][] = [
      [0, 2, "KI", false],
      [2, 1, "KI", false],
    ];
    expect(label(golds, [0, 2], [1, 1], "KI")).toBe("☗8二金上");
    expect(label(golds, [2, 1], [1, 1], "KI")).toBe("☗8二金寄");
    // Golds 4三 and 3一 both reach 3二.
    const golds2: [number, number, "KI", boolean][] = [
      [5, 2, "KI", false],
      [6, 0, "KI", false],
    ];
    expect(label(golds2, [5, 2], [6, 1], "KI")).toBe("☗3二金上");
    expect(label(golds2, [6, 0], [6, 1], "KI")).toBe("☗3二金引");
  });
  it("same action falls back to 左/右, straight gold reads 直", () => {
    // Golds 9二 and 7二 both move up to 8一.
    const golds: [number, number, "KI", boolean][] = [
      [0, 1, "KI", false],
      [2, 1, "KI", false],
    ];
    expect(label(golds, [0, 1], [1, 0], "KI")).toBe("☗8一金左");
    expect(label(golds, [2, 1], [1, 0], "KI")).toBe("☗8一金右");
    // Golds 8九 and 7九 both reach 7八; the straight one is 直.
    const golds2: [number, number, "KI", boolean][] = [
      [1, 8, "KI", false],
      [2, 8, "KI", false],
    ];
    expect(label(golds2, [1, 8], [2, 7], "KI")).toBe("☗7八金左");
    expect(label(golds2, [2, 8], [2, 7], "KI")).toBe("☗7八金直");
  });
  it("three or more rivals combine position and action when needed", () => {
    // と金 on 7九, 8九, 9九, 9八, 8七 all reach 8八.
    const tokins: [number, number, "FU", boolean][] = [
      [2, 8, "FU", true],
      [1, 8, "FU", true],
      [0, 8, "FU", true],
      [0, 7, "FU", true],
      [1, 6, "FU", true],
    ];
    expect(label(tokins, [2, 8], [1, 7], "FU")).toBe("☗8八と右");
    expect(label(tokins, [1, 8], [1, 7], "FU")).toBe("☗8八と直");
    expect(label(tokins, [0, 8], [1, 7], "FU")).toBe("☗8八と左上");
    expect(label(tokins, [0, 7], [1, 7], "FU")).toBe("☗8八と寄");
    expect(label(tokins, [1, 6], [1, 7], "FU")).toBe("☗8八と引");
  });
  it("dragon never reads 直: straight dragon ranks as 右", () => {
    // Dragons 9九 and 8九 both reach 8八.
    const dragons: [number, number, "HI", boolean][] = [
      [0, 8, "HI", true],
      [1, 8, "HI", true],
    ];
    expect(label(dragons, [0, 8], [1, 7], "HI")).toBe("☗8八龍左");
    expect(label(dragons, [1, 8], [1, 7], "HI")).toBe("☗8八龍右");
  });
  it("left and right are from the mover's seat for gote too", () => {
    // Gote golds 2二 and 4二 both move sideways to 3二; from the
    // gote seat the 2二 gold is on the left.
    const pos = bare("gote");
    pos.board[idx(4, 8)] = { kind: "OU", color: "sente", promoted: false };
    pos.board[idx(4, 0)] = { kind: "OU", color: "gote", promoted: false };
    pos.board[idx(7, 1)] = { kind: "KI", color: "gote", promoted: false };
    pos.board[idx(5, 1)] = { kind: "KI", color: "gote", promoted: false };
    expect(moveLabel(pos, { from: idx(7, 1), to: idx(6, 1), kind: "KI", promote: false })).toBe(
      "☖3二金左",
    );
    expect(moveLabel(pos, { from: idx(5, 1), to: idx(6, 1), kind: "KI", promote: false })).toBe(
      "☖3二金右",
    );
  });
});

// Auto branch preservation: playing a different move at an earlier
// cursor saves the displaced future as a branch instead of
// destroying it, and jumping to a branch swaps lines safely.
describe("auto branch preservation", () => {
  const branched = () => {
    let game = createGame();
    game = playMove(game, { from: idx(2, 6), to: idx(2, 5), kind: "FU", promote: false })!; // 7六歩
    game = playMove(game, { from: idx(6, 2), to: idx(6, 3), kind: "FU", promote: false })!; // 3四歩
    game = undoMove(game); // cursor 1: gote to move
    return playMove(game, { from: idx(4, 2), to: idx(4, 3), kind: "FU", promote: false })!; // 4四歩
  };

  it("playing a different move preserves the displaced future as a branch", () => {
    const game = branched();
    expect(game.played.map((played) => played.label)).toEqual(["☗7六歩", "☖5四歩"]);
    expect(game.branches).toHaveLength(1);
    const branch = game.branches![0]!;
    expect(branch.at).toBe(1);
    expect(branch.played.map((played) => played.label)).toEqual(["☖3四歩"]);
    expect(branch.positions).toHaveLength(1);
  });

  it("replaying the recorded move advances the cursor without branching", () => {
    let game = createGame();
    game = playMove(game, { from: idx(2, 6), to: idx(2, 5), kind: "FU", promote: false })!;
    game = playMove(game, { from: idx(6, 2), to: idx(6, 3), kind: "FU", promote: false })!;
    game = undoMove(game);
    game = playMove(game, { from: idx(6, 2), to: idx(6, 3), kind: "FU", promote: false })!;
    expect(game.cursor).toBe(2);
    expect(game.branches).toBeUndefined();
    expect(game.played.map((played) => played.label)).toEqual(["☗7六歩", "☖3四歩"]);
  });

  it("jumping to a branch swaps lines and auto-saves the displaced suffix", () => {
    let game = branched();
    game = jumpToBranch(game, game.branches![0]!.id);
    expect(game.played.map((played) => played.label)).toEqual(["☗7六歩", "☖3四歩"]);
    expect(game.cursor).toBe(2);
    expect(game.branches).toHaveLength(1);
    // The branch slot now holds the swapped-out 5四歩 line.
    expect(game.branches![0]!.played.map((played) => played.label)).toEqual(["☖5四歩"]);
    // And back again: the other line comes back intact.
    game = jumpToBranch(game, game.branches![0]!.id);
    expect(game.played.map((played) => played.label)).toEqual(["☗7六歩", "☖5四歩"]);
    expect(game.branches![0]!.played.map((played) => played.label)).toEqual(["☖3四歩"]);
  });

  it("branches accumulate across separate branch points", () => {
    let game = branched();
    game = jumpToBranch(game, game.branches![0]!.id);
    game = undoMove(game); // cursor 1: gote to move
    game = playMove(game, { from: idx(6, 2), to: idx(6, 3), kind: "FU", promote: false })!; // recorded move: redo
    expect(game.branches).toHaveLength(1);
    game = undoMove(game);
    game = playMove(game, { from: idx(5, 2), to: idx(5, 3), kind: "FU", promote: false })!; // different: second branch
    expect(game.branches).toHaveLength(2);
    const labels = game.branches!.map((b) => b.played[0]!.label).sort();
    expect(labels).toEqual(["☖3四歩", "☖5四歩"].sort());
  });
});

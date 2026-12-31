// Formal tests for one-move step navigation.
// Expectations come from cursor semantics, not implementation output.
import { describe, expect, it } from "vitest";
import { createGame, jumpToMove, loadKif, redoMove, undoMove } from "../src/game";
import {
  arrowKeyAction,
  canStepBack,
  canStepForward,
  STEP_BACK_LABEL,
  STEP_FORWARD_LABEL,
} from "../src/nav";

// Two-move record: both sides push a pawn.
const KIF = ["手合割：平手", "1 ７六歩(77)", "2 ３四歩(33)"].join("\n");

describe("step buttons", () => {
  it("labels are angle brackets, not Undo and Redo", () => {
    expect(STEP_BACK_LABEL).toBe("<");
    expect(STEP_FORWARD_LABEL).toBe(">");
  });
  it("fresh game can step neither way", () => {
    const game = createGame();
    expect(canStepBack(game)).toBe(false);
    expect(canStepForward(game)).toBe(false);
  });
  it("loaded record at move 0 can only step forward", () => {
    const game = loadKif(KIF);
    expect(game.cursor).toBe(0);
    expect(canStepBack(game)).toBe(false);
    expect(canStepForward(game)).toBe(true);
  });
  it("middle of a record can step both ways, one move at a time", () => {
    const game = redoMove(loadKif(KIF));
    expect(game.cursor).toBe(1);
    expect(canStepBack(game)).toBe(true);
    expect(canStepForward(game)).toBe(true);
    expect(undoMove(game).cursor).toBe(0);
    expect(redoMove(game).cursor).toBe(2);
  });
  it("end of a record can only step back", () => {
    const game = jumpToMove(loadKif(KIF), 2);
    expect(canStepBack(game)).toBe(true);
    expect(canStepForward(game)).toBe(false);
  });
});

describe("arrow keys", () => {
  it("left steps back and right steps forward", () => {
    expect(arrowKeyAction("ArrowLeft")).toBe("back");
    expect(arrowKeyAction("ArrowRight")).toBe("forward");
  });
  it("other keys are not navigation", () => {
    for (const key of ["ArrowUp", "ArrowDown", "Enter", " ", "a"]) {
      expect(arrowKeyAction(key)).toBeNull();
    }
  });
});

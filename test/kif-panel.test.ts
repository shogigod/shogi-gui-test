// Formal tests for the collapsible KIF paste panel.
// Expectations come from the panel specification: KIF is a long
// text, so the textarea is wide and tall, folded into a menu
// section that starts closed and folds away after a load.
import { describe, expect, it } from "vitest";
import {
  KIF_PANEL_INITIALLY_OPEN,
  KIF_TEXTAREA_HEIGHT,
  KIF_TEXTAREA_ROWS,
  kifPanelOpenAfterLoad,
  toggleKifPanel,
} from "../src/kif-panel";
import { loadKif } from "../src/game";

describe("KIF paste panel", () => {
  it("starts folded so the board is unobstructed", () => {
    expect(KIF_PANEL_INITIALLY_OPEN).toBe(false);
  });

  it("toggles open and closed from the menu header", () => {
    expect(toggleKifPanel(false)).toBe(true);
    expect(toggleKifPanel(true)).toBe(false);
    expect(toggleKifPanel(toggleKifPanel(false))).toBe(false);
  });

  it("textarea fits a long KIF text: many lines at once", () => {
    // A real KIF runs to hundreds of lines; the box must show a
    // substantial block, not a single-line strip.
    expect(KIF_TEXTAREA_ROWS).toBeGreaterThanOrEqual(10);
    expect(KIF_TEXTAREA_HEIGHT).toBeGreaterThanOrEqual(200);
  });

  it("folds away after a successful load, stays open on failure", () => {
    expect(kifPanelOpenAfterLoad(true)).toBe(false);
    expect(kifPanelOpenAfterLoad(false)).toBe(true);
  });

  it("pasted KIF still loads into a replayable game", () => {
    const kif = [
      "手合割：平手",
      "先手：A",
      "後手：B",
      "手数----指手---------消費時間--",
      "   1 ７六歩(77)   ( 0:01/00:00:01)",
      "   2 ３四歩(33)   ( 0:01/00:00:01)",
    ].join("\n");
    const game = loadKif(kif);
    expect(game.played).toHaveLength(2);
    expect(game.cursor).toBe(0);
  });
});

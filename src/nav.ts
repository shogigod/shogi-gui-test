// One-move step navigation: labels, enablement, and arrow keys.
import type { Game } from "./game";

// Button glyphs for stepping one move back and forward.
export const STEP_BACK_LABEL = "<";
export const STEP_FORWARD_LABEL = ">";

// Stepping back needs a played move behind the cursor.
export const canStepBack = (game: Game): boolean => game.cursor > 0;

// Stepping forward needs a played move ahead of the cursor.
export const canStepForward = (game: Game): boolean => game.cursor < game.played.length;

// Arrow keys step one move; every other key is not navigation.
export function arrowKeyAction(key: string): "back" | "forward" | null {
  if (key === "ArrowLeft") return "back";
  if (key === "ArrowRight") return "forward";
  return null;
}

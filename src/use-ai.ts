// React bridge between the GUI and any USI engine handle.
import { useEffect, useState } from "react";
import { currentPosition, type Game } from "./game";
import type { Color, Move } from "./shogi";
import {
  aiShouldMove,
  goCommand,
  parseBestmove,
  parseUsiInfo,
  parseUsiMoveGui,
  positionCommand,
  type UsiEngineFactory,
  type UsiInfo,
} from "./usi";

// Host-supplied engine and playing preferences.
export interface AiOptions {
  factory: UsiEngineFactory;
  humanColor: Color;
  movetimeMs: number;
  maxDepth?: number;
}

// Visible status of one engine turn.
export interface AiState {
  thinking: boolean;
  info: UsiInfo | null;
  error: string | null;
}

// Drive one engine search when the cursor is at an AI turn.
// Disposing the handle cancels an in-flight search.
export function useUsiAi(
  game: Game,
  ai: AiOptions | undefined,
  onMove: (move: Move) => void,
): AiState {
  const [state, setState] = useState<AiState>({ thinking: false, info: null, error: null });

  useEffect(() => {
    setState((previous) => ({ ...previous, error: null, info: null }));
    if (!ai || !aiShouldMove(game, ai.humanColor, true)) {
      setState((previous) => ({ ...previous, thinking: false }));
      return;
    }
    let cancelled = false;
    const engine = ai.factory();
    setState({ thinking: true, info: null, error: null });
    const unsubscribe = engine.onLine((line) => {
      if (cancelled) return;
      if (line.startsWith("info string ")) {
        setState((previous) => ({ ...previous, error: line.slice(12), thinking: false }));
        return;
      }
      const info = parseUsiInfo(line);
      if (info) setState((previous) => ({ ...previous, info }));
      const best = parseBestmove(line);
      if (best === null) return;
      if (best === "resign") {
        setState((previous) => ({ ...previous, thinking: false, error: "engine resigns" }));
        return;
      }
      const move = parseUsiMoveGui(currentPosition(game), best);
      if (move) onMove(move);
      else
        setState((previous) => ({
          ...previous,
          thinking: false,
          error: `illegal USI move ${best}`,
        }));
    });
    engine.send("usi");
    engine.send("isready");
    engine.send(positionCommand(game));
    engine.send(goCommand(ai.movetimeMs, ai.maxDepth));
    return () => {
      cancelled = true;
      unsubscribe();
      engine.dispose();
    };
  }, [game, ai, onMove]);

  return state;
}

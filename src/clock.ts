// Elapsed thinking-time clock, one accumulator per side.
// No time control (main time, byoyomi, increment) is defined yet;
// this only measures how long each side has spent to move.
import type { Color } from "./shogi";

// Accumulated milliseconds per side plus the last tick timestamp.
export interface GameClock {
  senteMs: number;
  goteMs: number;
  lastMs: number;
}

// Fresh clock starting at the given timestamp.
export function createClock(nowMs: number): GameClock {
  return { senteMs: 0, goteMs: 0, lastMs: nowMs };
}

// Advance to nowMs, charging the elapsed span to the active side.
// A null active side (game over) charges nobody. A backwards clock
// reading charges nothing and never moves lastMs backwards.
export function advanceClock(clock: GameClock, nowMs: number, active: Color | null): GameClock {
  const delta = Math.max(0, nowMs - clock.lastMs);
  const lastMs = Math.max(clock.lastMs, nowMs);
  if (active === null || delta === 0) return { ...clock, lastMs };
  return active === "sente"
    ? { ...clock, senteMs: clock.senteMs + delta, lastMs }
    : { ...clock, goteMs: clock.goteMs + delta, lastMs };
}

// Format elapsed milliseconds as m:ss, or h:mm:ss past one hour.
export function formatClock(ms: number): string {
  const totalSeconds = Math.floor(Math.max(0, ms) / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);
  const ss = String(seconds).padStart(2, "0");
  if (hours === 0) return `${minutes}:${ss}`;
  return `${hours}:${String(minutes).padStart(2, "0")}:${ss}`;
}

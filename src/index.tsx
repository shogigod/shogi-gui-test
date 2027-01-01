// Public entry for embedded viewers and hosts.
// Consumers pin this package by git sha and import from src/index;
// the app entry (index.js / web/main.tsx) stays for standalone use.
export { default as App } from "../App";
export { default as BookApp } from "../src/BookApp";
export { parseBookDb, type Book, type BookEntry, type BookMove } from "./book";
export { loadKif, loadRecord, type Game } from "./game";
export { createWebUsiWorker } from "./usi-web";
export type { AppMode } from "./mode";
export type { AiOptions, AiState } from "./use-ai";
export {
  aiShouldMove,
  goCommand,
  parseBestmove,
  parseUsiInfo,
  parseUsiMoveGui,
  positionCommand,
  type UsiEngineFactory,
  type UsiEngineHandle,
  type UsiInfo,
} from "./usi";
export {
  moveToUsi,
  squareToUsi,
  type BaseKind,
  type Color,
  type Move,
  type Position,
} from "./shogi";
export type { Orientation } from "./view";

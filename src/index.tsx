// Public entry for external viewers embedding the board.
// Consumers pin this package by git sha and import from src/index;
// the app entry (index.js / web/main.tsx) stays for standalone use.
export { default as App } from "../App";
export { loadKif, loadRecord, type Game } from "./game";

// Pure book editing operations for the GUI's book editor. Positions
// are entries keyed by canonical SFEN (board, hands, side to move);
// the candidate order inside an entry is the preference order.
// Editing never invents values: added candidates are unvalued
// ("none" columns), so an edited book stays hand-made.
import { applyMove, formatSfen, initialPosition, parseSfen, parseUsiMove } from "shogi-js-test";
import { type Book, type BookEntry, type BookMove } from "./book";

// Canonical position key (board, hands, side to move; ply ignored).
function keyOf(sfen: string): string {
  return formatSfen(parseSfen(sfen)).split(" ").slice(0, 3).join(" ");
}

// Canonical position key after one move from a position SFEN.
function keyAfter(sfen: string, usi: string): string {
  return keyOf(formatSfen(applyMove(parseSfen(sfen), parseUsiMove(usi))));
}

// The canonical SFEN of the initial position.
function startSfen(): string {
  return formatSfen(initialPosition());
}

function startKey(): string {
  return keyOf(startSfen());
}

// Shallow-immutable copy: entries and their move lists are cloned, so
// edits never touch the previous state.
function cloneBook(book: Book): Book {
  const entries: BookEntry[] = book.entries.map((entry) => ({
    ...entry,
    moves: entry.moves.map((move) => ({ ...move })),
  }));
  return { ...book, entries, byKey: new Map(entries.map((entry) => [entry.key, entry])) };
}

const UNVALUED: BookMove = { usi: "", reply: null, score: null, depth: null, count: null };

// Append the missing candidate links along one played path from the
// initial position. Existing candidates stay in place; new ones are
// appended unvalued at the end of the preference order. The final
// position stays implicit: it gains an entry only once it has
// candidates of its own.
export function addBookLine(book: Book, usiMoves: readonly string[]): Book {
  if (usiMoves.length === 0) return book;
  const next = cloneBook(book);
  let sfen = startSfen();
  for (const usi of usiMoves) {
    const key = keyOf(sfen);
    let entry = next.byKey.get(key);
    if (entry === undefined) {
      entry = { sfen, key, moves: [] };
      next.entries.push(entry);
      next.byKey.set(key, entry);
    }
    if (!entry.moves.some((move) => move.usi === usi)) {
      entry.moves.push({ ...UNVALUED, usi });
    }
    sfen = formatSfen(applyMove(parseSfen(sfen), parseUsiMove(usi)));
  }
  return next;
}

// Remove one candidate. With withPositions, also delete the entries
// that become reachable only through the removed move: its whole
// subtree, minus any position still reachable from the initial
// position (transpositions keep shared positions alive). Without it,
// the child position survives as a deliberate orphan, which a book
// engine can still reach by transposition.
export function removeBookCandidate(
  book: Book,
  key: string,
  usi: string,
  withPositions: boolean,
): Book {
  const next = cloneBook(book);
  const entry = next.byKey.get(key);
  if (entry === undefined) return book;
  const childKey = keyAfter(entry.sfen, usi);
  entry.moves = entry.moves.filter((move) => move.usi !== usi);
  if (!withPositions) return next;
  // Subtree of the removed move's child, in the edited book.
  const doomed = new Set<string>();
  const queue = [childKey];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const doomedEntry = next.byKey.get(current);
    if (doomedEntry === undefined || doomed.has(current)) continue;
    doomed.add(current);
    for (const move of doomedEntry.moves) {
      queue.push(keyAfter(doomedEntry.sfen, move.usi));
    }
  }
  // Everything still reachable from the initial position survives.
  const safe = new Set<string>();
  const root = next.byKey.get(startKey());
  if (root !== undefined) {
    const reach = [startKey()];
    while (reach.length > 0) {
      const current = reach.shift()!;
      if (safe.has(current)) continue;
      const kept = next.byKey.get(current);
      if (kept === undefined) continue;
      safe.add(current);
      for (const move of kept.moves) {
        reach.push(keyAfter(kept.sfen, move.usi));
      }
    }
  }
  next.entries = next.entries.filter(
    (candidate) => !doomed.has(candidate.key) || safe.has(candidate.key),
  );
  next.byKey = new Map(next.entries.map((candidate) => [candidate.key, candidate]));
  return next;
}

// Move one candidate within its preference order; no-op at the edges.
export function moveBookCandidate(book: Book, key: string, usi: string, delta: -1 | 1): Book {
  const next = cloneBook(book);
  const entry = next.byKey.get(key);
  if (entry === undefined) return book;
  const index = entry.moves.findIndex((move) => move.usi === usi);
  const target = index + delta;
  if (index === -1 || target < 0 || target >= entry.moves.length) return book;
  const [moved] = entry.moves.splice(index, 1);
  entry.moves.splice(target, 0, moved!);
  return next;
}

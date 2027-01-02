// YaneuraOu DB2016 text book format (*.db) parsing, as written by
// ShogiHome's book editor. Format: the header line
// "#YANEURAOU-DB2016 1.00", optional "#" meta lines such as
// "# NOE:N", then per position one "sfen <SFEN>" line followed by
// candidate move lines "<move> [<reply>|none] <score>|none
// <depth>|none <count>|none". Candidates are unvalued ("none") in a
// hand-made book; their file order is the preference order. Sources:
// the YaneuraOu DB2016 format documentation,
// https://yaneuraou.yaneu.com/2016/02/05/standard-shogi-book-format/,
// the YaneuraOu wiki page 定跡の作成, and ShogiHome's
// src/background/book/yaneuraou.ts.
import { applyMove, formatSfen, parseSfen, parseUsiMove } from "shogi-js-test";
import { fromLib, moveFromLib, moveLabel, moveToUsi } from "./shogi";

export interface BookMove {
  usi: string;
  // Expected reply, or null for the reply-less four-token form and
  // for the "none" placeholder.
  reply: string | null;
  // Evaluation, search depth, and registration count; null when the
  // book records none (the literal "none" columns).
  score: number | null;
  depth: number | null;
  count: number | null;
}

export interface BookEntry {
  // The SFEN exactly as written in the file.
  sfen: string;
  // Canonical normalized key: formatted from the parsed position, so
  // spellings that differ only in the trailing ply do not split.
  key: string;
  moves: BookMove[];
}

export interface Book {
  header: string;
  entries: BookEntry[];
  // SFEN-key lookup over entries.
  byKey: Map<string, BookEntry>;
}

export type BookResult = { ok: true; book: Book } | { ok: false; error: string };

const HEADER = "#YANEURAOU-DB2016 1.00";
const USI_MOVE = /^(?:[1-9][a-i][1-9][a-i]\+?|[PLNSGBR]\*[1-9][a-i])$/;
const INTEGER = /^-?[0-9]+$/;

// Parse one book file's text.
export function parseBookDb(text: string): BookResult {
  const lines = text.split(/\r?\n/);
  const first = lines.findIndex((line) => line.trim() !== "");
  if (first === -1) return { ok: false, error: "empty book file" };
  if (lines[first]!.trim() !== HEADER) {
    return { ok: false, error: `expected header line "${HEADER}"` };
  }
  const entries: BookEntry[] = [];
  const byKey = new Map<string, BookEntry>();
  let current: BookEntry | null = null;
  for (let i = first + 1; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line === "" || line.startsWith("#")) continue;
    if (line.startsWith("sfen ")) {
      const sfen = line.slice(5).trim();
      let key: string;
      try {
        // Canonical position key: board, hands, and side to move
        // (ply ignored), consistent with the App's position matching.
        key = formatSfen(parseSfen(sfen)).split(" ").slice(0, 3).join(" ");
      } catch (error) {
        return { ok: false, error: `line ${i + 1}: invalid SFEN (${message(error)})` };
      }
      if (byKey.has(key)) {
        return { ok: false, error: `line ${i + 1}: duplicate position ${key}` };
      }
      current = { sfen, key, moves: [] };
      entries.push(current);
      byKey.set(key, current);
      continue;
    }
    const move = parseBookMove(line);
    if (!move.ok) return { ok: false, error: `line ${i + 1}: ${move.error}` };
    if (current === null) {
      return { ok: false, error: `line ${i + 1}: move line before any sfen line` };
    }
    current.moves.push(move.value);
  }
  const empty = entries.find((entry) => entry.moves.length === 0);
  if (empty !== undefined) {
    return { ok: false, error: `position without move lines: ${empty.sfen}` };
  }
  if (entries.length === 0) {
    return { ok: false, error: "no positions in book" };
  }
  return { ok: true, book: { header: HEADER, entries, byKey } };
}

// One candidate move line: five tokens with a reply ("none" allowed)
// or four tokens in the reply-less form. Score, depth, and count are
// integers or the literal "none" (registered without a value).
function parseBookMove(line: string): { ok: true; value: BookMove } | { ok: false; error: string } {
  const tokens = line.split(/\s+/);
  if (tokens.length !== 4 && tokens.length !== 5) {
    return { ok: false, error: "expected 4 or 5 whitespace-separated tokens" };
  }
  const [usi, second, score, depth, count] = tokens as string[];
  if (!USI_MOVE.test(usi)) return { ok: false, error: `invalid USI move ${usi}` };
  let reply: string | null = null;
  let rest: string[];
  if (tokens.length === 5) {
    reply = second === "none" ? null : second!;
    rest = [score!, depth!, count!];
  } else {
    rest = [second!, score!, depth!];
  }
  if (!rest.every((token) => token === "none" || INTEGER.test(token))) {
    return { ok: false, error: "score, depth, and count must be integers or none" };
  }
  return {
    ok: true,
    value: {
      usi,
      reply,
      score: rest[0] === "none" ? null : Number(rest[0]),
      depth: rest[1] === "none" ? null : Number(rest[1]),
      count: rest[2] === "none" ? null : Number(rest[2]),
    },
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Canonical DB2016 serialization: entries sorted by normalized SFEN
// (ply written as 1, matching ShogiHome's export), candidate lines in
// preference order, unvalued columns as "none", count omitted when
// absent, no trailing whitespace. Entries without candidates are
// skipped: such a position stays implicit as a link target.
export function serializeBook(book: Book): string {
  const normalized = (sfen: string): string => {
    const fields = sfen.trim().split(/\s+/);
    return `${fields.slice(0, 3).join(" ")} 1`;
  };
  const lines = [HEADER];
  const sorted = [...book.entries].sort((a, b) =>
    normalized(a.sfen) < normalized(b.sfen) ? -1 : 1,
  );
  for (const entry of sorted) {
    if (entry.moves.length === 0) continue;
    lines.push(`sfen ${normalized(entry.sfen)}`);
    for (const move of entry.moves) {
      // Canonical project form is the four-token reply-less line
      // "<move> <value> <depth> <num>", with "none" for omitted numbers.
      // The five-token form (with an expected reply) is kept only when the
      // book actually carries one, so editing this project's books never
      // emits a line its validator would reject.
      const score = move.score === null ? "none" : String(move.score);
      const depth = move.depth === null ? "none" : String(move.depth);
      const count = move.count === null ? "none" : String(move.count);
      if (move.reply !== null) {
        lines.push(`${move.usi} ${move.reply} ${score} ${depth} ${count}`);
      } else {
        lines.push(`${move.usi} ${score} ${depth} ${count}`);
      }
    }
  }
  return lines.join("\n") + "\n";
}

// Presentation tree: every book position with a natural move path
// name in Japanese (kifu notation) and English (USI coordinates).
// Entries unreachable from a root (malformed books) are omitted.
export type BookMoveText = { ja: string; en: string };

export interface BookNodeCandidate {
  move: BookMove;
  text: BookMoveText;
  childKey: string;
}

export interface BookNode {
  key: string;
  entry: BookEntry;
  name: BookMoveText;
  candidates: BookNodeCandidate[];
}

export interface BookTree {
  roots: BookNode[];
  nodesByKey: Map<string, BookNode>;
  byKey: Map<string, BookEntry>;
  parentOf: Map<string, { fromKey: string; move: BookMove }>;
}

// Build the presentation tree from a parsed book. The first entry
// without a parent starts a root; children are matched by the
// canonical position key (ply ignored).
export function buildBookTree(book: Book): BookTree {
  const parentOf = new Map<string, { fromKey: string; move: BookMove }>();
  for (const entry of book.entries) {
    const position = parseSfen(entry.sfen);
    for (const move of entry.moves) {
      // Canonical position key: board, hands, and side to move (ply
      // ignored), consistent with entry keys.
      const childKey = formatSfen(applyMove(position, parseUsiMove(move.usi)))
        .split(" ")
        .slice(0, 3)
        .join(" ");
      if (!parentOf.has(childKey)) {
        parentOf.set(childKey, { fromKey: entry.key, move });
      }
    }
  }
  const nodesByKey = new Map<string, BookNode>();
  const tree: BookTree = { roots: [], nodesByKey, byKey: book.byKey, parentOf };
  const build = (
    entry: BookEntry,
    name: BookMoveText,
    libPosition: ReturnType<typeof parseSfen>,
    lastGuiTo: number | null,
  ): BookNode => {
    const existing = nodesByKey.get(entry.key);
    if (existing !== undefined) return existing;
    const node: BookNode = { key: entry.key, entry, name, candidates: [] };
    nodesByKey.set(entry.key, node);
    const guiPosition = fromLib(libPosition);
    for (const move of entry.moves) {
      const libMove = parseUsiMove(move.usi);
      const guiMove = moveFromLib(guiPosition, libMove);
      const childLibPosition = applyMove(libPosition, libMove);
      const childKey = formatSfen(childLibPosition).split(" ").slice(0, 3).join(" ");
      const text: BookMoveText = {
        ja: moveLabel(guiPosition, guiMove, lastGuiTo),
        en: moveToUsi(guiMove),
      };
      const childEntry = book.byKey.get(childKey);
      if (childEntry !== undefined) {
        build(
          childEntry,
          { ja: `${name.ja} ${text.ja}`, en: `${name.en} ${text.en}` },
          childLibPosition,
          guiMove.to,
        );
      }
      node.candidates.push({ move, text, childKey });
    }
    return node;
  };
  for (const entry of book.entries) {
    if (!parentOf.has(entry.key)) {
      const libPosition = parseSfen(entry.sfen);
      tree.roots.push(build(entry, { ja: "開始局面", en: "Initial position" }, libPosition, null));
    }
  }
  return tree;
}

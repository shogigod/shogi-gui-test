// YaneuraOu DB2016 text book format (*.db) parsing.
// Format: the header line "#YANEURAOU-DB2016 1.00", optional "#" meta
// lines such as "# NOE:N", then per position one "sfen <SFEN>" line
// followed by candidate move lines "<move> [<reply>|none] <score>
// <depth> <count>". The reply field is the four-token book-test
// variant when absent. Sources: the YaneuraOu DB2016 format
// documentation, https://yaneuraou.yaneu.com/2016/02/05/standard-shogi-book-format/
// and the YaneuraOu wiki page 定跡の作成.
import { formatSfen, parseSfen } from "shogi-js-test";

export interface BookMove {
  usi: string;
  // Expected reply, or null for the reply-less four-token form and
  // for the "none" placeholder.
  reply: string | null;
  score: number;
  depth: number;
  count: number;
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
        key = formatSfen(parseSfen(sfen));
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
// or four tokens in the reply-less form.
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
  if (!rest.every((token) => INTEGER.test(token))) {
    return { ok: false, error: "score, depth, and count must be integers" };
  }
  return {
    ok: true,
    value: {
      usi,
      reply,
      score: Number(rest[0]),
      depth: Number(rest[1]),
      count: Number(rest[2]),
    },
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

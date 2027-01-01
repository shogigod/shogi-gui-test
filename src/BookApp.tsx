// Book viewer: browse an opening book as a 定跡手リスト (candidate
// move lists in natural notation), navigating the position tree with
// a breadcrumb. The board is display-only in this component.
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { buildBookTree, parseBookDb, type BookMoveText, type BookTree } from "./book";
import { applyMove as libApplyMove, parseSfen as libParseSfen, parseUsiMove } from "shogi-js-test";
import { fromLib } from "./shogi";
import App from "../App";

const COLUMN_WIDTH = "min(92vw, 540px)" as unknown as number;

// Registered interface languages; adding a language is one entry here.
const BOOK_LANGS = ["ja", "en"] as const;
export type BookLang = (typeof BOOK_LANGS)[number];
const LANG_LABELS: Record<BookLang, string> = { ja: "日本語", en: "English" };

// One visited position: canonical key plus its library position.
interface PathNode {
  key: string;
  libPosition: ReturnType<typeof libParseSfen>;
}

type ParsedTree = { ok: true; tree: BookTree } | { ok: false; error: string };

function parseTree(bookText: string): ParsedTree {
  const parsed = parseBookDb(bookText);
  if (!parsed.ok) return parsed;
  return { ok: true, tree: buildBookTree(parsed.book) };
}

export default function BookApp({
  bookText,
  lang: langProp,
  onLangChange,
}: {
  bookText: string;
  lang?: BookLang;
  onLangChange?: (lang: BookLang) => void;
}): React.JSX.Element {
  const [parsed] = useState<ParsedTree>(() => parseTree(bookText));
  const [langState, setLangState] = useState<BookLang>("ja");
  const lang = langProp ?? langState;
  const [path, setPath] = useState<PathNode[] | null>(null);

  const tree = parsed.ok ? parsed.tree : null;
  const root = tree !== null && tree.roots.length > 0 ? tree.roots[0] : null;

  // The browsing path starts at the book root and extends through
  // chosen moves; positions outside the book end the path.
  const current: PathNode[] = useMemo(() => {
    if (tree === null || root === null) return [];
    if (path === null || !isDescendantPath(tree, path)) {
      return [{ key: root.key, libPosition: libParseSfen(root.entry.sfen) }];
    }
    return path;
  }, [tree, root, path]);

  const last = current[current.length - 1]!;
  const node = tree !== null ? (tree.nodesByKey.get(last.key) ?? null) : null;
  const inBook = node !== null;

  const t = (moveText: BookMoveText): string => moveText[lang];

  // Navigate to a child position, extending the breadcrumb.
  const follow = (childKey: string, libPosition: ReturnType<typeof libParseSfen>): void => {
    setPath([...current, { key: childKey, libPosition }]);
  };

  const back = (): void => {
    if (current.length > 1) setPath(current.slice(0, -1));
  };

  if (!parsed.ok || tree === null || root === null) {
    return (
      <View style={styles.root}>
        <Text style={styles.error}>
          {parsed.ok ? (lang === "ja" ? "空の定跡です" : "empty book") : parsed.error}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={styles.row}>
        <Text style={styles.header}>
          {lang === "ja"
            ? `${tree.nodesByKey.size}局面の定跡`
            : `Opening book, ${tree.nodesByKey.size} positions`}
        </Text>
        <View style={styles.langRow}>
          {BOOK_LANGS.map((code) => (
            <Pressable
              key={code}
              accessibilityLabel={`Language ${LANG_LABELS[code]}`}
              onPress={() => {
                if (onLangChange !== undefined) onLangChange(code);
                else setLangState(code);
              }}
              style={[styles.langButton, code === lang ? styles.langActive : null]}
            >
              <Text style={styles.buttonText}>{LANG_LABELS[code]}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Pressable
        accessibilityLabel="Back to previous position"
        onPress={back}
        disabled={current.length === 1}
        style={[styles.backButton, current.length === 1 ? styles.disabled : null]}
      >
        <Text style={styles.buttonText}>{lang === "ja" ? "← 戻る" : "← Back"}</Text>
      </Pressable>
      <Text style={styles.positionName}>{nameOf(tree, current, lang)[lang]}</Text>
      <App
        key={last.key}
        initialGame={{ positions: [fromLib(last.libPosition)], played: [], cursor: 0 }}
        mode="viewer"
        interactive={false}
      />
      <Text style={styles.sectionTitle}>{lang === "ja" ? "定跡手" : "Book moves"}</Text>
      {inBook && node !== null && node.candidates.length > 0 ? (
        <View style={styles.moveGrid}>
          {node.candidates.map((candidate, index) => (
            <Pressable
              key={candidate.move.usi}
              accessibilityLabel={`Book move ${t(candidate.text)}`}
              onPress={() =>
                follow(
                  candidate.childKey,
                  libApplyMove(last.libPosition, parseUsiMove(candidate.move.usi)),
                )
              }
              style={[styles.moveButton, index === 0 ? styles.best : null]}
            >
              <Text style={styles.moveText}>
                {t(candidate.text)}
                {index === 0 ? " ★" : ""}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text style={styles.note}>
          {lang === "ja" ? "この局面の定跡手はありません" : "No book moves from this position"}
        </Text>
      )}
      <Text style={styles.sectionTitle}>{lang === "ja" ? "定跡の局面一覧" : "Book positions"}</Text>
      <ScrollView style={styles.entryList}>
        {[...tree.nodesByKey.values()].map((nodeItem) => (
          <Pressable
            key={nodeItem.key}
            accessibilityLabel={`Book position ${nodeItem.name[lang]}`}
            onPress={() => setPath(pathTo(tree, nodeItem.key))}
            style={[styles.entry, nodeItem.key === last.key ? styles.selected : null]}
          >
            <Text style={styles.entryText} numberOfLines={1}>
              {nodeItem.name[lang]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

// Whether the path is still a valid chain of candidate moves.
function isDescendantPath(tree: BookTree, path: PathNode[]): boolean {
  if (path.length === 0) return false;
  if (!tree.nodesByKey.has(path[0]!.key)) return false;
  for (let i = 1; i < path.length; i++) {
    const node = tree.nodesByKey.get(path[i - 1]!.key);
    if (node === undefined) return false;
    if (!node.candidates.some((candidate) => candidate.childKey === path[i]!.key)) {
      return false;
    }
  }
  return true;
}

// Breadcrumb of natural names from the root to one node, per language.
function nameOf(tree: BookTree, path: PathNode[], lang: BookLang): BookMoveText {
  const lastKey = path[path.length - 1]!.key;
  const chain: string[] = [];
  let cursor = lastKey;
  while (tree.parentOf.has(cursor)) {
    const parentKey = tree.parentOf.get(cursor)!.fromKey;
    const node = tree.nodesByKey.get(parentKey);
    const candidate = node?.candidates.find((c) => c.childKey === cursor);
    if (node === undefined || candidate === undefined) break;
    chain.unshift(candidate.text[lang]);
    cursor = parentKey;
  }
  const rootNode = tree.nodesByKey.get(cursor);
  if (rootNode === undefined) {
    return lang === "ja"
      ? { ja: "(不明な局面)", en: "(unknown position)" }
      : { ja: "(不明な局面)", en: "(unknown position)" };
  }
  return {
    ja: [rootNode.name.ja, ...chain].join(" "),
    en: [rootNode.name.en, ...chain].join(" "),
  };
}

// Rebuild the breadcrumb path from the root to one node.
function pathTo(tree: BookTree, key: string): PathNode[] {
  const keys: string[] = [key];
  let cursor = key;
  while (tree.parentOf.has(cursor)) {
    cursor = tree.parentOf.get(cursor)!.fromKey;
    keys.unshift(cursor);
  }
  const path: PathNode[] = [];
  let libPosition = libParseSfen(tree.nodesByKey.get(keys[0]!)!.entry.sfen);
  for (const nodeKey of keys) {
    path.push({ key: nodeKey, libPosition });
    const node = tree.nodesByKey.get(nodeKey);
    if (node === undefined) break;
    const next = node.candidates.find(
      (candidate) => candidate.childKey === keys[keys.indexOf(nodeKey) + 1],
    );
    if (next === undefined) break;
    libPosition = libApplyMove(libPosition, parseUsiMove(next.move.usi));
  }
  return path;
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", paddingVertical: 8, gap: 6, backgroundColor: "#faf6ee" },
  row: {
    width: COLUMN_WIDTH,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  header: { fontSize: 14, fontWeight: "bold" },
  langRow: { flexDirection: "row", gap: 4 },
  langButton: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "#333",
    borderRadius: 6,
  },
  langActive: { backgroundColor: "#8a6d3b" },
  buttonText: { color: "#fff", fontSize: 12 },
  backButton: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#333",
    borderRadius: 6,
  },
  disabled: { opacity: 0.4 },
  positionName: { width: COLUMN_WIDTH, fontSize: 13, fontFamily: "monospace" },
  sectionTitle: { width: COLUMN_WIDTH, fontSize: 13, fontWeight: "bold", marginTop: 2 },
  moveGrid: { width: COLUMN_WIDTH, flexDirection: "row", flexWrap: "wrap", gap: 4 },
  moveButton: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: "#e8cf9f",
    borderRadius: 4,
  },
  best: { backgroundColor: "#ffd54f" },
  moveText: { fontSize: 12 },
  entryList: { width: COLUMN_WIDTH, maxHeight: 110 },
  entry: { paddingHorizontal: 6, paddingVertical: 3 },
  selected: { backgroundColor: "#ffd54f" },
  entryText: { fontSize: 11, fontFamily: "monospace" },
  note: { width: COLUMN_WIDTH, fontSize: 12, color: "#555" },
  error: { width: COLUMN_WIDTH, textAlign: "center", fontSize: 14, color: "#b71c1c" },
});

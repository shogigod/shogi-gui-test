// Book viewer: browse a YaneuraOu DB2016 (*.db) opening book, with
// each entry shown on the board and its candidate moves listed.
// The board is the shared App in viewer mode; free exploration stays
// local until another book position is chosen.
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { parseBookDb, type BookEntry } from "./book";
import { playMove, type Game } from "./game";
import {
  applyMove as libApplyMove,
  formatSfen,
  parseSfen as libParseSfen,
  parseUsiMove,
} from "shogi-js-test";
import { fromLib, type Move } from "./shogi";
import App from "../App";

const COLUMN_WIDTH = "min(92vw, 540px)" as unknown as number;

export default function BookApp({ bookText }: { bookText: string }): React.JSX.Element {
  const parsed = useMemo(() => parseBookDb(bookText), [bookText]);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // Free exploration off the book position; null shows the entry.
  const [exploration, setExploration] = useState<Game | null>(null);

  const entry: BookEntry | null = useMemo(() => {
    if (!parsed.ok) return null;
    if (selectedKey !== null && parsed.book.byKey.has(selectedKey)) {
      return parsed.book.byKey.get(selectedKey)!;
    }
    return parsed.book.entries[0] ?? null;
  }, [parsed, selectedKey]);

  const [position, setPosition] = useState(() =>
    entry !== null ? libParseSfen(entry.sfen) : null,
  );
  const positionKey = position !== null ? formatSfen(position) : null;
  const inBook = positionKey !== null && parsed.ok && parsed.book.byKey.has(positionKey);

  const selectEntry = (key: string): void => {
    setSelectedKey(key);
    setExploration(null);
    if (parsed.ok) {
      const found = parsed.book.byKey.get(key);
      if (found) setPosition(libParseSfen(found.sfen));
    }
  };

  const chooseBookMove = (usi: string): void => {
    if (position === null) return;
    try {
      setPosition(libApplyMove(position, parseUsiMove(usi)));
      setExploration(null);
    } catch {
      // A book move that is illegal here (corrupt book): keep the board.
    }
  };

  if (!parsed.ok) {
    return (
      <View style={styles.root}>
        <Text style={styles.error}>{parsed.error}</Text>
      </View>
    );
  }
  const book = parsed.book;
  const filtered = search
    ? book.entries.filter(
        (candidate) => candidate.key.includes(search) || candidate.sfen.includes(search),
      )
    : book.entries;
  const shownKey = positionKey ?? "";
  const shownGame =
    exploration ??
    (position !== null ? { positions: [fromLib(position)], played: [], cursor: 0 } : null);
  const entryMoves = entry !== null && positionKey === entry.key ? entry.moves : [];

  return (
    <View style={styles.root}>
      <Text style={styles.header}>
        {book.entries.length} positions · {book.header}
      </Text>
      <TextInput
        accessibilityLabel="Search positions"
        value={search}
        onChangeText={setSearch}
        placeholder="filter by SFEN"
        style={styles.search}
      />
      <ScrollView style={styles.entryList}>
        {filtered.map((candidate) => (
          <Pressable
            key={candidate.key}
            accessibilityLabel={`Book position ${candidate.key}`}
            onPress={() => selectEntry(candidate.key)}
            style={[
              styles.entry,
              entry !== null && candidate.key === entry.key ? styles.selected : null,
            ]}
          >
            <Text style={styles.entryText} numberOfLines={1}>
              {candidate.key} · {candidate.moves.length} move
              {candidate.moves.length === 1 ? "" : "s"}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      {entry !== null && shownGame !== null ? (
        <>
          <App
            key={shownKey}
            initialGame={shownGame}
            mode="viewer"
            onMove={(move: Move) =>
              setExploration((game) => playMove(game ?? shownGame, move) ?? game)
            }
          />
          <Text style={styles.note}>
            {inBook ? `In book: ${positionKey}` : `Position not in book (${positionKey ?? ""})`}
          </Text>
          {inBook ? null : (
            <Pressable
              accessibilityLabel="Back to book position"
              onPress={() => selectEntry(entry.key)}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Back</Text>
            </Pressable>
          )}
          <Text style={styles.sectionTitle}>Book moves</Text>
          <View style={styles.moveGrid}>
            {entryMoves.map((move) => (
              <Pressable
                key={move.usi}
                accessibilityLabel={`Book move ${move.usi}`}
                onPress={() => chooseBookMove(move.usi)}
                style={styles.moveButton}
              >
                <Text style={styles.moveText}>
                  {move.usi}
                  {move.reply !== null ? ` → ${move.reply}` : ""}
                  {` · ${move.score} · d${move.depth} · ×${move.count}`}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", paddingVertical: 8, gap: 6, backgroundColor: "#faf6ee" },
  header: { width: COLUMN_WIDTH, textAlign: "center", fontSize: 14, fontWeight: "bold" },
  search: {
    width: COLUMN_WIDTH,
    borderWidth: 1,
    borderColor: "#8a6d3b",
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontSize: 12,
  },
  entryList: { width: COLUMN_WIDTH, maxHeight: 110 },
  entry: { paddingHorizontal: 6, paddingVertical: 3 },
  selected: { backgroundColor: "#ffd54f" },
  entryText: { fontSize: 11, fontFamily: "monospace" },
  note: { fontSize: 11, color: "#555" },
  sectionTitle: { width: COLUMN_WIDTH, fontSize: 13, fontWeight: "bold" },
  moveGrid: { width: COLUMN_WIDTH, flexDirection: "row", flexWrap: "wrap", gap: 4 },
  moveButton: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: "#e8cf9f",
    borderRadius: 4,
  },
  moveText: { fontSize: 11 },
  button: { paddingHorizontal: 10, paddingVertical: 4, backgroundColor: "#333", borderRadius: 6 },
  buttonText: { color: "#fff", fontSize: 12 },
  error: { width: COLUMN_WIDTH, textAlign: "center", fontSize: 14, color: "#b71c1c" },
});

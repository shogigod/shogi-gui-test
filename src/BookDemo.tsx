// Book viewer host: paste a YaneuraOu DB2016 (*.db) book, or fetch
// ./book/book.db when the deployment carries one, and browse it on
// the shared board from shogigod-gui.
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native-web";
import BookApp from "./BookApp";

const COLUMN_WIDTH = "min(92vw, 540px)" as unknown as number;

// A two-position format example for the Load example button; UI
// sample text, not repository book data.
const EXAMPLE = [
  "#YANEURAOU-DB2016 1.00",
  "# NOE:2",
  "sfen lnsgkgsnl/1r5b1/ppppppppp/9/9/9/PPPPPPPPP/1B5R1/LNSGKGSNL b - 1",
  "7g7f 3c3d 0 32 2",
  "2g2f 3c3d 0 24 1",
  "sfen lnsgkgsnl/1r5b1/ppppppppp/9/9/2P6/PP1PPPPPP/1B5R1/LNSGKGSNL w - 2",
  "3c3d 2g2f 0 32 1",
].join("\n");

export default function BookDemo(): React.JSX.Element {
  const [text, setText] = useState("");
  const [loaded, setLoaded] = useState<string | null>(null);

  // Serve a book placed at ./book/book.db in the deployment, if any.
  useEffect(() => {
    let cancelled = false;
    fetch("./book/book.db")
      .then((response) => (response.ok ? response.text() : Promise.reject(response.status)))
      .then((body) => {
        if (!cancelled && body.trim().length > 0) setLoaded(body);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (loaded !== null) {
    return (
      <View style={styles.root}>
        <Text style={styles.title}>shogigod book viewer</Text>
        <BookApp bookText={loaded} />
        <Pressable
          accessibilityLabel="Load another book"
          onPress={() => setLoaded(null)}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Load another book</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Text style={styles.title}>shogigod book viewer</Text>
      <Text style={styles.note}>
        Paste a YaneuraOu DB2016 (*.db) book, or deploy one at ./book/book.db beside this page.
      </Text>
      <TextInput
        accessibilityLabel="Paste book"
        multiline
        numberOfLines={10}
        textAlignVertical="top"
        value={text}
        onChangeText={setText}
        placeholder="#YANEURAOU-DB2016 1.00 ..."
        style={styles.input}
      />
      <View style={styles.row}>
        <Pressable
          accessibilityLabel="Load book"
          onPress={() => setLoaded(text)}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Load book</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Load example"
          onPress={() => setLoaded(EXAMPLE)}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Load example</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Clear book"
          onPress={() => setText("")}
          style={styles.button}
        >
          <Text style={styles.buttonText}>Clear</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", paddingVertical: 10, gap: 6, backgroundColor: "#faf6ee" },
  title: { width: COLUMN_WIDTH, textAlign: "center", fontSize: 22, fontWeight: "bold" },
  note: { width: COLUMN_WIDTH, fontSize: 12, color: "#555", textAlign: "center" },
  input: {
    width: COLUMN_WIDTH,
    height: 160,
    borderWidth: 1,
    borderColor: "#8a6d3b",
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 11,
    fontFamily: "monospace",
  },
  row: { width: COLUMN_WIDTH, flexDirection: "row", gap: 8, justifyContent: "center" },
  button: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#333", borderRadius: 6 },
  buttonText: { color: "#fff", fontSize: 13 },
});

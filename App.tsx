// Shogi board GUI: one React Native codebase for every platform.
import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  applyMove,
  dropMoves,
  initialPosition,
  movesFrom,
  pieceLabel,
  PIECE_LABEL,
  type BaseKind,
  type Move,
  type Position,
} from "./src/shogi";

type Selection =
  | { type: "square"; square: number }
  | { type: "hand"; kind: Exclude<BaseKind, "OU"> }
  | null;

// Root component with board, hands, and move input.
export default function App(): React.JSX.Element {
  const [position, setPosition] = useState<Position>(initialPosition);
  const [selection, setSelection] = useState<Selection>(null);
  const [pending, setPending] = useState<Move[] | null>(null);
  const [history, setHistory] = useState<Move[]>([]);

  // Legal targets for the current selection.
  const targets = useMemo<Move[]>(() => {
    if (!selection) return [];
    return selection.type === "square"
      ? movesFrom(position, selection.square)
      : dropMoves(position, selection.kind);
  }, [position, selection]);

  // Commit a chosen move.
  const commit = (move: Move): void => {
    setPosition(applyMove(position, move));
    setHistory([...history, move]);
    setSelection(null);
    setPending(null);
  };

  // Handle a board square tap.
  const onSquare = (square: number): void => {
    const options = targets.filter((m) => m.to === square);
    if (options.length === 1) return commit(options[0]);
    if (options.length > 1) return setPending(options);
    const piece = position.board[square];
    setSelection(piece?.color === position.turn ? { type: "square", square } : null);
  };

  // Render one hand row.
  const handRow = (color: "sente" | "gote"): React.JSX.Element => (
    <View style={styles.handRow}>
      <Text style={styles.handLabel}>{color === "sente" ? "☗" : "☖"}</Text>
      {(Object.entries(position.hands[color]) as [BaseKind, number][]).map(([kind, count]) => (
        <Pressable
          key={kind}
          disabled={position.turn !== color}
          onPress={() => setSelection({ type: "hand", kind: kind as Exclude<BaseKind, "OU"> })}
          style={[
            styles.handPiece,
            selection?.type === "hand" && selection.kind === kind ? styles.selected : null,
          ]}
        >
          <Text style={styles.pieceText}>
            {PIECE_LABEL[kind]}
            {count > 1 ? count : ""}
          </Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Shogi</Text>
      <Text style={styles.status}>
        {position.turn === "sente" ? "☗ Sente" : "☖ Gote"} to move · {history.length} moves
      </Text>
      {handRow("gote")}
      <View style={styles.board}>
        {position.board.map((piece, square) => (
          <Pressable
            key={square}
            onPress={() => onSquare(square)}
            style={[
              styles.square,
              selection?.type === "square" && selection.square === square ? styles.selected : null,
              targets.some((m) => m.to === square) ? styles.target : null,
            ]}
          >
            {piece ? (
              <Text
                style={[
                  styles.pieceText,
                  piece.color === "gote" ? styles.gotePiece : null,
                  piece.promoted ? styles.promoted : null,
                ]}
              >
                {pieceLabel(piece)}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </View>
      {handRow("sente")}
      {pending ? (
        <View style={styles.choiceRow}>
          <Text style={styles.status}>Promote?</Text>
          {pending.map((move) => (
            <Pressable
              key={String(move.promote)}
              onPress={() => commit(move)}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{move.promote ? "成" : "不成"}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <Pressable
        onPress={() => {
          setPosition(initialPosition());
          setHistory([]);
          setSelection(null);
          setPending(null);
        }}
        style={styles.button}
      >
        <Text style={styles.buttonText}>Reset</Text>
      </Pressable>
    </View>
  );
}

// Layout styles shared by all platforms.
const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, gap: 8 },
  title: { fontSize: 28, fontWeight: "bold" },
  status: { fontSize: 16 },
  board: {
    width: "min(92vw, 540px)" as unknown as number,
    aspectRatio: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    borderWidth: 2,
    borderColor: "#333",
    backgroundColor: "#f0d9a8",
  },
  square: {
    width: "11.111%",
    height: "11.111%",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0.5,
    borderColor: "#8a6d3b",
  },
  selected: { backgroundColor: "#ffd54f" },
  target: { backgroundColor: "#a5d6a7" },
  pieceText: { fontSize: 20 },
  gotePiece: { transform: [{ rotate: "180deg" }] },
  promoted: { color: "#b71c1c" },
  handRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  handLabel: { fontSize: 18 },
  handPiece: { paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: "#8a6d3b" },
  choiceRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  button: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#333", borderRadius: 6 },
  buttonText: { color: "#fff", fontSize: 16 },
});

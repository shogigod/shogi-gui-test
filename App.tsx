// Shogi board GUI: one React Native codebase for every platform.
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  createGame,
  currentPosition,
  gameStatus,
  lastMove,
  playMove,
  redoMove,
  undoMove,
  type Game,
} from "./src/game";
import {
  dropMoves,
  HAND_ORDER,
  movesFrom,
  pieceLabel,
  PIECE_LABEL,
  squareName,
  type BaseKind,
  type Move,
} from "./src/shogi";

type Selection =
  | { type: "square"; square: number }
  | { type: "hand"; kind: Exclude<BaseKind, "OU"> }
  | null;

// Root component with board, hands, move input, and history.
export default function App(): React.JSX.Element {
  const [game, setGame] = useState<Game>(createGame);
  const [selection, setSelection] = useState<Selection>(null);
  const [pending, setPending] = useState<Move[] | null>(null);
  const position = currentPosition(game);
  const status = gameStatus(game);
  const last = lastMove(game);
  const over = status === "checkmate" || status === "no-legal-moves";

  // Legal targets for the current selection.
  const targets = useMemo<Move[]>(() => {
    if (!selection || over) return [];
    return selection.type === "square"
      ? movesFrom(position, selection.square)
      : dropMoves(position, selection.kind);
  }, [position, selection, over]);

  // Commit a chosen move through validated game state.
  const commit = (move: Move): void => {
    const next = playMove(game, move);
    if (next) setGame(next);
    setSelection(null);
    setPending(null);
  };

  // Handle a board square tap.
  const onSquare = (square: number): void => {
    const options = targets.filter((m) => m.to === square);
    if (options.length === 1) return commit(options[0]);
    if (options.length > 1) return setPending(options);
    const piece = position.board[square];
    setSelection(piece?.color === position.turn && !over ? { type: "square", square } : null);
  };

  // Clear transient input state after history navigation.
  const navigate = (next: Game): void => {
    setGame(next);
    setSelection(null);
    setPending(null);
  };

  // Render one hand row in canonical order.
  const handRow = (color: "sente" | "gote"): React.JSX.Element => (
    <View style={styles.handRow}>
      <Text style={styles.handLabel}>{color === "sente" ? "☗" : "☖"}</Text>
      {HAND_ORDER.filter((kind) => position.hands[color][kind]).map((kind) => {
        const count = position.hands[color][kind] ?? 0;
        return (
          <Pressable
            key={kind}
            disabled={position.turn !== color || over}
            accessibilityLabel={`${color} hand ${PIECE_LABEL[kind]} ${count}`}
            onPress={() => setSelection({ type: "hand", kind })}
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
        );
      })}
    </View>
  );

  // Status line: turn, check, or game end.
  const statusText = over
    ? `${position.turn === "sente" ? "☖ Gote" : "☗ Sente"} wins (${status})`
    : `${position.turn === "sente" ? "☗ Sente" : "☖ Gote"} to move${status === "check" ? " · check" : ""}`;

  return (
    <View style={styles.root}>
      <Text style={styles.title}>Shogi</Text>
      <Text style={styles.status}>
        {statusText} · {game.cursor} moves
      </Text>
      {handRow("gote")}
      <View style={styles.coordRow}>
        {[9, 8, 7, 6, 5, 4, 3, 2, 1].map((file) => (
          <Text key={file} style={styles.coord}>
            {file}
          </Text>
        ))}
      </View>
      <View style={styles.board}>
        {position.board.map((piece, square) => (
          <Pressable
            key={square}
            accessibilityLabel={`${squareName(square)}${piece ? ` ${pieceLabel(piece)}` : ""}`}
            onPress={() => onSquare(square)}
            style={[
              styles.square,
              last && (last.to === square || last.from === square) ? styles.lastMove : null,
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
      <View style={styles.choiceRow}>
        <Pressable
          disabled={game.cursor === 0}
          onPress={() => navigate(undoMove(game))}
          style={[styles.button, game.cursor === 0 ? styles.disabled : null]}
        >
          <Text style={styles.buttonText}>Undo</Text>
        </Pressable>
        <Pressable
          disabled={game.cursor >= game.played.length}
          onPress={() => navigate(redoMove(game))}
          style={[styles.button, game.cursor >= game.played.length ? styles.disabled : null]}
        >
          <Text style={styles.buttonText}>Redo</Text>
        </Pressable>
        <Pressable onPress={() => navigate(createGame())} style={styles.button}>
          <Text style={styles.buttonText}>Reset</Text>
        </Pressable>
      </View>
      <ScrollView style={styles.moveList}>
        {game.played.slice(0, game.cursor).map((played, i) => (
          <Text key={i} style={styles.moveText}>
            {i + 1}. {played.label}
          </Text>
        ))}
      </ScrollView>
    </View>
  );
}

// Layout styles shared by all platforms.
const styles = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16, gap: 8 },
  title: { fontSize: 28, fontWeight: "bold" },
  status: { fontSize: 16 },
  coordRow: {
    width: "min(92vw, 540px)" as unknown as number,
    flexDirection: "row",
  },
  coord: { width: "11.111%", textAlign: "center", fontSize: 12 },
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
  lastMove: { backgroundColor: "#ffe082" },
  pieceText: { fontSize: 20 },
  gotePiece: { transform: [{ rotate: "180deg" }] },
  promoted: { color: "#b71c1c" },
  handRow: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36 },
  handLabel: { fontSize: 18 },
  handPiece: { paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1, borderColor: "#8a6d3b" },
  choiceRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  button: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#333", borderRadius: 6 },
  disabled: { opacity: 0.4 },
  buttonText: { color: "#fff", fontSize: 16 },
  moveList: { maxHeight: 120, minWidth: 160 },
  moveText: { fontSize: 14 },
});

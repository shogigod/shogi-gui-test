// Shogi board GUI: one React Native codebase for every platform.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { advanceClock, createClock, formatClock, startClock, type GameClock } from "./src/clock";
import {
  checkedKingSquare,
  createGame,
  currentPosition,
  gameStatus,
  goToEnd,
  goToStart,
  jumpToBranch,
  jumpToMove,
  lastMove,
  loadKif,
  perpetualCheckLoser,
  recordClock,
  playMove,
  redoMove,
  undoMove,
  type Game,
} from "./src/game";
import {
  dropMoves,
  fromLib,
  HAND_ORDER,
  moveFromLib,
  moveLabel,
  moveToUsi,
  movesFrom,
  pieceLabel,
  PIECE_LABEL,
  squareName,
  type BaseKind,
  type Color,
  type Move,
} from "./src/shogi";
import {
  arrowKeyAction,
  canStepBack,
  canStepForward,
  STEP_BACK_LABEL,
  STEP_FORWARD_LABEL,
} from "./src/nav";
import {
  KIF_PANEL_INITIALLY_OPEN,
  KIF_TEXTAREA_HEIGHT,
  KIF_TEXTAREA_ROWS,
  kifPanelOpenAfterLoad,
  toggleKifPanel,
} from "./src/kif-panel";
import { pieceImageRotated, pieceImageSource } from "./src/piece-images";
import { copyText, downloadText, exportKif } from "./src/export";
import { buildBookTree, parseBookDb, type BookTree } from "./src/book";
import { BOOK_LANGS, BOOK_LANG_LABELS, type BookLang } from "./src/bookLangs";
import {
  applyMove as libApplyMove,
  parseSfen as libParseSfen,
  parseUsiMove as libParseUsiMove,
} from "shogi-js-test";
import { displayFiles, displayRanks, displaySquares, farColor, type Orientation } from "./src/view";
import { useUsiAi, type AiOptions } from "./src/use-ai";
import type { AppMode } from "./src/mode";

type Selection =
  | { type: "square"; square: number }
  | { type: "hand"; kind: Exclude<BaseKind, "OU"> }
  | null;

// One visited position in book mode: canonical key, library position,
// and the move that led here (null at the book root).
interface BookPathNode {
  key: string;
  libPosition: ReturnType<typeof libParseSfen>;
  move: Move | null;
}

// Root component with board, komadai, clock, move input, and history.
// An external viewer may inject a loaded record as initialGame and
// remount with a new key to show another record. A host may inject
// `ai` to play against any USI engine on the AI's turns.
// In "viewer" mode the host owns navigation and URL state: no clock,
// no local history controls, and every committed move is reported.
export default function App({
  initialGame,
  ai,
  mode = "play",
  onMove,
  orientation: orientationProp,
  onFlip,
  interactive: interactiveProp = true,
  bookText,
  bookLang: bookLangProp,
  onBookLangChange,
}: {
  initialGame?: Game;
  ai?: AiOptions;
  mode?: AppMode;
  onMove?: (move: Move) => void;
  orientation?: Orientation;
  onFlip?: () => void;
  interactive?: boolean;
  bookText?: string;
  bookLang?: BookLang;
  onBookLangChange?: (lang: BookLang) => void;
} = {}): React.JSX.Element {
  const viewer = mode === "viewer";
  const interactive = interactiveProp;
  const [game, setGame] = useState<Game>(() => initialGame ?? createGame());
  const [selection, setSelection] = useState<Selection>(null);
  const [pending, setPending] = useState<Move[] | null>(null);
  const [ownOrientation, setOwnOrientation] = useState<Orientation>("sente");
  const controlledOrientation = orientationProp !== undefined;
  const orientation = controlledOrientation ? orientationProp : ownOrientation;
  const flip = (): void => {
    if (controlledOrientation) onFlip?.();
    else setOwnOrientation(farColor(ownOrientation));
  };
  const [clock, setClock] = useState<GameClock>(() => createClock(Date.now()));
  const [kifText, setKifText] = useState("");
  const [kifError, setKifError] = useState<string | null>(null);
  const [kifPanelOpen, setKifPanelOpen] = useState(KIF_PANEL_INITIALLY_OPEN);
  const [book, setBook] = useState<BookTree | null>(null);
  const [bookPath, setBookPath] = useState<BookPathNode[] | null>(null);
  const [bookLang, setBookLang] = useState<BookLang>(bookLangProp ?? "en");
  const [langPickerOpen, setLangPickerOpen] = useState(false);
  const inBook = bookPath !== null;
  const position = currentPosition(game);
  const status = gameStatus(game);
  const last = lastMove(game);
  const checkedKing = checkedKingSquare(game);
  const perpetualLoser = perpetualCheckLoser(game);
  const over =
    status === "checkmate" ||
    status === "no-legal-moves" ||
    status === "repetition-draw" ||
    status === "perpetual-check";

  // Replay of a loaded record shows its recorded consumed time
  // and never counts real time; only a hand-played game ticks.
  const recorded = recordClock(game);

  // Tick the elapsed clock for the side to move; stop at game end.
  // Viewer mode has no clock at all.
  useEffect(() => {
    if (recorded || viewer || inBook) return;
    const timer = setInterval(
      () => setClock((c) => advanceClock(c, Date.now(), over ? null : position.turn)),
      250,
    );
    return () => clearInterval(timer);
  }, [over, position.turn, recorded, viewer]);

  // Charge time up to now to the current side before the turn changes.
  const settleClock = (): void => {
    if (viewer) return;
    setClock((c) => advanceClock(c, Date.now(), over ? null : position.turn));
  };

  // Legal targets for the current selection.
  const targets = useMemo<Move[]>(() => {
    if (!selection || over) return [];
    return selection.type === "square"
      ? movesFrom(position, selection.square)
      : dropMoves(position, selection.kind);
  }, [position, selection, over]);

  // Commit a chosen move through validated game state. The clock
  // starts at the first move; before that nobody is charged.
  const commit = useCallback(
    (move: Move): void => {
      if (bookPath !== null && book !== null) {
        const node = book.nodesByKey.get(bookPath[bookPath.length - 1]!.key);
        const targetUsi = moveToUsi(move);
        const candidate = node?.candidates.find((c) => c.move.usi === targetUsi);
        if (candidate === undefined) {
          setKifError(bookLang === "ja" ? "定跡にない手です" : "move not in book");
          return;
        }
        const lastLib = bookPath[bookPath.length - 1]!.libPosition;
        const nextLib = libApplyMove(lastLib, libParseUsiMove(candidate.move.usi));
        setBookPath([...bookPath, { key: candidate.childKey, libPosition: nextLib, move }]);
        setSelection(null);
        setPending(null);
        return;
      }
      const next = playMove(game, move);
      if (next) {
        if (!viewer) {
          if (recorded) {
            // Branching off a record stays on recorded time.
          } else if (game.cursor === 0) setClock((c) => startClock(c, Date.now()));
          else settleClock();
        }
        setGame(next);
        onMove?.(move);
      }
      setSelection(null);
      setPending(null);
    },
    [game, recorded, over, position.turn, viewer, onMove, bookPath, book, bookLang],
  );

  // Engine turns run through a host-supplied USI factory; every
  // returned move is validated by playMove before reaching the board.
  const aiState = useUsiAi(game, ai, commit);
  const aiText = !ai
    ? null
    : aiState.error
      ? `Engine: ${aiState.error}`
      : aiState.thinking
        ? "Engine thinking…"
        : aiState.info
          ? `Engine depth ${aiState.info.depth ?? "?"} · ${
              aiState.info.scoreMate !== null
                ? `mate ${aiState.info.scoreMate}`
                : aiState.info.scoreCp !== null
                  ? `${aiState.info.scoreCp} cp`
                  : "score ?"
            } · ${aiState.info.nodes ?? "?"} nodes`
          : null;

  // Handle a board square tap. Tapping the selected square again
  // clears the selection instead of reselecting the same piece.
  const onSquare = (square: number): void => {
    if (!interactive) return;
    if (selection?.type === "square" && selection.square === square) {
      setSelection(null);
      setPending(null);
      return;
    }
    const options = targets.filter((m) => m.to === square);
    if (options.length === 1) return commit(options[0]);
    if (options.length > 1) return setPending(options);
    const piece = position.board[square];
    setSelection(piece?.color === position.turn && !over ? { type: "square", square } : null);
  };

  // Clear transient input state after history navigation. Back
  // before the first move the clock returns to unstarted at zero;
  // forward past the first move it starts again.
  const navigate = (next: Game): void => {
    if (recorded) {
      // Stepping through a record only moves the recorded display.
    } else if (next.cursor === 0) setClock(createClock(Date.now()));
    else if (game.cursor === 0) setClock((c) => startClock(c, Date.now()));
    else settleClock();
    setGame(next);
    setSelection(null);
    setPending(null);
  };

  // Arrow keys step one move on web; typing in the KIF textarea
  // keeps its keys. Native platforms use the buttons.
  useEffect(() => {
    if (Platform.OS !== "web" || viewer || inBook) return;
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as { tagName?: string } | null;
      if (target?.tagName === "TEXTAREA" || target?.tagName === "INPUT") return;
      const action = arrowKeyAction(event.key);
      if (action === "back" && canStepBack(game)) navigate(undoMove(game));
      if (action === "forward" && canStepForward(game)) navigate(redoMove(game));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Start over: in book mode, back to the book root; otherwise a
  // fresh game and clock, viewpoint kept.
  const reset = (): void => {
    if (inBook && book !== null) {
      const rootNode = book.roots[0];
      if (rootNode !== undefined) {
        setBookPath([
          { key: rootNode.key, libPosition: libParseSfen(rootNode.entry.sfen), move: null },
        ]);
      }
      setSelection(null);
      setPending(null);
      return;
    }
    setGame(createGame());
    setClock(createClock(Date.now()));
    setSelection(null);
    setPending(null);
  };

  // Load pasted KIF text as a replayable game from move 0. The
  // panel folds away on success and stays open on failure.
  const loadPastedKif = (): void => {
    if (kifText.trimStart().startsWith("#YANEURAOU-DB2016")) {
      loadBookFromText(kifText);
      return;
    }
    setBookPath(null);
    try {
      setGame(loadKif(kifText));
      setClock(createClock(Date.now()));
      setSelection(null);
      setPending(null);
      setKifError(null);
      setKifPanelOpen(kifPanelOpenAfterLoad(true));
    } catch (error) {
      setKifError(error instanceof Error ? error.message : String(error));
      setKifPanelOpen(kifPanelOpenAfterLoad(false));
    }
  };

  // Load text as a DB2016 book, entering book mode at its root.
  const loadBookFromText = (text: string): boolean => {
    const parsed = parseBookDb(text);
    if (!parsed.ok) {
      setKifError(parsed.error);
      return false;
    }
    const tree = buildBookTree(parsed.book);
    const rootNode = tree.roots[0];
    if (rootNode === undefined) {
      setKifError("no positions in book");
      return false;
    }
    setBook(tree);
    setBookPath([
      {
        key: rootNode.key,
        libPosition: libParseSfen(rootNode.entry.sfen),
        move: null,
      },
    ]);
    setSelection(null);
    setPending(null);
    setKifError(null);
    return true;
  };

  // A bookText prop loads automatically (embedded hosts).
  useEffect(() => {
    if (bookText !== undefined) loadBookFromText(bookText);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookText]);

  // Host-driven book language changes.
  useEffect(() => {
    if (bookLangProp !== undefined) setBookLang(bookLangProp);
  }, [bookLangProp]);

  // In book mode the game is driven by the breadcrumb path.
  useEffect(() => {
    if (bookPath === null) return;
    setGame({
      positions: bookPath.map((node) => fromLib(node.libPosition)),
      played: bookPath.slice(1).map((node) => ({ move: node.move as Move, label: "" })),
      cursor: bookPath.length - 1,
    });
    setSelection(null);
    setPending(null);
  }, [bookPath]);

  // Export the played line up to the cursor as a downloadable KIF
  // record with the version header; downloading is web-only.
  const exportCurrentKif = (): void => {
    const stamp = new Date();
    const pad = (value: number): string => String(value).padStart(2, "0");
    const filename = `shogi-${stamp.getFullYear()}${pad(stamp.getMonth() + 1)}${pad(
      stamp.getDate(),
    )}-${pad(stamp.getHours())}${pad(stamp.getMinutes())}${pad(stamp.getSeconds())}.kif`;
    if (!downloadText(filename, exportKif(game))) {
      setKifError("KIF download is web-only");
      return;
    }
    setKifError(null);
  };

  // Copy the KIF record to the clipboard; copying is web-only.
  const copyCurrentKif = (): void => {
    if (!copyText(exportKif(game))) {
      setKifError("KIF copy is web-only");
      return;
    }
    setKifError(null);
  };

  // Render one komadai (hand-piece stand) with that side's clock.
  const komadai = (color: Color): React.JSX.Element => {
    const kinds = HAND_ORDER.filter((kind) => position.hands[color][kind]);
    const active =
      !recorded && !viewer && !inBook && clock.started && position.turn === color && !over;
    return (
      <View style={[styles.komadai, active ? styles.komadaiActive : null]}>
        <Text style={styles.handLabel}>{color === "sente" ? "☗" : "☖"}</Text>
        {viewer || inBook ? null : (
          <Text style={[styles.clock, active ? styles.clockActive : null]}>
            {formatClock(
              color === "sente" ? (recorded ?? clock).senteMs : (recorded ?? clock).goteMs,
            )}
          </Text>
        )}
        {kinds.length === 0 ? <Text style={styles.noHand}>持ち駒なし</Text> : null}
        {kinds.map((kind) => {
          const count = position.hands[color][kind] ?? 0;
          return (
            <Pressable
              key={kind}
              disabled={position.turn !== color || over}
              accessibilityLabel={`${color} hand ${PIECE_LABEL[kind]} ${count}`}
              onPress={() => {
                if (!interactive) return;
                setSelection(
                  selection?.type === "hand" && selection.kind === kind
                    ? null
                    : { type: "hand", kind },
                );
              }}
              style={[
                styles.handPiece,
                selection?.type === "hand" && selection.kind === kind ? styles.selected : null,
              ]}
            >
              <Image
                source={pieceImageSource({ kind, color, promoted: false })}
                resizeMode="contain"
                style={[
                  styles.handPieceImage,
                  pieceImageRotated(orientation) ? styles.upsideDown : null,
                ]}
              />
              {count > 1 ? <Text style={styles.handCount}>{count}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    );
  };

  // Status line: turn, check, or game end. A repetition draw has no
  // winner; in perpetual check the checking side loses.
  const statusText =
    status === "repetition-draw"
      ? "Draw (repetition)"
      : status === "perpetual-check"
        ? `${perpetualLoser === "sente" ? "☖ Gote" : "☗ Sente"} wins (perpetual check)`
        : over
          ? `${position.turn === "sente" ? "☖ Gote" : "☗ Sente"} wins (${status})`
          : `${position.turn === "sente" ? "☗ Sente" : "☖ Gote"} to move${status === "check" ? " · check" : ""}`;

  // Promotion dialog: the two candidate piece images, promoted left.
  const promoteChoice = pending?.find((move) => move.promote) ?? null;
  const declineChoice = pending?.find((move) => !move.promote) ?? null;
  const origin = pending?.[0]?.from ?? null;
  const onBoard = origin !== null ? position.board[origin] : null;
  const movingPiece = {
    kind: onBoard?.kind ?? pending?.[0]?.kind ?? "FU",
    color: onBoard?.color ?? position.turn,
  };

  return (
    <View style={styles.root}>
      <Text style={styles.status}>
        {viewer || inBook
          ? statusText
          : `${statusText} · ${game.cursor}/${game.played.length} moves`}
      </Text>
      {ai ? <Text style={styles.status}>{aiText ?? "\u00A0"}</Text> : null}
      {komadai(farColor(orientation))}
      <View style={styles.coordRow}>
        {displayFiles(orientation).map((file) => (
          <Text key={file} style={styles.coord}>
            {file}
          </Text>
        ))}
      </View>
      <View style={styles.boardRow}>
        <View style={styles.board}>
          {displaySquares(orientation).map((square) => {
            const piece = position.board[square];
            return (
              <Pressable
                key={square}
                accessibilityLabel={`${squareName(square)}${piece ? ` ${pieceLabel(piece)}` : ""}`}
                onPress={() => onSquare(square)}
                style={[
                  styles.square,
                  last && (last.to === square || last.from === square) ? styles.lastMove : null,
                  checkedKing === square ? styles.checkedKing : null,
                  selection?.type === "square" && selection.square === square
                    ? styles.selected
                    : null,
                  targets.some((m) => m.to === square) ? styles.target : null,
                ]}
              >
                {piece ? (
                  <Image
                    source={pieceImageSource(piece)}
                    resizeMode="contain"
                    style={[
                      styles.pieceImage,
                      pieceImageRotated(orientation) ? styles.upsideDown : null,
                    ]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <View style={styles.rankColumn}>
          {displayRanks(orientation).map((rank) => (
            <Text key={rank} style={styles.rank}>
              {rank}
            </Text>
          ))}
        </View>
      </View>
      {komadai(orientation)}
      <Modal
        visible={pending !== null}
        transparent
        animationType="none"
        onRequestClose={() => setPending(null)}
      >
        <View style={styles.dialogOverlay}>
          <Pressable
            accessibilityLabel="Cancel promotion"
            onPress={() => setPending(null)}
            style={styles.dialogBackdrop}
          />
          {pending !== null ? (
            <View style={styles.dialogBox}>
              {promoteChoice ? (
                <Pressable
                  accessibilityLabel="Promote"
                  onPress={() => commit(promoteChoice)}
                  style={styles.dialogChoice}
                >
                  <Image
                    source={pieceImageSource({ ...movingPiece, promoted: true })}
                    resizeMode="contain"
                    style={styles.dialogImage}
                  />
                </Pressable>
              ) : null}
              {declineChoice ? (
                <Pressable
                  accessibilityLabel="Decline promotion"
                  onPress={() => commit(declineChoice)}
                  style={styles.dialogChoice}
                >
                  <Image
                    source={pieceImageSource({ ...movingPiece, promoted: false })}
                    resizeMode="contain"
                    style={styles.dialogImage}
                  />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </Modal>
      <Modal
        visible={langPickerOpen}
        transparent
        animationType="none"
        onRequestClose={() => setLangPickerOpen(false)}
      >
        <View style={styles.dialogOverlay}>
          <Pressable
            accessibilityLabel="Close language list"
            onPress={() => setLangPickerOpen(false)}
            style={styles.dialogBackdrop}
          />
          <View style={styles.dialogBox}>
            <ScrollView style={styles.langList}>
              {BOOK_LANGS.map((code) => (
                <Pressable
                  key={code}
                  accessibilityLabel={`Book language ${BOOK_LANG_LABELS[code]}`}
                  onPress={() => {
                    setBookLang(code);
                    onBookLangChange?.(code);
                    setLangPickerOpen(false);
                  }}
                  style={styles.dialogChoice}
                >
                  <Text style={styles.dialogChoiceText}>{BOOK_LANG_LABELS[code]}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <View style={styles.choiceRow}>
        {inBook ? (
          <>
            <Pressable
              disabled={bookPath!.length === 1}
              accessibilityLabel="Back to book start"
              onPress={() => {
                const rootNode = book!.roots[0];
                if (rootNode === undefined) return;
                setBookPath([
                  { key: rootNode.key, libPosition: libParseSfen(rootNode.entry.sfen), move: null },
                ]);
              }}
              style={[styles.button, bookPath!.length === 1 ? styles.disabled : null]}
            >
              <Text style={styles.buttonText}>|&lt;</Text>
            </Pressable>
            <Pressable
              disabled={bookPath!.length === 1}
              accessibilityLabel="Back to previous position"
              onPress={() => setBookPath(bookPath!.slice(0, -1))}
              style={[
                styles.button,
                styles.stepButton,
                bookPath!.length === 1 ? styles.disabled : null,
              ]}
            >
              <Text style={styles.buttonText}>← 戻る</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Exit book"
              onPress={() => setBookPath(null)}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Exit</Text>
            </Pressable>
          </>
        ) : viewer ? null : (
          <>
            <Pressable
              disabled={game.cursor === 0}
              accessibilityLabel="Go to start"
              onPress={() => navigate(goToStart(game))}
              style={[styles.button, game.cursor === 0 ? styles.disabled : null]}
            >
              <Text style={styles.buttonText}>|&lt;</Text>
            </Pressable>
            <Pressable
              disabled={!canStepBack(game)}
              accessibilityLabel="1手戻す"
              accessibilityState={{ disabled: !canStepBack(game) }}
              onPress={() => navigate(undoMove(game))}
              style={[
                styles.button,
                styles.stepButton,
                !canStepBack(game) ? styles.disabled : null,
              ]}
            >
              <Text style={styles.buttonText}>{STEP_BACK_LABEL}</Text>
            </Pressable>
            <Pressable
              disabled={!canStepForward(game)}
              accessibilityLabel="1手進める"
              accessibilityState={{ disabled: !canStepForward(game) }}
              onPress={() => navigate(redoMove(game))}
              style={[
                styles.button,
                styles.stepButton,
                !canStepForward(game) ? styles.disabled : null,
              ]}
            >
              <Text style={styles.buttonText}>{STEP_FORWARD_LABEL}</Text>
            </Pressable>
            <Pressable
              disabled={game.cursor >= game.played.length}
              accessibilityLabel="Go to end"
              onPress={() => navigate(goToEnd(game))}
              style={[styles.button, game.cursor >= game.played.length ? styles.disabled : null]}
            >
              <Text style={styles.buttonText}>&gt;|</Text>
            </Pressable>
            <Pressable onPress={reset} style={styles.button}>
              <Text style={styles.buttonText}>Reset</Text>
            </Pressable>
          </>
        )}
        <Pressable accessibilityLabel="Flip board" onPress={flip} style={styles.button}>
          <Text style={styles.buttonText}>Flip</Text>
        </Pressable>
        {book === null ? null : (
          <Pressable
            accessibilityLabel="Book language"
            onPress={() => setLangPickerOpen(true)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{BOOK_LANG_LABELS[bookLang]}</Text>
          </Pressable>
        )}
      </View>
      {inBook ? (
        <View style={styles.choiceRow}>
          {(book!.nodesByKey.get(bookPath![bookPath!.length - 1]!.key)?.candidates ?? []).map(
            (candidate, index) => {
              const libMove = libParseUsiMove(candidate.move.usi);
              const guiPosition = fromLib(bookPath![bookPath!.length - 1]!.libPosition);
              const guiMove = moveFromLib(guiPosition, libMove);
              const prevGuiTo =
                bookPath!.length > 1 ? (bookPath![bookPath!.length - 2]!.move?.to ?? null) : null;
              const text =
                bookLang === "ja" ? moveLabel(guiPosition, guiMove, prevGuiTo) : moveToUsi(guiMove);
              return (
                <Pressable
                  key={candidate.move.usi}
                  accessibilityLabel={`Book move ${text}`}
                  onPress={() => commit(guiMove)}
                  style={[styles.moveChip, index === 0 ? styles.moveChipBest : null]}
                >
                  <Text style={styles.moveChipText}>
                    {text}
                    {index === 0 ? " ★" : ""}
                  </Text>
                </Pressable>
              );
            },
          )}
        </View>
      ) : null}
      {inBook ? (
        <ScrollView style={styles.moveList}>
          {bookPath!.map((_, i) => (
            <Pressable
              key={i}
              accessibilityLabel={`Back to book position ${i}`}
              onPress={() => setBookPath(bookPath!.slice(0, i + 1))}
              style={i === bookPath!.length - 1 ? styles.moveCurrent : null}
            >
              <Text style={styles.moveText} numberOfLines={1}>
                {bookPathName(book!, bookPath!, i, bookLang)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {viewer || inBook ? null : (
        <>
          <View style={styles.kifPanel}>
            <Pressable
              accessibilityLabel="Toggle KIF panel"
              accessibilityState={{ expanded: kifPanelOpen }}
              onPress={() => setKifPanelOpen(toggleKifPanel(kifPanelOpen))}
              style={styles.kifHeader}
            >
              <Text style={styles.kifHeaderText}>{kifPanelOpen ? "▾" : "▸"} KIF</Text>
            </Pressable>
            {kifPanelOpen ? (
              <View style={styles.kifBody}>
                <TextInput
                  accessibilityLabel="Paste KIF"
                  multiline
                  numberOfLines={KIF_TEXTAREA_ROWS}
                  textAlignVertical="top"
                  value={kifText}
                  onChangeText={setKifText}
                  placeholder="Paste KIF"
                  style={styles.kifInput}
                />
                <Pressable
                  accessibilityLabel="Load KIF"
                  onPress={loadPastedKif}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>Load KIF</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Export KIF"
                  onPress={exportCurrentKif}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>Export KIF</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Copy KIF"
                  onPress={copyCurrentKif}
                  style={styles.button}
                >
                  <Text style={styles.buttonText}>Copy KIF</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
          {kifError ? <Text style={styles.kifError}>{kifError}</Text> : null}
          <ScrollView style={styles.moveList}>
            <Pressable
              accessibilityLabel="Go to initial position"
              onPress={() => navigate(jumpToMove(game, 0))}
              style={game.cursor === 0 ? styles.moveCurrent : null}
            >
              <Text style={styles.moveText}>0. 開始局面</Text>
            </Pressable>
            {game.played.map((played, i) => (
              <Pressable
                key={i}
                accessibilityLabel={`Go to move ${i + 1} ${played.label}`}
                onPress={() => navigate(jumpToMove(game, i + 1))}
                style={game.cursor === i + 1 ? styles.moveCurrent : null}
              >
                <Text style={[styles.moveText, i + 1 > game.cursor ? styles.moveFuture : null]}>
                  {i + 1}. {played.label}
                </Text>
              </Pressable>
            ))}
            {(game.branches ?? []).map((branch) => (
              <Pressable
                key={branch.id}
                accessibilityLabel={`Jump to branch ${branch.id} from move ${branch.at}`}
                onPress={() => navigate(jumpToBranch(game, branch.id))}
                style={styles.branchEntry}
              >
                <Text style={styles.branchText}>
                  分岐 {branch.id} · {branch.at}手目から · {branch.played.length}手 (
                  {branch.played[0]?.label ?? ""})
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
    </View>
  );
}

// Every component shares one centered column width, board included.
const COLUMN_WIDTH = "min(92vw, 540px)" as unknown as number;

// Layout styles shared by all platforms.
// Accumulated natural path name of one breadcrumb position.
function bookPathName(tree: BookTree, path: BookPathNode[], index: number, lang: BookLang): string {
  const node = tree.nodesByKey.get(path[index]!.key);
  return node === undefined ? "" : node.name[lang];
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    gap: 8,
    backgroundColor: "#faf6ee",
    // Rapid board and button taps must not select UI text.
    userSelect: "none",
  },
  status: { width: COLUMN_WIDTH, textAlign: "center", fontSize: 16 },
  coordRow: {
    width: COLUMN_WIDTH,
    flexDirection: "row",
    paddingRight: 22,
  },
  coord: { width: "11.111%", textAlign: "center", fontSize: 12 },
  boardRow: { width: COLUMN_WIDTH, flexDirection: "row", alignItems: "stretch", gap: 4 },
  board: {
    flex: 1,
    aspectRatio: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    borderWidth: 2,
    borderColor: "#333",
    backgroundColor: "#f0d9a8",
  },
  rankColumn: { width: 18, justifyContent: "space-around" },
  rank: { fontSize: 12, textAlign: "center" },
  square: {
    width: "11.111%",
    height: "11.111%",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0.5,
    borderColor: "#8a6d3b",
  },
  selected: { backgroundColor: "#ffd54f" },
  checkedKing: { backgroundColor: "#ef9a9a", borderWidth: 2, borderColor: "#b71c1c" },
  target: { backgroundColor: "#a5d6a7" },
  lastMove: { backgroundColor: "#ffe082" },
  pieceImage: { width: "94%", height: "94%" },
  handPieceImage: { width: 34, height: 36 },
  handCount: { fontSize: 14, fontWeight: "bold" },
  upsideDown: { transform: [{ rotate: "180deg" }] },
  komadai: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 44,
    width: COLUMN_WIDTH,
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#e8cf9f",
  },
  // Side to move stands out by stand colour, not a border.
  komadaiActive: { backgroundColor: "#dcbd82" },
  handLabel: { fontSize: 18 },
  clock: { fontSize: 16, fontVariant: ["tabular-nums"] },
  clockActive: { fontWeight: "bold" },
  noHand: { fontSize: 14, color: "#666" },
  // Hand pieces sit on the stand with no border; selection is
  // shown by the selected background colour alone.
  handPiece: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 6,
  },
  choiceRow: {
    width: COLUMN_WIDTH,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  stepButton: { paddingHorizontal: 20, paddingVertical: 12 },
  button: { paddingHorizontal: 16, paddingVertical: 8, backgroundColor: "#333", borderRadius: 6 },
  disabled: { opacity: 0.4 },
  buttonText: { color: "#fff", fontSize: 16 },
  // Promotion dialog: dimmed backdrop, box with the two candidates,
  // promoted piece on the left.
  dialogOverlay: { flex: 1, alignItems: "center", justifyContent: "center" },
  dialogBackdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  dialogBox: {
    flexDirection: "row",
    gap: 12,
    padding: 16,
    backgroundColor: "#faf6ee",
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#8a6d3b",
  },
  dialogChoice: { padding: 8, borderRadius: 8, backgroundColor: "#e8cf9f" },
  dialogImage: { width: 60, height: 64 },
  langList: { maxHeight: 240 },
  dialogChoiceText: { fontSize: 14, color: "#333" },
  kifPanel: {
    width: COLUMN_WIDTH,
    borderWidth: 1,
    borderColor: "#8a6d3b",
  },
  kifHeader: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: "#e8cf9f" },
  kifHeaderText: { fontSize: 16, fontWeight: "bold" },
  kifBody: { padding: 8, gap: 8, alignItems: "stretch" },
  kifInput: {
    height: KIF_TEXTAREA_HEIGHT,
    borderWidth: 1,
    borderColor: "#8a6d3b",
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    fontFamily: "monospace",
  },
  kifError: { width: COLUMN_WIDTH, textAlign: "center", fontSize: 14, color: "#b71c1c" },
  moveList: { width: COLUMN_WIDTH, maxHeight: 120 },
  moveText: { fontSize: 14, paddingHorizontal: 6, paddingVertical: 2, textAlign: "center" },
  moveCurrent: { backgroundColor: "#ffd54f" },
  moveFuture: { color: "#999" },
  branchEntry: { paddingHorizontal: 6, paddingVertical: 2 },
  moveChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#e8cf9f",
    borderRadius: 6,
  },
  moveChipBest: { backgroundColor: "#ffd54f" },
  moveChipText: { fontSize: 14 },
  branchText: { fontSize: 14, color: "#1565c0" },
});

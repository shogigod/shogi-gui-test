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
import { TreeConnectors, type ConnectorPath } from "./src/TreeConnectors";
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
  HAND_ORDER,
  moveFromLib,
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
  BOOK_TREE_INITIALLY_OPEN,
  KIF_PANEL_INITIALLY_OPEN,
  KIF_TEXTAREA_HEIGHT,
  KIF_TEXTAREA_ROWS,
  kifPanelOpenAfterLoad,
  toggleKifPanel,
} from "./src/kif-panel";
import { pieceImageRotated, pieceImageSource } from "./src/piece-images";
import { copyText, downloadText, exportKif, positionKeyOf } from "./src/export";
import { buildBookTree, parseBookDb, serializeBook, type Book } from "./src/book";
import { addBookLine, moveBookCandidate, removeBookCandidate } from "./src/book-edit";
import { layoutBookTree, type TreeBox } from "./src/book-tree-layout";
import { BOOK_LANGS, BOOK_LANG_LABELS, type BookLang } from "./src/bookLangs";
import { parseUsiMove as libParseUsiMove } from "shogi-js-test";
import { useUsiAi, type AiOptions } from "./src/use-ai";
import type { AppMode } from "./src/mode";
import { displayFiles, displayRanks, displaySquares, farColor, type Orientation } from "./src/view";
type Selection =
  | { type: "square"; square: number }
  | { type: "hand"; kind: Exclude<BaseKind, "OU"> }
  | null;

// Root component with board, komadai, clock, move input, and history.
// An external viewer may inject a loaded record as initialGame and
// remount with a new key to show another record. A host may inject
// `ai` to play against any USI engine on the AI's turns.
// In "viewer" mode the host owns navigation and URL state: no clock,
// no local history controls, and every committed move is reported.
// Loading a DB2016 book enables candidate-move chips that follow the
// game's current position plus a collapsible graphical move tree. In
// edit mode the played line can be added to the book, candidates can
// be reordered or deleted (optionally with the positions that become
// unreachable), and the book exports as a canonical DB2016 file. `clock: false` removes the game clock
// entirely (hosts that browse positions rather than play). Every game
// state change is reported through `onGameChange`.
export default function App({
  initialGame,
  ai,
  mode = "play",
  onMove,
  orientation: orientationProp,
  onFlip,
  interactive: interactiveProp = true,
  clock: clockProp = true,
  bookText,
  bookLang: bookLangProp,
  onBookLangChange,
  onGameChange,
}: {
  initialGame?: Game;
  ai?: AiOptions;
  mode?: AppMode;
  onMove?: (move: Move) => void;
  orientation?: Orientation;
  onFlip?: () => void;
  interactive?: boolean;
  clock?: boolean;
  bookText?: string;
  bookLang?: BookLang;
  onBookLangChange?: (lang: BookLang) => void;
  onGameChange?: (game: Game) => void;
} = {}): React.JSX.Element {
  const viewer = mode === "viewer";
  const clockEnabled = clockProp && !viewer;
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
  const [book, setBook] = useState<Book | null>(null);
  const [bookTreeOpen, setBookTreeOpen] = useState(BOOK_TREE_INITIALLY_OPEN);
  const [bookEdit, setBookEdit] = useState(false);
  // While book editing and this is on, every move played on the board is
  // appended to the book at its position if the candidate is absent.
  const [autoAddMoves, setAutoAddMoves] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<{
    key: string;
    usi: string;
    text: string;
  } | null>(null);
  const [bookLang, setBookLang] = useState<BookLang>(bookLangProp ?? "en");
  const [bookError, setBookError] = useState<string | null>(null);
  const [langPickerOpen, setLangPickerOpen] = useState(false);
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
    if (recorded || !clockEnabled) return;
    const timer = setInterval(
      () => setClock((c) => advanceClock(c, Date.now(), over ? null : position.turn)),
      250,
    );
    return () => clearInterval(timer);
  }, [clockEnabled, over, position.turn, recorded]);

  // Charge time up to now to the current side before the turn changes.
  const settleClock = (): void => {
    if (!clockEnabled) return;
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
      const next = playMove(game, move);
      if (next) {
        if (clockEnabled) {
          if (recorded) {
            // Branching off a record stays on recorded time.
          } else if (game.cursor === 0) setClock((c) => startClock(c, Date.now()));
          else settleClock();
        }
        setGame(next);
        onMove?.(move);
        onGameChange?.(next);
        // Book edit auto-add: ensure the whole played line (including the
        // just-committed move) exists as book candidates. addBookLine is
        // idempotent, so existing candidates are untouched.
        if (bookEdit && autoAddMoves) {
          const line = next.played
            .slice(0, next.cursor)
            .map((playedMove) => moveToUsi(playedMove.move));
          setBook((previous) => (previous === null ? previous : addBookLine(previous, line)));
        }
      }
      setSelection(null);
      setPending(null);
    },
    [
      game,
      recorded,
      over,
      position.turn,
      clockEnabled,
      onMove,
      onGameChange,
      bookEdit,
      autoAddMoves,
    ],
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
    if (!interactiveProp) return;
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
    if (clockEnabled) {
      if (recorded) {
        // Stepping through a record only moves the recorded display.
      } else if (next.cursor === 0) setClock(createClock(Date.now()));
      else if (game.cursor === 0) setClock((c) => startClock(c, Date.now()));
      else settleClock();
    }
    setGame(next);
    setSelection(null);
    setPending(null);
    onGameChange?.(next);
  };

  // Arrow keys step one move on web; typing in the KIF textarea
  // keeps its keys. Native platforms use the buttons.
  useEffect(() => {
    if (Platform.OS !== "web" || viewer) return;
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

  // Jump to a book position: replay the tree path from the initial
  // position through the validated play path.
  const gotoBookPath = (usiMoves: string[]): void => {
    let next = createGame();
    for (const usi of usiMoves) {
      const played = playMove(next, moveFromLib(currentPosition(next), libParseUsiMove(usi)));
      if (!played) return;
      next = played;
    }
    navigate(next);
  };

  // Export the edited book as a canonical DB2016 file (web only).
  const downloadBook = (): void => {
    if (book === null) return;
    if (!downloadText("book.db", serializeBook(book))) {
      setBookError("Book download is web-only");
      return;
    }
    setBookError(null);
  };

  // Import a DB2016 book file independently of the KIF panel (web only).
  // The native file picker is created on demand, mirroring downloadText.
  const importBookFile = (): void => {
    if (typeof document === "undefined") {
      setBookError("Book import is web-only");
      return;
    }
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".db,.txt,text/plain";
    input.onchange = (): void => {
      const file = input.files?.[0];
      if (file === undefined) return;
      void file.text().then((text) => {
        const parsed = parseBookDb(text);
        if (!parsed.ok) {
          setBookError(parsed.error);
          return;
        }
        setBook(parsed.book);
        setBookError(null);
      });
    };
    input.click();
  };

  const confirmDelete = (withPositions: boolean): void => {
    if (pendingDelete === null || book === null) return;
    setBook(removeBookCandidate(book, pendingDelete.key, pendingDelete.usi, withPositions));
    setPendingDelete(null);
  };

  // Start over: fresh game and clock, viewpoint kept.
  const reset = (): void => {
    const fresh = createGame();
    setGame(fresh);
    setClock(createClock(Date.now()));
    setSelection(null);
    setPending(null);
    onGameChange?.(fresh);
  };

  // Load pasted KIF text as a replayable game from move 0, or DB2016
  // book text as candidate chips. The panel folds away on success and
  // stays open on failure.
  const loadPastedText = (): void => {
    if (kifText.trimStart().startsWith("#YANEURAOU-DB2016")) {
      const parsed = parseBookDb(kifText);
      if (!parsed.ok) {
        setKifError(parsed.error);
        setKifPanelOpen(kifPanelOpenAfterLoad(false));
        return;
      }
      setBook(parsed.book);
      setKifError(null);
      setKifPanelOpen(kifPanelOpenAfterLoad(true));
      return;
    }
    try {
      const loaded = loadKif(kifText);
      setGame(loaded);
      onGameChange?.(loaded);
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

  // A bookText prop loads automatically (embedded hosts).
  useEffect(() => {
    if (bookText === undefined || bookText === "") return;
    const parsed = parseBookDb(bookText);
    if (!parsed.ok) return;
    setBook(parsed.book);
  }, [bookText]);

  // Host-driven book language changes.
  useEffect(() => {
    if (bookLangProp !== undefined) setBookLang(bookLangProp);
  }, [bookLangProp]);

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

  // Book candidates for the game's current position, matched by
  // position identity (board, hands, side to move; ply ignored).
  const positionKey = positionKeyOf(game);
  const bookTree = useMemo(() => (book === null ? null : buildBookTree(book)), [book]);
  const bookNode = bookTree !== null ? (bookTree.nodesByKey.get(positionKey) ?? null) : null;
  const bookCandidates = bookNode?.candidates ?? [];

  // Graphical book tree: the subtree from the current position, with
  // transposition edges joining drawn nodes. Rebuilt from the book on
  // every edit.
  const bookTreeLayout = useMemo(() => {
    if (bookTree === null) return null;
    const anchorPath = game.played.slice(0, game.cursor).map((played) => moveToUsi(played.move));
    return layoutBookTree(bookTree, positionKey, anchorPath, bookLang);
  }, [bookTree, game, positionKey, bookLang]);

  // Promotion dialog: the two candidate piece images, promoted left.
  const promoteChoice = pending?.find((move) => move.promote) ?? null;
  const declineChoice = pending?.find((move) => !move.promote) ?? null;
  const origin = pending?.[0]?.from ?? null;
  const onBoard = origin !== null ? position.board[origin] : null;
  const movingPiece = {
    kind: onBoard?.kind ?? pending?.[0]?.kind ?? "FU",
    color: onBoard?.color ?? position.turn,
  };

  // Render one komadai (hand-piece stand) with that side's clock.
  const komadai = (color: Color): React.JSX.Element => {
    const kinds = HAND_ORDER.filter((kind) => position.hands[color][kind]);
    const active = !recorded && clockEnabled && clock.started && position.turn === color && !over;
    return (
      <View style={[styles.komadai, active ? styles.komadaiActive : null]}>
        <Text style={styles.handLabel}>{color === "sente" ? "☗" : "☖"}</Text>
        {clockEnabled ? (
          <Text style={[styles.clock, active ? styles.clockActive : null]}>
            {formatClock(
              color === "sente" ? (recorded ?? clock).senteMs : (recorded ?? clock).goteMs,
            )}
          </Text>
        ) : null}
        {kinds.length === 0 ? <Text style={styles.noHand}>持ち駒なし</Text> : null}
        {kinds.map((kind) => {
          const count = position.hands[color][kind] ?? 0;
          return (
            <Pressable
              key={kind}
              disabled={position.turn !== color || over}
              accessibilityLabel={`${color} hand ${PIECE_LABEL[kind]} ${count}`}
              onPress={() => {
                if (!interactiveProp) return;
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

  // Graphical tree geometry: columns are plies, boxes sit on rows, and
  // edges route orthogonally. Merge edges are dashed and captioned
  // with the joined path.
  const treeWidth =
    TREE_LEFT + Math.max(1, bookTreeLayout?.columns ?? 1) * TREE_PITCH_X - TREE_GAP_X + TREE_LEFT;
  const treeHeight =
    TREE_TOP + (Math.max(1, bookTreeLayout?.rows ?? 1) - 1) * TREE_PITCH_Y + TREE_BOX_H / 2 + 12;
  // Box center coordinates shared by boxes and edges.
  const boxX = (column: number): number => TREE_LEFT + column * TREE_PITCH_X;
  const boxCenterY = (row: number): number => TREE_TOP + row * TREE_PITCH_Y;
  const mergeTargets = new Set(
    bookTreeLayout?.edges.filter((edge) => edge.merge).map((edge) => edge.toId) ?? [],
  );
  // Smooth connector paths in canvas coordinates, one per tree edge.
  const connectorPaths: ConnectorPath[] = (() => {
    if (bookTreeLayout === null) return [];
    const byId = new Map(bookTreeLayout.boxes.map((box) => [box.id, box]));
    return bookTreeLayout.edges.map((edge) => {
      const from = byId.get(edge.fromId)!;
      const to = byId.get(edge.toId)!;
      const x1 = boxX(from.column) + TREE_BOX_W;
      const y1 = boxCenterY(from.row);
      const x2 = boxX(to.column);
      const y2 = boxCenterY(to.row);
      const dx = x2 - x1;
      const d =
        Math.abs(y2 - y1) < 0.5
          ? `M ${x1} ${y1} L ${x2} ${y2}`
          : `M ${x1} ${y1} C ${x1 + dx * 0.5} ${y1}, ${x2 - dx * 0.5} ${y2}, ${x2} ${y2}`;
      return {
        key: `e${edge.fromId}-${edge.toId}`,
        d,
        color: edge.merge ? "#1565c0" : "#8a6d3b",
      };
    });
  })();
  const renderTreeBox = (box: TreeBox): React.JSX.Element => {
    const x = boxX(box.column);
    const y = boxCenterY(box.row) - TREE_BOX_H / 2;
    return (
      <Pressable
        key={box.id}
        accessibilityLabel={`Book tree ${box.path.join(" ")}`}
        onPress={() => gotoBookPath(box.path)}
        style={[
          styles.treeBox,
          box.best ? styles.treeBoxBest : null,
          mergeTargets.has(box.id) ? styles.treeBoxMerged : null,
          box.terminal ? styles.treeBoxTerminal : null,
          { left: x, top: y },
        ]}
      >
        <Text
          numberOfLines={1}
          style={[styles.treeBoxText, box.best ? styles.treeBoxTextBest : null]}
        >
          {box.label}
        </Text>
      </Pressable>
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

  return (
    <View style={styles.root}>
      <Text style={styles.status}>
        {viewer ? statusText : `${statusText} · ${game.cursor}/${game.played.length} moves`}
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
                    source={pieceImageSource({ ...movingPiece, color: "sente", promoted: true })}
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
                    source={pieceImageSource({ ...movingPiece, color: "sente", promoted: false })}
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
      <Modal
        visible={pendingDelete !== null}
        transparent
        animationType="none"
        onRequestClose={() => setPendingDelete(null)}
      >
        <View style={styles.dialogOverlay}>
          <Pressable
            accessibilityLabel="Cancel delete"
            onPress={() => setPendingDelete(null)}
            style={styles.dialogBackdrop}
          />
          {pendingDelete !== null ? (
            <View style={styles.dialogBoxColumn}>
              <Text style={styles.dialogText}>Delete the book move {pendingDelete.text}?</Text>
              <Pressable
                accessibilityLabel="Delete move only"
                onPress={() => confirmDelete(false)}
                style={styles.dialogChoice}
              >
                <Text style={styles.dialogChoiceText}>Delete move only</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="Delete with unreachable positions"
                onPress={() => confirmDelete(true)}
                style={styles.dialogChoice}
              >
                <Text style={styles.dialogChoiceText}>Delete with unreachable positions</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>
      <View style={styles.choiceRow}>
        {viewer ? null : (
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
          </>
        )}
        <Pressable accessibilityLabel="Flip board" onPress={flip} style={styles.button}>
          <Text style={styles.buttonText}>Flip</Text>
        </Pressable>
        {viewer || book === null ? null : (
          <Pressable
            accessibilityLabel="Book language"
            onPress={() => setLangPickerOpen(true)}
            style={styles.button}
          >
            <Text style={styles.buttonText}>{BOOK_LANG_LABELS[bookLang]}</Text>
          </Pressable>
        )}
        <Pressable accessibilityLabel="Reset game" onPress={reset} style={styles.button}>
          <Text style={styles.buttonText}>Reset</Text>
        </Pressable>
      </View>
      {bookNode !== null && bookCandidates.length > 0 ? (
        <View style={styles.bookList}>
          {bookCandidates.map((candidate, index) => {
            const guiMove = moveFromLib(position, libParseUsiMove(candidate.move.usi));
            // The first candidate is the best; moves transposing to the
            // same position share the mark.
            const best = candidate.childKey === bookCandidates[0]!.childKey;
            return (
              <View key={candidate.move.usi} style={styles.bookChipRow}>
                <Pressable
                  accessibilityLabel={`Book move ${candidate.text[bookLang]}`}
                  onPress={() => commit(guiMove)}
                  style={[styles.moveChip, styles.bookChip, best ? styles.moveChipBest : null]}
                >
                  <Text style={[styles.moveChipText, best ? styles.moveChipBold : null]}>
                    {`${index + 1}. ${candidate.text[bookLang]}`}
                  </Text>
                </Pressable>
                {bookEdit && book !== null && bookNode !== null ? (
                  <>
                    <Pressable
                      accessibilityLabel={`Move book move ${candidate.text[bookLang]} up`}
                      onPress={() =>
                        setBook(moveBookCandidate(book, bookNode.key, candidate.move.usi, -1))
                      }
                      style={styles.bookEditButton}
                    >
                      <Text style={styles.bookEditButtonText}>↑</Text>
                    </Pressable>
                    <Pressable
                      accessibilityLabel={`Move book move ${candidate.text[bookLang]} down`}
                      onPress={() =>
                        setBook(moveBookCandidate(book, bookNode.key, candidate.move.usi, 1))
                      }
                      style={styles.bookEditButton}
                    >
                      <Text style={styles.bookEditButtonText}>↓</Text>
                    </Pressable>
                    <Pressable
                      accessibilityLabel={`Delete book move ${candidate.text[bookLang]}`}
                      onPress={() =>
                        setPendingDelete({
                          key: bookNode.key,
                          usi: candidate.move.usi,
                          text: candidate.text[bookLang],
                        })
                      }
                      style={[styles.bookEditButton, styles.bookEditButtonDelete]}
                    >
                      <Text style={styles.bookEditButtonText}>✕</Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      {book === null || !bookEdit ? null : (
        <View style={styles.choiceRow}>
          <Pressable
            accessibilityLabel="Toggle automatic book addition"
            accessibilityState={{ checked: autoAddMoves }}
            onPress={() => setAutoAddMoves((on) => !on)}
            style={[styles.button, autoAddMoves ? styles.autoAddOn : null]}
          >
            <Text style={styles.buttonText}>
              {autoAddMoves ? "Auto-add moves: ON" : "Auto-add moves: OFF"}
            </Text>
          </Pressable>
        </View>
      )}
      {book === null ? null : (
        <View style={styles.bookPanel}>
          <View style={styles.bookPanelHeader}>
            <Pressable
              accessibilityLabel="Toggle book tree"
              accessibilityState={{ expanded: bookTreeOpen }}
              onPress={() => setBookTreeOpen(!bookTreeOpen)}
              style={[styles.kifHeader, styles.bookPanelTitle]}
            >
              <Text style={styles.kifHeaderText}>{bookTreeOpen ? "▾" : "▸"} Book</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Import book file"
              onPress={importBookFile}
              style={styles.bookHeaderButton}
            >
              <Text style={styles.buttonText}>Import</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Export book file"
              onPress={downloadBook}
              style={styles.bookHeaderButton}
            >
              <Text style={styles.buttonText}>Export</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="Toggle book editing"
              accessibilityState={{ selected: bookEdit }}
              onPress={() => setBookEdit(!bookEdit)}
              style={styles.bookEditToggle}
            >
              <Text style={styles.buttonText}>{bookEdit ? "Done" : "Edit"}</Text>
            </Pressable>
          </View>
          {bookError !== null ? <Text style={styles.bookError}>{bookError}</Text> : null}
          {bookTreeOpen && bookTreeLayout !== null ? (
            <ScrollView style={styles.bookTree}>
              <ScrollView horizontal>
                <View style={[styles.bookTreeCanvas, { width: treeWidth, height: treeHeight }]}>
                  <TreeConnectors width={treeWidth} height={treeHeight} paths={connectorPaths} />
                  {bookTreeLayout.boxes.map(renderTreeBox)}
                </View>
              </ScrollView>
            </ScrollView>
          ) : null}
        </View>
      )}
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
            <View style={styles.choiceRow}>
              <Pressable
                accessibilityLabel="Load KIF"
                onPress={loadPastedText}
                style={styles.button}
              >
                <Text style={styles.buttonText}>Load</Text>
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
    </View>
  );
}

// Every component shares one centered column width, board included.
const COLUMN_WIDTH = "min(92vw, 540px)" as unknown as number;
// The book panel is the primary content of the book viewer host, so it
// takes most of a wide screen and the tree viewport follows the window.
const BOOK_WIDTH = "min(96vw, 1240px)" as unknown as number;
const BOOK_TREE_MAX_HEIGHT = "70vh" as unknown as number;

// Graphical book tree geometry. Rows are compact and evenly spaced;
// TREE_TOP is the center Y of row 0, shared by boxes and edge endpoints.
const TREE_BOX_W = 150;
const TREE_BOX_H = 28;
const TREE_GAP_X = 44;
const TREE_GAP_Y = 12;
const TREE_LEFT = 8;
const TREE_TOP = 18;
const TREE_PITCH_X = TREE_BOX_W + TREE_GAP_X;
const TREE_PITCH_Y = TREE_BOX_H + TREE_GAP_Y;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: "100%",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    gap: 8,
    backgroundColor: "#faf6ee",
    userSelect: "none",
  },
  status: { width: COLUMN_WIDTH, textAlign: "center", fontSize: 16 },
  coordRow: { width: COLUMN_WIDTH, flexDirection: "row", paddingRight: 22 },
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
  komadaiActive: { backgroundColor: "#dcbd82" },
  handLabel: { fontSize: 18 },
  clock: { fontSize: 16, fontVariant: ["tabular-nums"] },
  clockActive: { fontWeight: "bold" },
  noHand: { fontSize: 14, color: "#666" },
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
  bookList: { gap: 6 },
  bookPanel: {
    width: BOOK_WIDTH,
    borderWidth: 1,
    borderColor: "#8a6d3b",
  },
  bookPanelHeader: { flexDirection: "row", alignItems: "stretch" },
  bookPanelTitle: { flex: 1 },
  bookHeaderButton: {
    paddingHorizontal: 12,
    backgroundColor: "#5d4a2a",
    justifyContent: "center",
    borderLeftWidth: 1,
    borderLeftColor: "#8a6d3b",
  },
  bookEditToggle: {
    paddingHorizontal: 12,
    backgroundColor: "#333",
    justifyContent: "center",
    borderLeftWidth: 1,
    borderLeftColor: "#8a6d3b",
  },
  bookError: {
    width: "100%",
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    color: "#b71c1c",
  },
  bookTree: { maxHeight: BOOK_TREE_MAX_HEIGHT },
  bookTreeCanvas: { position: "relative" },
  treeBox: {
    position: "absolute",
    width: TREE_BOX_W,
    height: TREE_BOX_H,
    borderWidth: 1.5,
    borderColor: "#8a6d3b",
    borderRadius: 6,
    backgroundColor: "#e8cf9f",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  treeBoxBest: { backgroundColor: "#ffd54f", borderColor: "#6d4c1b" },
  treeBoxMerged: { borderColor: "#1565c0" },
  treeBoxTerminal: { opacity: 0.5 },
  treeBoxText: { fontSize: 13 },
  treeBoxTextBest: { fontWeight: "bold" },
  bookChipRow: { flexDirection: "row", gap: 6, alignItems: "stretch" },
  bookChip: { flex: 1 },
  bookEditButton: {
    paddingHorizontal: 8,
    justifyContent: "center",
    backgroundColor: "#333",
    borderRadius: 6,
  },
  bookEditButtonDelete: { backgroundColor: "#b71c1c" },
  bookEditButtonText: { color: "#fff", fontSize: 14 },
  autoAddOn: { backgroundColor: "#2e7d32" },
  dialogBoxColumn: {
    flexDirection: "column",
    gap: 10,
    minWidth: 280,
    padding: 16,
    backgroundColor: "#faf6ee",
    borderRadius: 10,
    borderWidth: 2,
    borderColor: "#8a6d3b",
  },
  dialogText: { fontSize: 14 },
  moveChipBest: { backgroundColor: "#ffd54f" },
  moveChipText: { fontSize: 14 },
  moveChipBold: { fontWeight: "bold" },
  branchText: { fontSize: 14, color: "#1565c0" },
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
});
